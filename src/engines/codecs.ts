/**
 * Selección de códecs y bitrate. Se basa en comprobaciones reales (VideoEncoder.isConfigSupported
 * a través de Mediabunny), nunca en el agente de usuario.
 */
import { canEncodeAudio, canEncodeVideo, type AudioCodec, type VideoCodec } from 'mediabunny';
import type { ExportSettings, QualityPreset } from '@/types/project';

const BASE_MBPS: Record<Exclude<QualityPreset, 'custom'>, number> = {
  fast: 6,
  standard: 9,
  high: 12,
  max: 16,
};

/** Rangos orientativos (configurables) por resolución, en Mbps. */
export const BITRATE_RANGES: { maxPixels: number; min: number; max: number; label: string }[] = [
  { maxPixels: 1280 * 720, min: 4, max: 8, label: '720p' },
  { maxPixels: 1920 * 1080, min: 8, max: 16, label: '1080p' },
  { maxPixels: 2560 * 1440, min: 16, max: 25, label: '1440p' },
  { maxPixels: Infinity, min: 35, max: 60, label: '4K' },
];

export function bitrateFor(settings: ExportSettings, codec: VideoCodec = 'avc'): number {
  if (settings.quality === 'custom' && settings.bitrate) return settings.bitrate;
  const preset = settings.quality === 'custom' ? 'high' : settings.quality;
  const pixels = settings.width * settings.height;
  const scale = pixels / (1080 * 1920);
  const fpsScale = Math.pow(settings.fps / 30, 0.75);
  let mbps = BASE_MBPS[preset] * Math.pow(scale, 0.9) * fpsScale;
  const range = BITRATE_RANGES.find((r) => pixels <= r.maxPixels)!;
  const t = preset === 'fast' ? 0 : preset === 'standard' ? 0.3 : preset === 'high' ? 0.6 : 1;
  const ranged = range.min + (range.max - range.min) * t;
  mbps = Math.max(Math.min(mbps, range.max * fpsScale), ranged * Math.min(1, fpsScale));
  // Los códecs modernos necesitan menos bitrate para una calidad equivalente.
  const efficiency = codec === 'hevc' ? 0.7 : codec === 'av1' ? 0.6 : codec === 'vp9' ? 0.75 : 1;
  return Math.round(mbps * efficiency * 1_000_000);
}

export const CODEC_LABEL: Record<string, string> = {
  avc: 'H.264 (AVC)',
  hevc: 'H.265 (HEVC)',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  opus: 'Opus',
};

export interface CodecChoice {
  video: VideoCodec;
  audio: AudioCodec | null;
  /** true si el AAC se codifica con el codificador WASM de respaldo (@mediabunny/aac-encoder). */
  aacPolyfill: boolean;
  bitrate: number;
  notes: string[];
}

let aacRegistered = false;
/** Registra el codificador AAC (FFmpeg compilado a WASM) cuando el navegador no codifica AAC de forma nativa. */
export async function ensureAacEncoder(): Promise<boolean> {
  if (aacRegistered) return true;
  const g = globalThis as Record<symbol, unknown>;
  const key = Symbol.for('@mediabunny/aac-encoder:workerUrl');
  if (!g[key]) {
    try {
      g[key] = new URL('/engines/aac/mediabunny-aac-encoder.worker.js', (globalThis as { location?: Location }).location?.href ?? 'http://localhost/').href;
    } catch {
      /* usa el worker blob: por defecto */
    }
  }
  const mod = await import('@mediabunny/aac-encoder');
  mod.registerAacEncoder();
  aacRegistered = true;
  return true;
}

export async function chooseCodecs(settings: ExportSettings, withAudio: boolean): Promise<CodecChoice> {
  const notes: string[] = [];
  const order: VideoCodec[] = settings.videoCodec === 'auto' ? ['avc', 'hevc', 'vp9', 'av1'] : [settings.videoCodec, 'avc', 'hevc', 'vp9', 'av1'];
  let video: VideoCodec | null = null;
  let bitrate = 0;
  for (const c of [...new Set(order)]) {
    const br = bitrateFor(settings, c);
    const ok = await canEncodeVideo(c, {
      width: settings.width,
      height: settings.height,
      bitrate: br,
      frameRate: settings.fps,
      ...(settings.hardware !== 'no-preference' ? { hardwareAcceleration: settings.hardware } : {}),
    }).catch(() => false);
    if (ok) {
      video = c;
      bitrate = br;
      break;
    }
  }
  if (!video) {
    throw new ExportError(
      'unsupported-resolution',
      `Este navegador no puede codificar video a ${settings.width}×${settings.height} @ ${settings.fps} FPS con ninguno de los códecs disponibles.`,
      ['Prueba con una resolución menor (1080×1920 o 720×1280).', 'Reduce los FPS a 30.', 'Cambia la preferencia de hardware a "Automático".'],
    );
  }
  if (settings.videoCodec !== 'auto' && video !== settings.videoCodec) notes.push(`El códec ${CODEC_LABEL[settings.videoCodec]} no está disponible; se usa ${CODEC_LABEL[video]}.`);
  if (video !== 'avc') notes.push(`Se usará ${CODEC_LABEL[video]} en MP4. Algunas plataformas o reproductores antiguos prefieren H.264.`);

  let audio: AudioCodec | null = null;
  let aacPolyfill = false;
  if (withAudio) {
    const opts = { numberOfChannels: 2, sampleRate: 48000, bitrate: settings.audioBitrate };
    if (await canEncodeAudio('aac', opts).catch(() => false)) audio = 'aac';
    else {
      try {
        await ensureAacEncoder();
        if (await canEncodeAudio('aac', opts).catch(() => false)) {
          audio = 'aac';
          aacPolyfill = true;
          notes.push('AAC codificado localmente con el codificador WASM (el navegador no ofrece AAC nativo).');
        }
      } catch (e) {
        notes.push(`No se pudo cargar el codificador AAC WASM: ${(e as Error).message}`);
      }
      if (!audio && (await canEncodeAudio('opus', opts).catch(() => false))) {
        audio = 'opus';
        notes.push('No fue posible generar audio AAC; se usa Opus dentro del MP4 (compatible con navegadores modernos, YouTube y la mayoría de reproductores).');
      }
      if (!audio) notes.push('No fue posible codificar audio en este navegador: el MP4 se generará sin pista de audio.');
    }
  }
  return { video, audio, aacPolyfill, bitrate, notes };
}

export type ExportErrorCode =
  | 'unsupported-codec'
  | 'unsupported-resolution'
  | 'missing-file'
  | 'decode-failed'
  | 'encode-failed'
  | 'storage'
  | 'cancelled'
  | 'interrupted'
  | 'invalid-project'
  | 'no-engine';

export class ExportError extends Error {
  constructor(
    readonly code: ExportErrorCode,
    message: string,
    readonly suggestions: string[] = [],
  ) {
    super(message);
    this.name = 'ExportError';
  }
}
