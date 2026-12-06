/**
 * Orquestador multimedia: selecciona el mejor motor disponible (o el elegido manualmente),
 * prepara los archivos desde el almacenamiento local y ejecuta la exportación.
 * Interfaz única para la UI, la cola y la API JavaScript pública.
 */
import type { Project } from '@/types/project';
import { getCapabilities, type Capabilities } from '@/compatibility/capabilities';
import { BUILTIN_FONT_FILES } from '@/core/fonts';
import { db } from '@/storage/db';
import { getMediaBlob, hasOpfs } from '@/storage/files';
import { ExportError } from './codecMeta';
import type { ExportProgress, ExportRequest, ExportResult } from './webcodecs/exportCore';
import { acquireWakeLock } from '@/utils/wakeLock';

export type EngineId = 'webcodecs-worker' | 'webcodecs-main' | 'mediarecorder';

export interface EngineOutcome {
  engine: EngineId;
  blob: Blob | null;
  opfsName: string | null;
  size: number;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  fps: number;
  duration: number;
  videoCodec: string;
  audioCodec: string | null;
  elapsedMs: number;
  notes: string[];
  validationOk: boolean;
  validationIssues: string[];
}

export interface RunExportOptions {
  onProgress?: (p: ExportProgress & { engine: EngineId }) => void;
  signal?: AbortSignal;
  /** Fuerza un motor (configuración avanzada). */
  engine?: 'auto' | 'webcodecs' | 'mediarecorder';
  /** Nombre de archivo OPFS para la salida en streaming. */
  outputName?: string;
}

export async function resolveMedia(id: string): Promise<Blob | null> {
  const row = await db.media.get(id);
  return getMediaBlob(id, row?.storage);
}

export function chooseEngine(caps: Capabilities, pref: 'auto' | 'webcodecs' | 'mediarecorder'): EngineId {
  const wc = caps.recommended === 'webcodecs-worker' || caps.recommended === 'webcodecs-main';
  if (pref === 'mediarecorder') {
    if (!caps.mediaRecorder.available) throw new ExportError('no-engine', 'MediaRecorder no está disponible en este navegador.');
    return 'mediarecorder';
  }
  if (pref === 'webcodecs' && !wc) throw new ExportError('no-engine', 'WebCodecs no está disponible en este navegador. Cambia el motor a "Automático".');
  if (wc) return caps.recommended as EngineId;
  if (caps.recommended === 'mediarecorder') return 'mediarecorder';
  throw new ExportError('no-engine', 'Este navegador no puede codificar video. Usa una versión reciente de Chrome, Edge, Safari (16.4+) o Firefox (130+).');
}

async function collectFiles(project: Project): Promise<Record<string, Blob>> {
  const ids = new Set<string>();
  for (const c of project.clips) if (c.mediaId) ids.add(c.mediaId);
  if (project.intro.enabled && project.intro.mediaId) ids.add(project.intro.mediaId);
  if (project.outro.enabled && project.outro.mediaId) ids.add(project.outro.mediaId);
  if (project.audio.musicId) ids.add(project.audio.musicId);
  for (const s of Object.values(project.audio.sfx)) if (s.sound && !s.sound.startsWith('builtin:')) ids.add(s.sound);
  const files: Record<string, Blob> = {};
  const missing: string[] = [];
  for (const id of ids) {
    const b = await resolveMedia(id);
    if (b) files[id] = b;
    else missing.push(id);
  }
  if (missing.length) {
    const names = await Promise.all(missing.map(async (m) => (await db.media.get(m))?.name ?? m));
    throw new ExportError('missing-file', `El proyecto necesita volver a asociar sus archivos: ${names.join(', ')}.`, ['Abre el proyecto y usa "Reasociar archivos" para seleccionarlos de nuevo.']);
  }
  return files;
}

async function customFonts(project: Project) {
  const fams = new Set([project.style.title.fontFamily, project.style.subtitle.fontFamily, project.style.numbers.fontFamily, project.style.names.fontFamily]);
  const fonts = await db.media.where('kind').equals('font').toArray();
  const out: ExportRequest['customFonts'] = [];
  for (const f of fonts) {
    if (!f.fontFamily || !fams.has(f.fontFamily)) continue;
    const b = await getMediaBlob(f.id, f.storage);
    if (b) out.push({ family: f.fontFamily, weight: f.fontWeight ?? 400, data: await b.arrayBuffer() });
  }
  return out;
}

export async function runExport(project: Project, opts: RunExportOptions = {}): Promise<EngineOutcome> {
  const caps = await getCapabilities();
  const pref = opts.engine ?? project.export.engine;
  const engine = chooseEngine(caps, pref);
  const signal = opts.signal ?? new AbortController().signal;
  const progress = (p: ExportProgress) => opts.onProgress?.({ ...p, engine });
  progress({ stage: 'preparing', progress: 0, frame: 0, totalFrames: 0, bytesWritten: 0, renderFps: 0, elapsedMs: 0, message: 'Verificando archivos' });
  const lock = await acquireWakeLock();
  try {
    if (engine === 'mediarecorder') {
      const { runMediaRecorderExport } = await import('./mediarecorder/recorder');
      await collectFiles(project);
      const r = await runMediaRecorderExport(project, resolveMedia, progress, signal);
      progress({ stage: 'validating', progress: 1, frame: 0, totalFrames: 0, bytesWritten: r.blob.size, renderFps: 0, elapsedMs: r.elapsedMs, message: 'Validando archivo' });
      const v = await inspectRecording(r.blob, project);
      return {
        engine,
        blob: r.blob,
        opfsName: null,
        size: r.blob.size,
        mimeType: r.mimeType,
        extension: r.extension,
        width: v.width ?? project.export.width,
        height: v.height ?? project.export.height,
        fps: project.export.fps,
        duration: v.duration ?? r.duration,
        videoCodec: v.videoCodec ?? r.mimeType,
        audioCodec: v.audioCodec,
        elapsedMs: r.elapsedMs,
        notes: [...r.notes, ...(v.videoCodec && v.videoCodec !== 'avc' ? [`El navegador grabó el video en ${v.videoCodec.toUpperCase()}${v.audioCodec ? ' + ' + v.audioCodec.toUpperCase() : ''}; algunas plataformas prefieren H.264 + AAC.`] : []), ...v.issues],
        validationOk: v.issues.length === 0,
        validationIssues: v.issues,
      };
    }

    const files = await collectFiles(project);
    const { emojiFilesForProject } = await import('@/core/emojiFont');
    const fontFiles = [...BUILTIN_FONT_FILES, ...emojiFilesForProject(project)];
    const req: ExportRequest = {
      project,
      files,
      fontFiles,
      customFonts: await customFonts(project),
      baseUrl: location.href,
      output: opts.outputName && hasOpfs() && (engine === 'webcodecs-worker' || (typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype)) ? { kind: 'opfs', name: opts.outputName } : { kind: 'buffer' },
    };
    const result = engine === 'webcodecs-worker' ? await runInWorker(req, progress, signal) : await runMain(req, progress, signal);
    return {
      engine,
      blob: result.blob,
      opfsName: result.opfsName,
      size: result.size,
      mimeType: result.mimeType,
      extension: 'mp4',
      width: result.width,
      height: result.height,
      fps: result.fps,
      duration: result.duration,
      videoCodec: result.videoCodec,
      audioCodec: result.audioCodec,
      elapsedMs: result.elapsedMs,
      notes: [...result.notes, ...result.validation.issues],
      validationOk: result.validation.ok,
      validationIssues: result.validation.issues,
    };
  } finally {
    await lock?.release().catch(() => {});
  }
}

async function runMain(req: ExportRequest, progress: (p: ExportProgress) => void, signal: AbortSignal): Promise<ExportResult> {
  const { runWebCodecsExport } = await import('./webcodecs/exportCore');
  return runWebCodecsExport(req, progress, signal);
}

function runInWorker(req: ExportRequest, progress: (p: ExportProgress) => void, signal: AbortSignal): Promise<ExportResult> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      signal.removeEventListener('abort', onAbort);
      w.terminate();
    };
    const onAbort = () => {
      w.postMessage({ type: 'cancel' });
      // Si el worker no responde, se termina igualmente para liberar recursos.
      setTimeout(() => {
        finish();
        reject(new ExportError('cancelled', 'Exportación cancelada.'));
      }, 3000);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') progress(m.progress);
      else if (m.type === 'result') {
        finish();
        resolve(m.result as ExportResult);
      } else if (m.type === 'error') {
        finish();
        reject(new ExportError(m.error.code, m.error.message, m.error.suggestions));
      }
    };
    w.onerror = (e) => {
      finish();
      reject(new ExportError('interrupted', `El proceso de exportación se detuvo inesperadamente: ${e.message || 'error del worker'}. Puede deberse a falta de memoria.`, ['Prueba con una resolución menor.', 'Cierra otras pestañas y reintenta.']));
    };
    w.postMessage({ type: 'start', req });
  });
}

/** Analiza de verdad el archivo grabado por MediaRecorder (códecs, tamaño, duración). */
async function inspectRecording(blob: Blob, project: Project): Promise<{ width: number | null; height: number | null; duration: number | null; videoCodec: string | null; audioCodec: string | null; issues: string[] }> {
  const issues: string[] = [];
  try {
    const { Input, BlobSource, ALL_FORMATS } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    let duration: number | null = await input.computeDuration().catch(() => null);
    if (duration != null && !Number.isFinite(duration)) duration = null;
    if (!video) issues.push('El archivo grabado no contiene pista de video.');
    const width = video ? video.displayWidth : null;
    const height = video ? video.displayHeight : null;
    if (video && (width !== project.export.width || height !== project.export.height)) issues.push(`Resolución grabada ${width}×${height} distinta de la solicitada.`);
    return { width, height, duration, videoCodec: video?.codec ?? null, audioCodec: audio?.codec ?? null, issues };
  } catch (e) {
    issues.push(`No se pudo analizar el archivo grabado: ${(e as Error).message}`);
    return { width: null, height: null, duration: null, videoCodec: null, audioCodec: null, issues };
  }
}
