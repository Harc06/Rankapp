/** Variantes de exportación: el mismo proyecto en otros formatos, sin modificar el proyecto guardado. */
import type { Project } from '@/types/project';

export interface ExportVariant {
  /** Sufijo para el nombre de archivo y etiqueta visible (p. ej. «1x1»). */
  label: string;
  width: number;
  height: number;
  fps: number;
}

export const VARIANT_PRESETS: (ExportVariant & { name: string })[] = [
  { name: 'Vertical 9:16 · 1080×1920', label: '9x16', width: 1080, height: 1920, fps: 30 },
  { name: 'Vertical 9:16 · 720×1280 (ligero)', label: '720p', width: 720, height: 1280, fps: 30 },
  { name: 'Vertical 9:16 · 1440×2560', label: '1440p', width: 1440, height: 2560, fps: 30 },
  { name: 'Vertical 9:16 · 4K 2160×3840', label: '4k', width: 2160, height: 3840, fps: 30 },
  { name: 'Vertical 9:16 · 1080×1920 a 60 fps', label: '60fps', width: 1080, height: 1920, fps: 60 },
  { name: 'Cuadrado 1:1 · 1080×1080', label: '1x1', width: 1080, height: 1080, fps: 30 },
  { name: 'Retrato 4:5 · 1080×1350', label: '4x5', width: 1080, height: 1350, fps: 30 },
  { name: 'Horizontal 16:9 · 1920×1080', label: '16x9', width: 1920, height: 1080, fps: 30 },
];

/** Devuelve una copia del proyecto con el formato de la variante y el sufijo en el nombre de salida. */
export function applyVariant(p: Project, v: ExportVariant): Project {
  const base = p.outputFilename.trim() || p.name || p.title;
  return { ...p, export: { ...p.export, width: v.width, height: v.height, fps: v.fps }, outputFilename: `${base}-${v.label}` };
}
