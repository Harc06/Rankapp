/**
 * Motor A + B: exportación offline con WebCodecs (decodificación/codificación) y Mediabunny
 * (demultiplexado, multiplexado MP4, timestamps). Genera fotogramas a partir de la línea de tiempo
 * determinista — NO es una grabación de pantalla y no depende de la reproducción en tiempo real.
 *
 * Este módulo funciona tanto dentro de un Web Worker (OffscreenCanvas) como en el hilo principal.
 */
import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  BufferSource,
  BufferTarget,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  VideoSampleSink,
  type InputVideoTrack,
  type StreamTargetChunk,
  type VideoSample,
} from 'mediabunny';
import type { Project } from '@/types/project';
import { buildTimeline, getCompositionStateAtTime, type LayerRef, type Timeline } from '@/timeline/timeline';
import { Compositor, type FrameImage } from '@/composition/compositor';
import { clearLayoutCache } from '@/graphics/layout';
import { loadFontData, loadFontFiles, type FontFileDescriptor } from '@/core/fonts';
import { AudioMixer, type MixerSources } from '@/audio/mixer';
import { synthesizeSfx, type StereoBuffer } from '@/audio/sfx';
import { chooseCodecs, ExportError, type CodecChoice } from '@/engines/codecs';

export type ExportStage =
  | 'preparing'
  | 'analyzing'
  | 'decoding'
  | 'composing'
  | 'encoding'
  | 'audio'
  | 'muxing'
  | 'validating'
  | 'done';

export interface ExportProgress {
  stage: ExportStage;
  /** 0..1 calculado a partir de fotogramas reales procesados. */
  progress: number;
  frame: number;
  totalFrames: number;
  bytesWritten: number;
  /** Fotogramas procesados por segundo de reloj (velocidad real medida). */
  renderFps: number;
  elapsedMs: number;
  message?: string;
}

export interface ExportRequest {
  project: Project;
  /** Archivos por id de medio (clips, intro/outro, música, efectos personalizados). */
  files: Record<string, Blob>;
  fontFiles: FontFileDescriptor[];
  customFonts: { family: string; weight: number; data: ArrayBuffer }[];
  baseUrl: string;
  output: { kind: 'buffer' } | { kind: 'opfs'; name: string };
  /** Límite de cola del codificador para dispositivos con poca memoria. */
  maxEncodeQueue?: number;
}

export interface ExportResult {
  blob: Blob | null;
  opfsName: string | null;
  size: number;
  mimeType: string;
  videoCodec: string;
  audioCodec: string | null;
  width: number;
  height: number;
  fps: number;
  duration: number;
  frames: number;
  notes: string[];
  /** Tiempo acumulado por fase (ms). La codificación incluye la espera por la cola del codificador. */
  timing: { decodeMs: number; composeMs: number; encodeMs: number; audioMs: number };
  elapsedMs: number;
  engine: 'webcodecs';
  validation: ValidationReport;
}

export interface ValidationReport {
  ok: boolean;
  container: string;
  duration: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  issues: string[];
}

/** Cursor de video de avance secuencial: mantiene como máximo 2 fotogramas abiertos. */
class VideoCursor {
  private iter: AsyncGenerator<VideoSample, void, unknown>;
  private current: VideoSample | null = null;
  private next: VideoSample | null = null;
  private done = false;

  constructor(sink: VideoSampleSink, start: number, end: number) {
    this.iter = sink.samples(start, end + 0.5);
  }

  async at(t: number): Promise<VideoSample | null> {
    if (!this.current && !this.done) {
      const r = await this.iter.next();
      if (r.done) this.done = true;
      else this.current = r.value;
    }
    while (!this.done) {
      if (!this.next) {
        const r = await this.iter.next();
        if (r.done) {
          this.done = true;
          break;
        }
        this.next = r.value;
      }
      if (this.next.timestamp <= t + 1e-4) {
        this.current?.close();
        this.current = this.next;
        this.next = null;
      } else break;
    }
    return this.current;
  }

  async dispose() {
    this.current?.close();
    this.next?.close();
    this.current = this.next = null;
    try {
      await this.iter.return(undefined);
    } catch {
      /* ignorar */
    }
  }
}

interface OpenMedia {
  input: Input | null;
  video: InputVideoTrack | null;
  videoSink: VideoSampleSink | null;
  audioSink: AudioSampleSink | null;
  image: ImageBitmap | null;
}

function isImage(b: Blob) {
  return b.type.startsWith('image/');
}

async function openMedia(id: string, blob: Blob, hw: Project['export']['hardware']): Promise<OpenMedia> {
  if (isImage(blob)) {
    return { input: null, video: null, videoSink: null, audioSink: null, image: await createImageBitmap(blob) };
  }
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  let video: InputVideoTrack | null = null;
  try {
    video = await input.getPrimaryVideoTrack();
  } catch (e) {
    input.dispose();
    throw new ExportError('decode-failed', `No se pudo leer el archivo (${id}): ${(e as Error).message}`, ['Convierte el archivo con el motor FFmpeg WASM desde la biblioteca.']);
  }
  if (!video) {
    input.dispose();
    throw new ExportError('decode-failed', `El archivo ${id} no contiene una pista de video.`);
  }
  if (!(await video.canDecode())) {
    input.dispose();
    const codec = video.codec ?? 'desconocido';
    throw new ExportError('unsupported-codec', `Tu navegador no admite decodificar el códec de video "${codec}" de este archivo.`, [
      'Convierte el clip a H.264 desde la biblioteca (motor FFmpeg WASM local).',
      'Prueba con otro navegador (Chrome/Edge suelen admitir más códecs).',
    ]);
  }
  const audio = await input.getPrimaryAudioTrack().catch(() => null);
  const audioOk = audio ? await audio.canDecode().catch(() => false) : false;
  return {
    input,
    video,
    videoSink: new VideoSampleSink(video, hw !== 'no-preference' ? { hardwareAcceleration: hw } : undefined),
    audioSink: audio && audioOk ? new AudioSampleSink(audio) : null,
    image: null,
  };
}

async function openOpfsWritable(name: string): Promise<{ writable: WritableStream<StreamTargetChunk>; close: () => Promise<void>; file: () => Promise<File> }> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle('exports', { create: true });
  const fh = await dir.getFileHandle(name, { create: true });
  const anyFh = fh as FileSystemFileHandle & { createSyncAccessHandle?: () => Promise<{ write(d: Uint8Array, o: { at: number }): number; flush(): void; close(): void; truncate(n: number): void }> };
  if (typeof anyFh.createSyncAccessHandle === 'function' && typeof (globalThis as { document?: unknown }).document === 'undefined') {
    const h = await anyFh.createSyncAccessHandle();
    h.truncate(0);
    return {
      writable: new WritableStream<StreamTargetChunk>({ write: (c) => void h.write(c.data, { at: c.position }) }),
      close: async () => {
        h.flush();
        h.close();
      },
      file: () => fh.getFile(),
    };
  }
  if (typeof (fh as { createWritable?: unknown }).createWritable === 'function') {
    const w = await (fh as unknown as { createWritable(o?: { keepExistingData?: boolean }): Promise<FileSystemWritableFileStream> }).createWritable({ keepExistingData: false });
    return {
      writable: new WritableStream<StreamTargetChunk>({ write: (c) => w.write({ type: 'write', position: c.position, data: c.data }) }),
      close: () => w.close(),
      file: () => fh.getFile(),
    };
  }
  throw new ExportError('storage', 'Este navegador no permite escribir en el almacenamiento privado (OPFS).');
}

export async function removeOpfsExport(name: string) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('exports', { create: true });
    await dir.removeEntry(name);
  } catch {
    /* ignorar */
  }
}

export async function validateMp4(blob: Blob, expected: { width: number; height: number; duration: number; audio: boolean }): Promise<ValidationReport> {
  const input = new Input({ source: blob instanceof Blob ? new BlobSource(blob) : new BufferSource(blob), formats: ALL_FORMATS });
  const issues: string[] = [];
  try {
    const fmt = await input.getFormat();
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    const duration = await input.computeDuration();
    const report: ValidationReport = {
      ok: true,
      container: fmt.name,
      duration,
      width: v?.displayWidth ?? 0,
      height: v?.displayHeight ?? 0,
      hasVideo: !!v,
      hasAudio: !!a,
      videoCodec: v?.codec ?? null,
      audioCodec: a?.codec ?? null,
      issues,
    };
    if (!/mp4/i.test(fmt.name)) issues.push(`Contenedor inesperado: ${fmt.name}`);
    if (!v) issues.push('El archivo no contiene pista de video.');
    if (v && (report.width !== expected.width || report.height !== expected.height)) issues.push(`Resolución ${report.width}×${report.height} distinta a la solicitada ${expected.width}×${expected.height}.`);
    if (Math.abs(duration - expected.duration) > 0.25) issues.push(`Duración ${duration.toFixed(2)} s distinta a la esperada ${expected.duration.toFixed(2)} s.`);
    if (expected.audio && !a) issues.push('Falta la pista de audio.');
    report.ok = issues.length === 0;
    return report;
  } finally {
    input.dispose();
  }
}

export async function runWebCodecsExport(req: ExportRequest, onProgress: (p: ExportProgress) => void, signal: AbortSignal): Promise<ExportResult> {
  const t0 = performance.now();
  const { project } = req;
  const S = project.export;
  const W = S.width;
  const H = S.height;
  const fps = S.fps;
  let bytes = 0;
  const report = (p: Partial<ExportProgress> & { stage: ExportStage }) =>
    onProgress({ progress: 0, frame: 0, totalFrames: 0, bytesWritten: bytes, renderFps: 0, elapsedMs: performance.now() - t0, ...p });

  // 1. Validar proyecto y línea de tiempo.
  report({ stage: 'preparing', message: 'Validando proyecto' });
  const timeline: Timeline = buildTimeline(project);
  if (timeline.errors.length) throw new ExportError('invalid-project', timeline.errors.join(' '));
  if (timeline.duration <= 0) throw new ExportError('invalid-project', 'El proyecto no tiene duración.');
  for (const seg of timeline.segments) if (seg.mediaId && !req.files[seg.mediaId]) throw new ExportError('missing-file', 'El archivo original ya no está disponible. El proyecto necesita volver a asociar sus videos.');

  // 2. Fuentes (se espera a que estén listas antes de dibujar).
  report({ stage: 'preparing', message: 'Cargando fuentes' });
  await loadFontFiles(req.fontFiles, req.baseUrl);
  for (const f of req.customFonts) await loadFontData(f.family, f.weight, f.data);
  clearLayoutCache();

  // 3. Abrir medios y analizar.
  report({ stage: 'analyzing', message: 'Analizando clips' });
  const media = new Map<string, OpenMedia>();
  const disposeAll: (() => void)[] = [];
  const cursors = new Map<number, VideoCursor>();
  let output: Output | null = null;
  let opfs: Awaited<ReturnType<typeof openOpfsWritable>> | null = null;
  let mixer: AudioMixer | null = null;

  try {
    for (const seg of timeline.segments) {
      if (!seg.mediaId || media.has(seg.mediaId)) continue;
      signal.throwIfAborted();
      const m = await openMedia(seg.mediaId, req.files[seg.mediaId], S.hardware);
      media.set(seg.mediaId, m);
      disposeAll.push(() => {
        m.input?.dispose();
        m.image?.close();
      });
    }
    let music: MixerSources['music'] = null;
    if (project.audio.musicId && req.files[project.audio.musicId]) {
      const input = new Input({ source: new BlobSource(req.files[project.audio.musicId]), formats: ALL_FORMATS });
      disposeAll.push(() => input.dispose());
      const track = await input.getPrimaryAudioTrack();
      if (track && (await track.canDecode())) music = { sink: new AudioSampleSink(track), duration: await input.computeDuration([track]) };
    }
    const sfx = new Map<string, StereoBuffer>();
    for (const slot of Object.values(project.audio.sfx)) {
      if (!slot.sound || sfx.has(slot.sound)) continue;
      if (slot.sound.startsWith('builtin:')) {
        const b = synthesizeSfx(slot.sound, 48000);
        if (b) sfx.set(slot.sound, b);
      } else if (req.files[slot.sound]) {
        const b = await decodeShortAudio(req.files[slot.sound], 48000);
        if (b) sfx.set(slot.sound, b);
      }
    }

    const segmentAudio = new Map<number, AudioSampleSink | null>();
    for (const seg of timeline.segments) segmentAudio.set(seg.index, seg.mediaId ? (media.get(seg.mediaId)?.audioSink ?? null) : null);
    const hasAudio = [...segmentAudio.values()].some(Boolean) || !!music || sfx.size > 0;

    // 4. Códecs reales.
    const codecs: CodecChoice = await chooseCodecs(S, hasAudio);

    // 5. Salida MP4.
    let target: BufferTarget | StreamTarget;
    if (req.output.kind === 'opfs') {
      opfs = await openOpfsWritable(req.output.name);
      target = new StreamTarget(opfs.writable, { chunked: true, chunkSize: 4 * 1024 * 1024 });
    } else target = new BufferTarget();
    output = new Output({
      format: new Mp4OutputFormat({ fastStart: req.output.kind === 'buffer' ? 'in-memory' : false }),
      target,
    });

    const canvas: OffscreenCanvas | HTMLCanvasElement =
      typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = canvas.getContext('2d', { alpha: false }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!ctx) throw new ExportError('no-engine', 'No se pudo crear el lienzo 2D para componer.');

    const videoSource = new CanvasSource(canvas, {
      codec: codecs.video,
      bitrate: codecs.bitrate,
      keyFrameInterval: 2,
      latencyMode: 'quality',
      bitrateMode: 'variable',
      ...(S.hardware !== 'no-preference' ? { hardwareAcceleration: S.hardware } : {}),
    });
    output.addVideoTrack(videoSource, { frameRate: fps });
    let audioSource: AudioSampleSource | null = null;
    if (codecs.audio) {
      audioSource = new AudioSampleSource({ codec: codecs.audio, bitrate: S.audioBitrate });
      output.addAudioTrack(audioSource);
    }
    await output.start();

    // 6. Audio: pre-análisis de normalización.
    if (audioSource) {
      mixer = new AudioMixer(project, timeline, { segmentAudio, music, sfx }, 48000);
      report({ stage: 'audio', message: 'Analizando niveles de audio' });
      await mixer.prepare(undefined, signal);
    }

    // 7. Bucle principal de fotogramas.
    const totalFrames = Math.max(1, Math.round(timeline.duration * fps));
    const compositor = new Compositor();
    const audioBlock = 24000; // 0.5 s
    let audioFrame = 0;
    const totalAudioFrames = Math.round((totalFrames / fps) * 48000);
    let lastReport = 0;

    const pushAudioUntil = async (seconds: number) => {
      if (!mixer || !audioSource) return;
      const until = Math.min(totalAudioFrames, Math.round(seconds * 48000));
      while (audioFrame < until) {
        const n = Math.min(audioBlock, totalAudioFrames - audioFrame);
        const [L, R] = await mixer.renderBlock(audioFrame, n);
        const data = new Float32Array(n * 2);
        data.set(L, 0);
        data.set(R, n);
        const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: 48000, timestamp: audioFrame / 48000 });
        await audioSource.add(sample);
        sample.close();
        audioFrame += n;
      }
    };

    const frameFor = async (ref: LayerRef | null): Promise<VideoSample | ImageBitmap | null> => {
      if (!ref?.segment.mediaId) return null;
      const m = media.get(ref.segment.mediaId);
      if (!m) return null;
      if (m.image) return m.image;
      let c = cursors.get(ref.segment.index);
      if (!c) {
        c = new VideoCursor(m.videoSink!, ref.sourceTime, ref.segment.sourceEnd);
        cursors.set(ref.segment.index, c);
      }
      return c.at(ref.sourceTime);
    };
    const toImage = (f: VideoSample | ImageBitmap | null): FrameImage | null => {
      if (!f) return null;
      if (f instanceof ImageBitmap) return { source: f, width: f.width, height: f.height, rotation: 0 };
      return { source: f.toCanvasImageSource(), width: f.squarePixelWidth, height: f.squarePixelHeight, rotation: f.rotation };
    };

    const perf = { decodeMs: 0, composeMs: 0, encodeMs: 0, audioMs: 0 };
    for (let i = 0; i < totalFrames; i++) {
      signal.throwIfAborted();
      const t = i / fps;
      const state = getCompositionStateAtTime(project, timeline, t);
      let m0 = performance.now();
      const [pf, sf] = await Promise.all([frameFor(state.primary), frameFor(state.secondary)]);
      let m1 = performance.now();
      perf.decodeMs += m1 - m0;
      // Importante: toCanvasImageSource() debe usarse en el mismo tick que el dibujo.
      compositor.draw(ctx, project, state, { primary: toImage(pf), secondary: toImage(sf) }, W, H);
      m0 = performance.now();
      perf.composeMs += m0 - m1;
      await videoSource.add(t, 1 / fps);
      m1 = performance.now();
      perf.encodeMs += m1 - m0;

      // Liberar cursores de segmentos que ya terminaron.
      for (const [idx, c] of cursors) {
        const seg = timeline.segments[idx];
        if (seg.end < t - 0.05) {
          cursors.delete(idx);
          await c.dispose();
        }
      }
      // Intercalar audio para mantener el multiplexado equilibrado.
      const a0 = performance.now();
      await pushAudioUntil(t + 1);
      perf.audioMs += performance.now() - a0;

      const now = performance.now();
      if (now - lastReport > 200 || i === totalFrames - 1) {
        lastReport = now;
        const elapsed = now - t0;
        report({ stage: 'composing', progress: ((i + 1) / totalFrames) * 0.97, frame: i + 1, totalFrames, renderFps: (i + 1) / (elapsed / 1000) });
      }
    }
    await pushAudioUntil(totalFrames / fps + 1);
    for (const c of cursors.values()) await c.dispose();
    cursors.clear();

    report({ stage: 'muxing', progress: 0.98, frame: totalFrames, totalFrames, message: 'Finalizando codificación y multiplexando' });
    await output.finalize();
    if (opfs) await opfs.close();

    // 8. Resultado y validación.
    report({ stage: 'validating', progress: 0.99, frame: totalFrames, totalFrames });
    let blob: Blob | null = null;
    let fileForCheck: Blob;
    if (req.output.kind === 'buffer') {
      const buf = (target as BufferTarget).buffer;
      if (!buf) throw new ExportError('encode-failed', 'El multiplexor no produjo datos.');
      blob = new Blob([buf], { type: 'video/mp4' });
      fileForCheck = blob;
    } else {
      fileForCheck = await opfs!.file();
    }
    bytes = fileForCheck.size;
    const validation = await validateMp4(fileForCheck, { width: W, height: H, duration: totalFrames / fps, audio: !!codecs.audio });
    const result: ExportResult = {
      blob,
      opfsName: req.output.kind === 'opfs' ? req.output.name : null,
      size: fileForCheck.size,
      mimeType: 'video/mp4',
      videoCodec: codecs.video,
      audioCodec: codecs.audio,
      width: W,
      height: H,
      fps,
      duration: totalFrames / fps,
      frames: totalFrames,
      notes: [...codecs.notes, `Reparto del tiempo: decodificación ${(perf.decodeMs / 1000).toFixed(1)} s · composición ${(perf.composeMs / 1000).toFixed(1)} s · codificación ${(perf.encodeMs / 1000).toFixed(1)} s · audio ${(perf.audioMs / 1000).toFixed(1)} s.`],
      timing: perf,
      elapsedMs: performance.now() - t0,
      engine: 'webcodecs',
      validation,
    };
    report({ stage: 'done', progress: 1, frame: totalFrames, totalFrames });
    return result;
  } catch (e) {
    if (output && output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    if (opfs) await opfs.close().catch(() => {});
    if (req.output.kind === 'opfs') await removeOpfsExport(req.output.name);
    if (signal.aborted) throw new ExportError('cancelled', 'Exportación cancelada.');
    if (e instanceof ExportError) throw e;
    const msg = (e as Error)?.message ?? String(e);
    throw new ExportError('encode-failed', `El motor de codificación falló: ${msg}`, ['Reintenta la exportación.', 'Prueba con una resolución menor o con otro códec.', 'Cambia de motor en Configuración → Motor multimedia.']);
  } finally {
    for (const c of cursors.values()) await c.dispose().catch(() => {});
    await mixer?.dispose().catch(() => {});
    disposeAll.forEach((d) => d());
  }
}

/** Decodifica un audio corto (efecto personalizado) completo a estéreo Float32 a la frecuencia indicada. */
async function decodeShortAudio(blob: Blob, rate: number): Promise<StereoBuffer | null> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const dur = Math.min(10, await input.computeDuration([track]));
    const n = Math.ceil(dur * rate);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const { AudioCursor } = await import('@/audio/audioCursor');
    const cur = new AudioCursor(new AudioSampleSink(track), 0, dur, rate, 1);
    await cur.mixInto(L, R, 0, n, () => 1);
    await cur.dispose();
    return [L, R];
  } finally {
    input.dispose();
  }
}

export function serializeError(e: unknown): { code: string; message: string; suggestions: string[] } {
  if (e instanceof ExportError) return { code: e.code, message: e.message, suggestions: e.suggestions };
  if (e && typeof e === 'object' && 'name' in e && (e as Error).name === 'AbortError') return { code: 'cancelled', message: 'Exportación cancelada.', suggestions: [] };
  return { code: 'encode-failed', message: (e as Error)?.message ?? String(e), suggestions: [] };
}
