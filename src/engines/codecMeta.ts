/**
 * Parte ligera de la selección de códecs (sin Mediabunny): etiquetas, bitrate y errores.
 * Se puede importar desde la interfaz sin arrastrar el motor multimedia al paquete inicial.
 */
import type { VideoCodec } from 'mediabunny';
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
