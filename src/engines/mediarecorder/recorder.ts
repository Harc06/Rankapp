/**
 * Motor E (compatibilidad básica): reproduce la composición en TIEMPO REAL y la graba con
 * MediaRecorder + canvas.captureStream(). Solo se usa cuando el navegador no ofrece WebCodecs.
 * El formato depende del navegador: si no admite grabar MP4 se entrega WebM (nunca se renombra).
 */
import type { Project } from '@/types/project';
import { PreviewPlayer, type MediaResolver } from '@/rendering/player';
import { bitrateFor, ExportError } from '@/engines/codecMeta';
import type { ExportProgress } from '@/engines/webcodecs/exportCore';

export interface RecorderResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  duration: number;
  elapsedMs: number;
  notes: string[];
}

export function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const prefs = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4;codecs=avc1,opus',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return prefs.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export async function runMediaRecorderExport(project: Project, resolve: MediaResolver, onProgress: (p: ExportProgress) => void, signal: AbortSignal): Promise<RecorderResult> {
  const mime = pickRecorderMime();
  if (!mime) throw new ExportError('no-engine', 'Este navegador no dispone de MediaRecorder para grabar video.');
  if (!('captureStream' in HTMLCanvasElement.prototype)) throw new ExportError('no-engine', 'Este navegador no permite capturar el lienzo (captureStream).');
  const t0 = performance.now();
  const { width: W, height: H, fps } = project.export;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const player = new PreviewPlayer(canvas, project, resolve, { audioDestination: 'stream' });
  const notes = ['Grabado en tiempo real con MediaRecorder (el navegador no ofrece WebCodecs completo). La duración del proceso es igual a la del video.'];
  try {
    await document.fonts.ready;
    const { emojiFilesForProject } = await import('@/core/emojiFont');
    const { loadFontFiles } = await import('@/core/fonts');
    await loadFontFiles(emojiFilesForProject(project));
    await player.ready();
    await player.seek(0);
    const stream = canvas.captureStream(fps);
    player.play();
    player.pause();
    const audio = player.audioStream;
    audio?.getAudioTracks().forEach((t) => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrateFor(project.export), audioBitsPerSecond: project.export.audioBitrate });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    const total = player.duration;
    player.onTime = (t) =>
      onProgress({ stage: 'composing', progress: Math.min(0.99, t / total), frame: Math.round(t * fps), totalFrames: Math.round(total * fps), bytesWritten: chunks.reduce((a, b) => a + b.size, 0), renderFps: fps, elapsedMs: performance.now() - t0, message: 'Grabación en tiempo real' });
    const ended = new Promise<void>((r) => (player.onEnded = () => r()));
    const aborted = new Promise<void>((r) => signal.addEventListener('abort', () => r(), { once: true }));
    rec.start(1000);
    player.play();
    await Promise.race([ended, aborted]);
    player.pause();
    rec.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    if (signal.aborted) throw new ExportError('cancelled', 'Exportación cancelada.');
    const type = mime.split(';')[0];
    const extension = type === 'video/mp4' ? 'mp4' : 'webm';
    if (extension === 'webm') notes.push('Tu navegador no permite grabar MP4: el archivo es WebM real (no se renombra). Puedes convertirlo a MP4 con FFmpeg WASM desde Exportaciones.');
    onProgress({ stage: 'done', progress: 1, frame: Math.round(total * fps), totalFrames: Math.round(total * fps), bytesWritten: 0, renderFps: fps, elapsedMs: performance.now() - t0 });
    return { blob: new Blob(chunks, { type }), mimeType: type, extension, duration: total, elapsedMs: performance.now() - t0, notes };
  } finally {
    player.dispose();
  }
}
