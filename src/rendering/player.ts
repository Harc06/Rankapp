/**
 * Reproductor de vista previa. Usa EXACTAMENTE la misma línea de tiempo (getCompositionStateAtTime)
 * y el mismo compositor que la exportación; solo cambia la fuente de fotogramas (<video> nativo).
 * Puede renderizar a menor resolución sin afectar la resolución final.
 */
import type { Project } from '@/types/project';
import { buildTimeline, getCompositionStateAtTime, timelineEvents, type CompositionState, type LayerRef, type Timeline, type TimelineEvent } from '@/timeline/timeline';
import { Compositor, type CompositorOptions, type FrameImage } from '@/composition/compositor';
import { synthesizeSfx } from '@/audio/sfx';

export type MediaResolver = (mediaId: string) => Promise<Blob | null>;

interface MediaEl {
  el: HTMLVideoElement | null;
  image: ImageBitmap | null;
  url: string | null;
  ready: Promise<void>;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
}

export interface PlayerOptions {
  /** Destino de audio: altavoces (vista previa) o un MediaStream (grabación MediaRecorder). */
  audioDestination?: 'speakers' | 'stream';
  guides?: CompositorOptions['guides'];
}

export class PreviewPlayer {
  private compositor = new Compositor();
  private media = new Map<string, MediaEl>();
  private timeline: Timeline;
  private events: TimelineEvent[] = [];
  private raf = 0;
  private playing = false;
  private startWall = 0;
  private startT = 0;
  private t = 0;
  private rate = 1;
  private disposed = false;
  private audioCtx: AudioContext | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private musicGain: GainNode | null = null;
  private sfxBuffers = new Map<string, AudioBuffer>();
  private lastEventT = 0;
  private drawPending = false;
  onTime?: (t: number, state: CompositionState) => void;
  onEnded?: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private project: Project,
    private resolve: MediaResolver,
    private opts: PlayerOptions = {},
  ) {
    this.timeline = buildTimeline(project);
    this.events = timelineEvents(project, this.timeline);
    void this.syncMedia();
  }

  get duration() {
    return this.timeline.duration;
  }
  get currentTime() {
    return this.t;
  }
  get isPlaying() {
    return this.playing;
  }
  get audioStream(): MediaStream | null {
    return this.streamDest?.stream ?? null;
  }

  setGuides(g: CompositorOptions['guides']) {
    this.opts.guides = g;
    this.requestDraw();
  }

  setProject(p: Project) {
    this.project = p;
    this.timeline = buildTimeline(p);
    this.events = timelineEvents(p, this.timeline);
    if (this.t > this.timeline.duration) this.t = this.timeline.duration;
    void this.syncMedia().then(() => this.requestDraw());
    this.requestDraw();
  }

  private ensureAudio(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.audioCtx = new AC({ sampleRate: 48000 });
    if (this.opts.audioDestination === 'stream') this.streamDest = this.audioCtx.createMediaStreamDestination();
    return this.audioCtx;
  }

  private get audioOut(): AudioNode | null {
    const ctx = this.audioCtx;
    if (!ctx) return null;
    return this.streamDest ?? ctx.destination;
  }

  private async syncMedia() {
    const ids = new Set<string>();
    for (const s of this.timeline.segments) if (s.mediaId) ids.add(s.mediaId);
    for (const id of ids) {
      if (this.media.has(id)) continue;
      const entry: MediaEl = { el: null, image: null, url: null, ready: Promise.resolve(), source: null, gain: null };
      this.media.set(id, entry);
      entry.ready = (async () => {
        const blob = await this.resolve(id);
        if (!blob || this.disposed) return;
        if (blob.type.startsWith('image/')) {
          entry.image = await createImageBitmap(blob);
          return;
        }
        const el = document.createElement('video');
        el.playsInline = true;
        el.preload = 'auto';
        el.muted = this.opts.audioDestination !== 'stream';
        el.crossOrigin = 'anonymous';
        entry.url = URL.createObjectURL(blob);
        el.src = entry.url;
        entry.el = el;
        await new Promise<void>((res) => {
          if (el.readyState >= 2) return res();
          el.addEventListener('loadeddata', () => res(), { once: true });
          el.addEventListener('error', () => res(), { once: true });
        });
      })();
    }
    // Liberar medios que ya no se usan (revocar Object URLs).
    for (const [id, m] of this.media) {
      if (!ids.has(id)) {
        this.releaseMedia(m);
        this.media.delete(id);
      }
    }
    await this.syncMusic();
  }

  private async syncMusic() {
    const id = this.project.audio.musicId;
    if (!id) {
      this.musicEl?.pause();
      return;
    }
    if (this.musicEl?.dataset.id === id) return;
    const blob = await this.resolve(id);
    if (!blob) return;
    if (this.musicEl) {
      URL.revokeObjectURL(this.musicEl.src);
      this.musicEl.pause();
    }
    const el = new Audio();
    el.dataset.id = id;
    el.loop = true;
    el.src = URL.createObjectURL(blob);
    this.musicEl = el;
    this.musicGain = null;
  }

  private releaseMedia(m: MediaEl) {
    m.el?.pause();
    if (m.el) {
      m.el.removeAttribute('src');
      m.el.load();
    }
    if (m.url) URL.revokeObjectURL(m.url);
    m.image?.close();
    m.source?.disconnect();
  }

  async ready() {
    await Promise.all([...this.media.values()].map((m) => m.ready));
  }

  play() {
    if (this.playing || this.timeline.duration <= 0) return;
    if (this.t >= this.timeline.duration - 0.01) this.t = 0;
    const ctx = this.ensureAudio();
    void ctx?.resume();
    this.playing = true;
    this.startWall = performance.now();
    this.startT = this.t;
    this.lastEventT = this.t;
    this.loop();
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const m of this.media.values()) m.el?.pause();
    this.musicEl?.pause();
    this.requestDraw();
  }

  async seek(t: number) {
    this.t = Math.max(0, Math.min(t, this.timeline.duration));
    if (this.playing) {
      this.startWall = performance.now();
      this.startT = this.t;
      this.lastEventT = this.t;
    } else await this.drawAt(this.t, true);
  }

  setRate(r: number) {
    if (this.playing) {
      this.startT = this.t;
      this.startWall = performance.now();
    }
    this.rate = r;
  }

  private loop = () => {
    if (!this.playing || this.disposed) return;
    const now = performance.now();
    this.t = this.startT + ((now - this.startWall) / 1000) * this.rate;
    if (this.t >= this.timeline.duration) {
      this.t = this.timeline.duration;
      void this.drawAt(this.t, false);
      this.pause();
      this.onEnded?.();
      return;
    }
    this.fireSfx(this.t);
    void this.drawAt(this.t, false);
    this.raf = requestAnimationFrame(this.loop);
  };

  private fireSfx(t: number) {
    const ctx = this.audioCtx;
    if (!ctx || this.rate !== 1) {
      this.lastEventT = t;
      return;
    }
    const slots = this.project.audio.sfx;
    for (const ev of this.events) {
      if (ev.time <= this.lastEventT || ev.time > t) continue;
      const slot = ev.kind === 'clipChange' ? slots.clipChange : ev.kind === 'nameReveal' ? slots.nameReveal : ev.kind === 'finalReveal' ? (slots.finalReveal.sound ? slots.finalReveal : slots.nameReveal) : slots.end;
      if (!slot.sound) continue;
      void this.playSfx(slot.sound, slot.volume * this.project.audio.masterVolume);
    }
    this.lastEventT = t;
  }

  private async playSfx(id: string, volume: number) {
    const ctx = this.audioCtx;
    const out = this.audioOut;
    if (!ctx || !out) return;
    let buf = this.sfxBuffers.get(id);
    if (!buf) {
      if (id.startsWith('builtin:')) {
        const s = synthesizeSfx(id, ctx.sampleRate);
        if (!s) return;
        buf = ctx.createBuffer(2, s[0].length, ctx.sampleRate);
        buf.copyToChannel(s[0] as Float32Array<ArrayBuffer>, 0);
        buf.copyToChannel(s[1] as Float32Array<ArrayBuffer>, 1);
      } else {
        const blob = await this.resolve(id);
        if (!blob) return;
        buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      }
      this.sfxBuffers.set(id, buf);
    }
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = volume;
    src.buffer = buf;
    src.connect(g).connect(out);
    src.start();
  }

  requestDraw() {
    if (this.playing || this.drawPending) return;
    this.drawPending = true;
    requestAnimationFrame(() => {
      this.drawPending = false;
      void this.drawAt(this.t, false);
    });
  }

  private async frameFor(ref: LayerRef | null, active: boolean, waitSeek: boolean, volScale = 1): Promise<FrameImage | null> {
    if (!ref?.segment.mediaId) return null;
    const m = this.media.get(ref.segment.mediaId);
    if (!m) return null;
    if (m.image) return { source: m.image, width: m.image.width, height: m.image.height, rotation: 0 };
    const el = m.el;
    if (!el) return null;
    const clip = ref.segment.clipId ? this.project.clips.find((c) => c.id === ref.segment.clipId) : null;
    if (this.playing && active) {
      const rate = ref.segment.speed * this.rate;
      if (Math.abs(el.playbackRate - rate) > 1e-3) el.playbackRate = Math.min(16, Math.max(0.0625, rate));
      if (Math.abs(el.currentTime - ref.sourceTime) > 0.25) el.currentTime = ref.sourceTime;
      if (el.paused) void el.play().catch(() => {});
      this.routeAudio(m, clip?.muted ? 0 : (clip?.volume ?? 1) * this.project.audio.masterVolume * volScale);
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - ref.sourceTime) > 0.02) {
        el.currentTime = ref.sourceTime;
        if (waitSeek) await new Promise<void>((r) => el.addEventListener('seeked', () => r(), { once: true }));
      }
    }
    if (el.readyState < 2 || !el.videoWidth) return null;
    // El elemento <video> ya aplica la rotación de metadatos: rotación 0.
    return { source: el, width: el.videoWidth, height: el.videoHeight, rotation: 0 };
  }

  private routeAudio(m: MediaEl, volume: number) {
    const el = m.el!;
    const ctx = this.audioCtx;
    if (ctx && !m.source) {
      try {
        m.source = ctx.createMediaElementSource(el);
        m.gain = ctx.createGain();
        m.source.connect(m.gain).connect(this.audioOut!);
        el.muted = false;
      } catch {
        m.source = null;
      }
    }
    if (m.gain) m.gain.gain.value = volume;
    else {
      el.muted = volume <= 0;
      el.volume = Math.min(1, Math.max(0, volume));
    }
  }

  private syncMusicPlayback() {
    const el = this.musicEl;
    if (!el) return;
    const a = this.project.audio;
    if (!this.playing || !a.musicId) {
      if (!el.paused) el.pause();
      return;
    }
    const ctx = this.audioCtx;
    if (ctx && !this.musicGain) {
      try {
        const src = ctx.createMediaElementSource(el);
        this.musicGain = ctx.createGain();
        src.connect(this.musicGain).connect(this.audioOut!);
      } catch {
        this.musicGain = null;
      }
    }
    let v = a.musicVolume * a.masterVolume;
    if (a.musicFadeIn > 0 && this.t < a.musicFadeIn) v *= this.t / a.musicFadeIn;
    const remain = this.timeline.duration - this.t;
    if (a.musicFadeOut > 0 && remain < a.musicFadeOut) v *= remain / a.musicFadeOut;
    if (this.musicGain) this.musicGain.gain.value = v;
    else el.volume = Math.min(1, Math.max(0, v));
    const d = el.duration || 0;
    const want = d > 0 ? this.t % d : this.t;
    if (Math.abs(el.currentTime - want) > 0.3) el.currentTime = want;
    if (el.paused) void el.play().catch(() => {});
  }

  private async drawAt(t: number, waitSeek: boolean) {
    const project = this.project;
    const state = getCompositionStateAtTime(project, this.timeline, t);
    const activeIds = new Set([state.primary?.segment.mediaId, state.secondary?.segment.mediaId]);
    for (const [id, m] of this.media) if (!activeIds.has(id) && m.el && !m.el.paused) m.el.pause();
    const p = state.transition?.progress ?? 1;
    const [primary, secondary] = await Promise.all([
      this.frameFor(state.primary, true, waitSeek, state.secondary ? p : 1),
      this.frameFor(state.secondary, true, waitSeek, 1 - p),
    ]);
    this.syncMusicPlayback();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.compositor.draw(ctx, project, state, { primary, secondary }, this.canvas.width, this.canvas.height, { guides: this.opts.guides });
    this.onTime?.(t, state);
  }

  dispose() {
    this.disposed = true;
    this.pause();
    for (const m of this.media.values()) this.releaseMedia(m);
    this.media.clear();
    if (this.musicEl) {
      URL.revokeObjectURL(this.musicEl.src);
      this.musicEl.pause();
    }
    void this.audioCtx?.close();
  }
}
