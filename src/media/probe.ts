/**
 * Análisis de archivos multimedia: metadatos reales (Mediabunny) y comprobación de la capacidad de
 * decodificación del navegador. Nunca se anuncia compatibilidad solo por la extensión.
 */
import { IMAGE_CLIP_DURATION } from '@/timeline/timeline';
import type { MediaMeta } from '@/types/project';
import type { MediaKind } from '@/storage/db';

export const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|mpe?g|ts|mts|m2ts|3gp|ogv|wmv|flv)$/i;
export const AUDIO_EXT = /\.(mp3|wav|aac|m4a|ogg|oga|opus|flac|weba)$/i;
export const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
export const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

export function detectKind(file: { name: string; type: string }): MediaKind | null {
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video';
  if (file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)) return 'audio';
  if (file.type.startsWith('image/') || IMAGE_EXT.test(file.name)) return 'image';
  if (FONT_EXT.test(file.name) || file.type.startsWith('font/')) return 'font';
  return null;
}

export interface ProbeResult {
  meta: MediaMeta;
  thumbnail: string | null;
  warnings: string[];
  /** Se puede usar con el motor WebCodecs sin conversión. */
  usable: boolean;
}

async function canvasToDataUrl(c: HTMLCanvasElement | OffscreenCanvas, quality = 0.72): Promise<string> {
  if ('convertToBlob' in c) {
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
    return blobToDataUrl(blob);
  }
  return (c as HTMLCanvasElement).toDataURL('image/jpeg', quality);
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

function emptyMeta(file: Blob): MediaMeta {
  return {
    duration: 0,
    width: 0,
    height: 0,
    rotation: 0,
    fps: null,
    videoCodec: null,
    audioCodec: null,
    hasVideo: false,
    hasAudio: false,
    audioChannels: null,
    sampleRate: null,
    size: file.size,
    mimeType: file.type,
    hdr: false,
    canDecodeVideo: false,
    canDecodeAudio: false,
  };
}

export async function probeMedia(file: Blob, kind: MediaKind, thumbWidth = 240): Promise<ProbeResult> {
  if (kind === 'image') return probeImage(file, thumbWidth);
  const meta = emptyMeta(file);
  const warnings: string[] = [];
  let thumbnail: string | null = null;
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    if (!(await input.canRead())) throw new Error('formato no reconocido');
    meta.mimeType = await input.getMimeType().catch(() => file.type);
    meta.duration = await input.computeDuration();
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    if (v) {
      meta.hasVideo = true;
      meta.videoCodec = (await v.getCodecParameterString().catch(() => null)) ?? v.codec;
      meta.rotation = v.rotation;
      meta.width = v.displayWidth;
      meta.height = v.displayHeight;
      meta.hdr = await v.hasHighDynamicRange().catch(() => false);
      meta.canDecodeVideo = await v.canDecode().catch(() => false);
      try {
        const fr = await v.computeFrameRateMetrics({ targetPacketCount: 120 });
        meta.fps = Math.round((fr.bestGuessFrameRate || fr.averageFrameRate) * 100) / 100 || null;
      } catch {
        meta.fps = null;
      }
      if (!meta.canDecodeVideo) warnings.push(`El navegador no puede decodificar el video (${meta.videoCodec ?? 'códec desconocido'}). Puedes convertirlo localmente con FFmpeg WASM.`);
      if (meta.hdr) warnings.push('Video HDR: los colores pueden verse distintos al convertirse a SDR.');
      if (meta.canDecodeVideo && kind === 'video') {
        try {
          const ar = meta.width / Math.max(1, meta.height);
          const sink = new CanvasSink(v, { width: thumbWidth, height: Math.round(thumbWidth / ar), fit: 'fill', poolSize: 1 });
          const first = await input.getFirstTimestamp([v]).catch(() => 0);
          const at = first + Math.min(1, meta.duration * 0.25);
          const wc = (await sink.getCanvas(at)) ?? (await sink.getCanvas(first));
          if (wc) thumbnail = await canvasToDataUrl(wc.canvas);
        } catch (e) {
          warnings.push(`No se pudo generar la miniatura: ${(e as Error).message}`);
        }
      }
    }
    if (a) {
      meta.hasAudio = true;
      meta.audioCodec = (await a.getCodecParameterString().catch(() => null)) ?? a.codec;
      meta.audioChannels = a.numberOfChannels;
      meta.sampleRate = a.sampleRate;
      meta.canDecodeAudio = await a.canDecode().catch(() => false);
      if (!meta.canDecodeAudio) warnings.push(`El audio (${meta.audioCodec}) no se puede decodificar en este navegador; el clip se usará sin sonido o puede convertirse.`);
    }
  } catch (e) {
    warnings.push(`Mediabunny no pudo leer el contenedor: ${(e as Error).message}.`);
    // Intento alternativo con el reproductor nativo (solo metadatos).
    const native = await probeWithElement(file, kind).catch(() => null);
    if (native) Object.assign(meta, native);
  } finally {
    input.dispose();
  }
  const usable = kind === 'audio' ? meta.canDecodeAudio : meta.hasVideo && meta.canDecodeVideo && meta.duration > 0;
  return { meta, thumbnail, warnings, usable };
}

async function probeImage(file: Blob, thumbWidth: number): Promise<ProbeResult> {
  const meta = emptyMeta(file);
  const bmp = await createImageBitmap(file);
  meta.width = bmp.width;
  meta.height = bmp.height;
  meta.hasVideo = true;
  meta.canDecodeVideo = true;
  meta.duration = IMAGE_CLIP_DURATION;
  const h = Math.round((thumbWidth * bmp.height) / bmp.width);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(thumbWidth, h) : Object.assign(document.createElement('canvas'), { width: thumbWidth, height: h });
  const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0, thumbWidth, h);
  bmp.close();
  return { meta, thumbnail: await canvasToDataUrl(c), warnings: [], usable: true };
}

function probeWithElement(file: Blob, kind: MediaKind): Promise<Partial<MediaMeta>> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind === 'audio' ? 'audio' : 'video') as HTMLVideoElement;
    const url = URL.createObjectURL(file);
    const done = (r: Partial<MediaMeta> | null, err?: Error) => {
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
      el.load();
      if (r) resolve(r);
      else reject(err);
    };
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () =>
      done({ duration: Number.isFinite(el.duration) ? el.duration : 0, width: el.videoWidth ?? 0, height: el.videoHeight ?? 0, hasVideo: (el.videoWidth ?? 0) > 0 });
    el.onerror = () => done(null, new Error('El reproductor nativo tampoco reconoce el archivo.'));
    el.src = url;
  });
}

export function orientationOf(meta: MediaMeta | null): 'vertical' | 'horizontal' | 'cuadrado' | '—' {
  if (!meta || !meta.width || !meta.height) return '—';
  const r = meta.width / meta.height;
  if (Math.abs(r - 1) < 0.05) return 'cuadrado';
  return r < 1 ? 'vertical' : 'horizontal';
}
