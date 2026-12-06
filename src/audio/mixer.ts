/**
 * Mezclador de audio offline por bloques. Produce una línea de tiempo de audio continua y sincronizada
 * con la de video: audio original de cada clip (recortes, velocidad, volumen, silencio, fundidos de
 * transición), música de fondo con fundidos y ducking, efectos de sonido en eventos del ranking,
 * normalización por clip, balance y limitador de picos. Los clips sin audio generan silencio.
 */
import type { AudioSampleSink } from 'mediabunny';
import type { Project } from '@/types/project';
import { timelineEvents, sourceTimeAt, type Segment, type Timeline, type TimelineEvent } from '@/timeline/timeline';
import { AudioCursor, measureRms } from './audioCursor';
import type { StereoBuffer } from './sfx';

export interface MixerSources {
  /** Sumidero de audio por índice de segmento (null si el clip no tiene audio decodificable). */
  segmentAudio: Map<number, AudioSampleSink | null>;
  music: { sink: AudioSampleSink; duration: number } | null;
  /** Efectos ya decodificados/sintetizados a la frecuencia de salida. */
  sfx: Map<string, StereoBuffer>;
}

const TARGET_RMS = 0.12; // ≈ -18 dBFS
const LIMIT_CEILING = 0.944; // ≈ -0.5 dBFS

export class AudioMixer {
  private cursors = new Map<number, AudioCursor>();
  private normGain = new Map<number, number>();
  private musicCursor: AudioCursor | null = null;
  private musicCursorLoop = -1;
  private limiterGain = 1;
  private duckGain = 1;
  private events: TimelineEvent[];
  private readonly clipById: Map<string, Project['clips'][number]>;

  constructor(
    private project: Project,
    private timeline: Timeline,
    private sources: MixerSources,
    readonly sampleRate = 48000,
  ) {
    this.events = timelineEvents(project, timeline);
    this.clipById = new Map(project.clips.map((c) => [c.id, c]));
  }

  get totalFrames(): number {
    return Math.ceil(this.timeline.duration * this.sampleRate);
  }

  /** Pre-análisis para normalización (decodifica en streaming, sin acumular audio). */
  async prepare(onProgress?: (p: number) => void, signal?: AbortSignal) {
    if (!this.project.audio.normalize) return;
    const segs = this.timeline.segments.filter((s) => this.sources.segmentAudio.get(s.index));
    let i = 0;
    for (const s of segs) {
      signal?.throwIfAborted();
      const sink = this.sources.segmentAudio.get(s.index)!;
      const { rms, peak } = await measureRms(sink, s.sourceStart, s.sourceEnd);
      let g = rms > 1e-4 ? TARGET_RMS / rms : 1;
      // Evita amplificar picos más de ~3.5 dB por encima del máximo (el limitador recoge el resto).
      if (peak > 0) g = Math.min(g, 1.5 / peak);
      this.normGain.set(s.index, Math.min(4, Math.max(0.25, g)));
      onProgress?.(++i / segs.length);
    }
  }

  private segmentGain(seg: Segment, t: number): number {
    const clip = seg.clipId ? this.clipById.get(seg.clipId) : undefined;
    if (clip?.muted) return 0;
    let g = (clip?.volume ?? 1) * (this.normGain.get(seg.index) ?? 1);
    const td = this.timeline.transitionDuration;
    const fade = Math.max(0.005, this.project.audio.clipFade);
    const local = t - seg.start;
    const remain = seg.end - t;
    if (td > 0 && seg.kind === 'clip') {
      const prev = this.timeline.segments[seg.index - 1];
      const next = this.timeline.segments[seg.index + 1];
      if (prev?.kind === 'clip' && local < td) g *= local / td;
      else if (local < fade) g *= local / fade;
      if (next?.kind === 'clip' && remain < td) g *= remain / td;
      else if (remain < fade) g *= remain / fade;
    } else {
      if (local < fade) g *= local / fade;
      if (remain < fade) g *= remain / fade;
    }
    return Math.max(0, g);
  }

  /** Renderiza el bloque [startFrame, startFrame + frames) de la salida. */
  async renderBlock(startFrame: number, frames: number): Promise<StereoBuffer> {
    const rate = this.sampleRate;
    const L = new Float32Array(frames);
    const R = new Float32Array(frames);
    const t0 = startFrame / rate;
    const t1 = (startFrame + frames) / rate;

    // 1) Audio de clips.
    for (const seg of this.timeline.segments) {
      if (seg.end <= t0 || seg.start >= t1) {
        if (seg.end <= t0) await this.releaseCursor(seg.index);
        continue;
      }
      const sink = this.sources.segmentAudio.get(seg.index);
      if (!sink) continue;
      const from = Math.max(seg.start, t0);
      const to = Math.min(seg.end, t1);
      const off = Math.round((from - t0) * rate);
      const n = Math.min(frames - off, Math.round((to - from) * rate));
      if (n <= 0) continue;
      let cur = this.cursors.get(seg.index);
      if (!cur) {
        cur = new AudioCursor(sink, sourceTimeAt(seg, from), seg.sourceEnd, rate, seg.speed);
        this.cursors.set(seg.index, cur);
      }
      await cur.mixInto(L, R, off, n, (i) => this.segmentGain(seg, from + i / rate));
    }

    // 2) Ducking: envolvente del bus de clips.
    const duck = new Float32Array(frames).fill(1);
    if (this.sources.music && this.project.audio.ducking) {
      const win = 256;
      for (let i = 0; i < frames; i += win) {
        let sum = 0;
        const end = Math.min(frames, i + win);
        for (let k = i; k < end; k++) sum += L[k] * L[k] + R[k] * R[k];
        const rms = Math.sqrt(sum / ((end - i) * 2));
        const target = rms > 0.02 ? 0.35 : 1;
        const coef = target < this.duckGain ? 0.35 : 0.04; // ataque rápido, liberación lenta
        this.duckGain += (target - this.duckGain) * coef;
        duck.fill(this.duckGain, i, end);
      }
    }

    // 3) Música de fondo (en bucle), con fundidos.
    if (this.sources.music && this.project.audio.musicId) await this.mixMusic(L, R, t0, frames, duck);

    // 4) Efectos de sonido.
    this.mixSfx(L, R, t0, t1);

    // 5) Master: volumen, balance y limitador.
    const a = this.project.audio;
    const gl = a.masterVolume * Math.min(1, 1 - a.pan);
    const gr = a.masterVolume * Math.min(1, 1 + a.pan);
    let lg = this.limiterGain;
    for (let i = 0; i < frames; i++) {
      let l = L[i] * gl;
      let r = R[i] * gr;
      if (a.limiter) {
        const peak = Math.max(Math.abs(l), Math.abs(r)) * lg;
        if (peak > LIMIT_CEILING) lg = LIMIT_CEILING / Math.max(Math.abs(l), Math.abs(r));
        else lg += (1 - lg) * 0.0002;
        l *= lg;
        r *= lg;
      } else {
        l = Math.max(-1, Math.min(1, l));
        r = Math.max(-1, Math.min(1, r));
      }
      L[i] = l;
      R[i] = r;
    }
    this.limiterGain = lg;
    return [L, R];
  }

  private async mixMusic(L: Float32Array, R: Float32Array, t0: number, frames: number, duck: Float32Array) {
    const m = this.sources.music!;
    const rate = this.sampleRate;
    const a = this.project.audio;
    const total = this.timeline.duration;
    if (!(m.duration > 0.05)) return;
    let i = 0;
    while (i < frames) {
      const t = t0 + i / rate;
      const loop = Math.floor(t / m.duration);
      const local = t - loop * m.duration;
      const untilLoopEnd = Math.max(1, Math.round((m.duration - local) * rate));
      const n = Math.min(frames - i, untilLoopEnd);
      if (!this.musicCursor || this.musicCursorLoop !== loop) {
        await this.musicCursor?.dispose();
        this.musicCursor = new AudioCursor(m.sink, local, m.duration, rate, 1);
        this.musicCursorLoop = loop;
      }
      const base = i;
      await this.musicCursor.mixInto(L, R, i, n, (k) => {
        const tt = t0 + (base + k) / rate;
        let g = a.musicVolume * duck[base + k];
        if (a.musicFadeIn > 0 && tt < a.musicFadeIn) g *= tt / a.musicFadeIn;
        if (a.musicFadeOut > 0 && total - tt < a.musicFadeOut) g *= Math.max(0, (total - tt) / a.musicFadeOut);
        return g;
      });
      i += n;
    }
  }

  private mixSfx(L: Float32Array, R: Float32Array, t0: number, t1: number) {
    const rate = this.sampleRate;
    const slots = this.project.audio.sfx;
    for (const ev of this.events) {
      const slot = ev.kind === 'clipChange' ? slots.clipChange : ev.kind === 'nameReveal' ? slots.nameReveal : ev.kind === 'finalReveal' ? (slots.finalReveal.sound ? slots.finalReveal : slots.nameReveal) : slots.end;
      if (!slot.sound) continue;
      const buf = this.sources.sfx.get(slot.sound);
      if (!buf) continue;
      const evEnd = ev.time + buf[0].length / rate;
      if (evEnd <= t0 || ev.time >= t1) continue;
      const startOut = Math.round((ev.time - t0) * rate);
      for (let k = Math.max(0, -startOut); k < buf[0].length; k++) {
        const o = startOut + k;
        if (o >= L.length) break;
        L[o] += buf[0][k] * slot.volume;
        R[o] += buf[1][k] * slot.volume;
      }
    }
  }

  private async releaseCursor(index: number) {
    const c = this.cursors.get(index);
    if (c) {
      this.cursors.delete(index);
      await c.dispose();
    }
  }

  async dispose() {
    for (const k of [...this.cursors.keys()]) await this.releaseCursor(k);
    await this.musicCursor?.dispose();
    this.musicCursor = null;
  }
}
