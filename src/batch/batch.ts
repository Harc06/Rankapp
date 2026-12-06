/**
 * Lógica de producción masiva (sin UI, testeable): agrupación de archivos, manifiesto JSON v1,
 * CSV y tabla pegada desde una hoja de cálculo. Todo se resuelve localmente.
 */
import { z } from 'zod';
import Papa from 'papaparse';
import { leadingNumber, naturalCompare } from '@/utils/format';
import { detectKind } from '@/media/probe';

export const MANIFEST_VERSION = 1;

const ManifestClipSchema = z.object({
  position: z.number().int().min(1).max(20),
  file: z.string().min(1),
  name: z.string().default(''),
  trimStart: z.number().min(0).optional(),
  trimEnd: z.number().min(0).nullable().optional(),
  volume: z.number().min(0).max(2).optional(),
  muted: z.boolean().optional(),
});

const ManifestProjectSchema = z.object({
  name: z.string().optional(),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  template: z.string().optional(),
  channel: z.string().optional(),
  language: z.string().optional(),
  platform: z.enum(['youtube', 'tiktok', 'instagram', 'facebook', 'all']).optional(),
  order: z.enum(['descending', 'ascending']).optional(),
  revealMode: z.enum(['cumulative', 'individual', 'atEnd', 'all']).optional(),
  music: z.string().optional(),
  musicVolume: z.number().min(0).max(1).optional(),
  resolution: z.string().regex(/^\d{3,4}x\d{3,4}$/).optional(),
  fps: z.number().int().min(15).max(60).optional(),
  outputFilename: z.string().optional(),
  publish: z
    .object({ youtubeTitle: z.string().optional(), description: z.string().optional(), hashtags: z.string().optional() })
    .optional(),
  clips: z.array(ManifestClipSchema).min(2).max(20),
});

export const ManifestSchema = z.object({
  version: z.literal(MANIFEST_VERSION),
  projects: z.array(ManifestProjectSchema).min(1).max(500),
});

export type Manifest = z.infer<typeof ManifestSchema>;
export type ManifestProject = z.infer<typeof ManifestProjectSchema>;

/** Borrador editable en la tabla de producción masiva. */
export interface BatchDraft {
  key: string;
  name: string;
  title: string;
  subtitle: string;
  templateId: string | null;
  channelId: string | null;
  /** Clave de archivo (ruta relativa o nombre) por posición. */
  clips: { position: number; file: string | null; name: string }[];
  music: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  outputFilename: string;
  order: 'descending' | 'ascending' | null;
  revealMode: 'cumulative' | 'individual' | 'atEnd' | 'all' | null;
  publish: { youtubeTitle?: string; description?: string; hashtags?: string } | null;
  errors: string[];
}

export function fileKey(f: File): string {
  const rp = (f as File & { relativePath?: string; webkitRelativePath?: string }).relativePath || f.webkitRelativePath;
  return rp || f.name;
}

function folderOf(key: string): string {
  const parts = key.split('/');
  if (parts.length <= 1) return '';
  // Con selección de carpeta, el primer segmento es la carpeta raíz elegida.
  return parts.slice(0, -1).join('/');
}

function baseName(key: string) {
  return key.split('/').pop() ?? key;
}

function stem(name: string) {
  return name.replace(/\.[^.]+$/, '');
}

/** Nombre legible a partir del archivo: «03 - Gato saltando.mp4» → «Gato saltando». */
export function nameFromFile(name: string): string {
  return stem(name).replace(/^\s*\d+\s*[-_.)\]]*\s*/, '').replace(/[_]+/g, ' ').trim();
}

function blankDraft(key: string, name: string, title: string): BatchDraft {
  return { key, name, title, subtitle: '', templateId: null, channelId: null, clips: [], music: null, width: null, height: null, fps: null, outputFilename: '', order: null, revealMode: null, publish: null, errors: [] };
}

/**
 * Asigna una lista de archivos visuales a posiciones. Si TODOS empiezan por un número único dentro de
 * 1..N se usa ese número (según `meaning`); si no, el orden natural de nombres (el primero = posición N).
 */
export function assignPositions(files: string[], meaning: 'position' | 'playback'): { position: number; file: string }[] {
  const sorted = [...files].sort((a, b) => naturalCompare(baseName(a), baseName(b)));
  const n = sorted.length;
  const nums = sorted.map((f) => leadingNumber(baseName(f)));
  const unique = new Set(nums);
  const numbered = nums.every((x) => x !== null && x >= 1 && x <= n) && unique.size === n;
  if (numbered) {
    return sorted.map((f, i) => {
      const k = nums[i]!;
      return { file: f, position: meaning === 'position' ? k : n + 1 - k };
    });
  }
  // Sin numeración fiable: el orden natural es el orden de reproducción (5 → 1).
  return sorted.map((f, i) => ({ file: f, position: n - i }));
}

const visual = (k: string) => {
  const kind = detectKind({ name: baseName(k), type: '' });
  return kind === 'video' || kind === 'image';
};
const isAudio = (k: string) => detectKind({ name: baseName(k), type: '' }) === 'audio';

/** Un borrador por subcarpeta. Un audio en la carpeta se toma como música. */
export function draftsFromFolders(keys: string[], meaning: 'position' | 'playback'): BatchDraft[] {
  const groups = new Map<string, string[]>();
  for (const k of keys) {
    const f = folderOf(k);
    if (!groups.has(f)) groups.set(f, []);
    groups.get(f)!.push(k);
  }
  const drafts: BatchDraft[] = [];
  for (const [folder, list] of [...groups.entries()].sort((a, b) => naturalCompare(a[0], b[0]))) {
    const vis = list.filter(visual);
    if (vis.length < 2) continue;
    const label = folder.split('/').pop() || 'Ranking';
    const d = blankDraft(folder || '(raíz)', label, `TOP ${Math.min(20, vis.length)} ${label.toUpperCase()}`);
    d.clips = assignPositions(vis.slice(0, 20), meaning).map((a) => ({ ...a, name: nameFromFile(baseName(a.file)) }));
    if (vis.length > 20) d.errors.push(`La carpeta tiene ${vis.length} clips; se usan los primeros 20.`);
    d.music = list.find(isAudio) ?? null;
    drafts.push(d);
  }
  return validateDrafts(drafts);
}

/** Agrupa una lista plana de archivos en proyectos de `size` clips (orden natural). */
export function draftsFromChunks(keys: string[], size: number, meaning: 'position' | 'playback', baseTitle = 'TOP'): BatchDraft[] {
  const vis = keys.filter(visual).sort((a, b) => naturalCompare(baseName(a), baseName(b)));
  const n = Math.max(2, Math.min(20, size));
  const drafts: BatchDraft[] = [];
  for (let i = 0; i < vis.length; i += n) {
    const chunk = vis.slice(i, i + n);
    const idx = drafts.length + 1;
    const d = blankDraft(`grupo-${idx}`, `Ranking ${String(idx).padStart(3, '0')}`, `${baseTitle} ${chunk.length}`.trim());
    // Dentro de un grupo, los números de archivo pueden repetirse entre grupos: se usa el orden del grupo.
    d.clips = chunk.map((f, j) => ({ file: f, position: meaning === 'position' ? j + 1 : chunk.length - j, name: nameFromFile(baseName(f)) }));
    if (chunk.length < 2) d.errors.push('El último grupo tiene menos de 2 clips.');
    drafts.push(d);
  }
  return validateDrafts(drafts);
}

export function parseManifestJson(text: string): Manifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`JSON no válido: ${(e as Error).message}`);
  }
  const r = ManifestSchema.safeParse(raw);
  if (!r.success) throw new Error(`Manifiesto no válido: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ')}`);
  return r.data;
}

export const CSV_COLUMNS = ['project', 'title', 'subtitle', 'template', 'channel', 'position', 'file', 'name', 'music', 'resolution', 'fps', 'output'] as const;

export function csvTemplate(): string {
  const rows = [
    CSV_COLUMNS.join(','),
    'Gatos 001,TOP 5 FUNNIEST CAT MOMENTS,,viral-classic,,5,gatos/05.mp4,Gato asustado,gatos/musica.mp3,1080x1920,30,gatos-001',
    'Gatos 001,TOP 5 FUNNIEST CAT MOMENTS,,viral-classic,,4,gatos/04.mp4,Salto fallido,,,,',
    'Gatos 001,TOP 5 FUNNIEST CAT MOMENTS,,viral-classic,,3,gatos/03.mp4,El ladrón de comida,,,,',
    'Gatos 001,TOP 5 FUNNIEST CAT MOMENTS,,viral-classic,,2,gatos/02.mp4,Gato vs pepino,,,,',
    'Gatos 001,TOP 5 FUNNIEST CAT MOMENTS,,viral-classic,,1,gatos/01.mp4,This cat deserves an *Oscar*! 😂,,,,',
  ];
  return rows.join('\n') + '\n';
}

/** CSV (una fila por clip) → manifiesto. Acepta separador coma, punto y coma o tabulador. */
export function parseCsv(text: string): Manifest {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim().toLowerCase() });
  if (res.errors.length) {
    const e = res.errors[0];
    throw new Error(`CSV no válido (fila ${(e.row ?? 0) + 2}): ${e.message}`);
  }
  const fields = res.meta.fields ?? [];
  for (const req of ['title', 'position', 'file']) if (!fields.includes(req)) throw new Error(`Falta la columna obligatoria «${req}».`);
  const byProject = new Map<string, ManifestProject>();
  res.data.forEach((row, i) => {
    const key = (row.project || row.title || '').trim();
    if (!key) throw new Error(`Fila ${i + 2}: falta «project» o «title».`);
    let p = byProject.get(key);
    if (!p) {
      p = { name: row.project?.trim() || undefined, title: row.title?.trim() || key, clips: [] };
      byProject.set(key, p);
    }
    const set = <K extends keyof ManifestProject>(k: K, v: ManifestProject[K] | undefined) => {
      if (v !== undefined && v !== '' && p![k] === undefined) p![k] = v;
    };
    set('subtitle', row.subtitle?.trim());
    set('template', row.template?.trim());
    set('channel', row.channel?.trim());
    set('music', row.music?.trim());
    set('outputFilename', row.output?.trim());
    if (row.resolution?.trim()) set('resolution', row.resolution.trim().replace('×', 'x'));
    if (row.fps?.trim()) set('fps', Number(row.fps));
    const position = Number(row.position);
    if (!Number.isInteger(position)) throw new Error(`Fila ${i + 2}: «position» debe ser un número entero.`);
    p.clips.push({ position, file: (row.file ?? '').trim(), name: (row.name ?? '').trim() });
  });
  const manifest = { version: MANIFEST_VERSION, projects: [...byProject.values()] };
  const r = ManifestSchema.safeParse(manifest);
  if (!r.success) throw new Error(`CSV no válido: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
}

/** Encuentra un archivo por ruta exacta, por final de ruta o por nombre base (sin distinguir mayúsculas). */
export function resolveFileKey(ref: string, keys: string[]): string | null {
  const norm = ref.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const lower = keys.map((k) => k.toLowerCase());
  let i = lower.indexOf(norm);
  if (i >= 0) return keys[i];
  const suffix = lower.filter((k) => k.endsWith('/' + norm));
  if (suffix.length === 1) return keys[lower.indexOf(suffix[0])];
  if (suffix.length > 1) return null; // ambiguo: varias carpetas contienen ese archivo
  const base = norm.split('/').pop()!;
  const matches = lower.filter((k) => k.split('/').pop() === base);
  if (matches.length === 1) return keys[lower.indexOf(matches[0])];
  return null;
}

export function draftsFromManifest(m: Manifest, keys: string[], lookup: { templates: { id: string; name: string }[]; channels: { id: string; name: string }[] }): BatchDraft[] {
  const findId = (list: { id: string; name: string }[], ref?: string) => {
    if (!ref) return null;
    const r = ref.toLowerCase();
    return list.find((x) => x.id.toLowerCase() === r || x.name.toLowerCase() === r)?.id ?? null;
  };
  const drafts = m.projects.map((p, i) => {
    const d = blankDraft(`manifest-${i + 1}`, p.name ?? p.title, p.title);
    d.subtitle = p.subtitle ?? '';
    d.templateId = findId(lookup.templates, p.template);
    if (p.template && !d.templateId) d.errors.push(`Plantilla «${p.template}» no encontrada (se usará la predeterminada).`);
    d.channelId = findId(lookup.channels, p.channel);
    if (p.channel && !d.channelId) d.errors.push(`Canal «${p.channel}» no encontrado.`);
    d.clips = p.clips.map((c) => {
      const file = resolveFileKey(c.file, keys);
      if (!file) d.errors.push(`Archivo no encontrado: ${c.file}`);
      return { position: c.position, file, name: c.name };
    });
    if (p.music) {
      d.music = resolveFileKey(p.music, keys);
      if (!d.music) d.errors.push(`Música no encontrada: ${p.music}`);
    }
    if (p.resolution) {
      const [w, h] = p.resolution.split('x').map(Number);
      d.width = w;
      d.height = h;
    }
    d.fps = p.fps ?? null;
    d.outputFilename = p.outputFilename ?? '';
    d.order = p.order ?? null;
    d.revealMode = p.revealMode ?? null;
    d.publish = p.publish ?? null;
    return d;
  });
  return validateDrafts(drafts);
}

/** Recalcula errores estructurales (posiciones duplicadas/faltantes, títulos vacíos). Conserva los de origen. */
export function validateDrafts(drafts: BatchDraft[]): BatchDraft[] {
  return drafts.map((d) => {
    const errors = d.errors.filter((e) => !e.startsWith('[estructura]'));
    const n = d.clips.length;
    const pos = d.clips.map((c) => c.position).sort((a, b) => a - b);
    if (n < 2) errors.push('[estructura] Se necesitan al menos 2 clips.');
    if (n > 20) errors.push('[estructura] Máximo 20 posiciones.');
    if (new Set(pos).size !== n) errors.push('[estructura] Hay posiciones repetidas.');
    else if (pos.some((p, i) => p !== i + 1)) errors.push(`[estructura] Las posiciones deben ser 1..${n}.`);
    if (!d.title.trim()) errors.push('[estructura] Falta el título.');
    if (d.clips.some((c) => !c.file)) errors.push('[estructura] Hay posiciones sin archivo.');
    return { ...d, errors };
  });
}

/** Texto pegado desde Excel/Sheets (TSV) con columnas: título | nombre 1 | nombre 2 | … (1 = primer puesto). */
export function applyPastedNames(drafts: BatchDraft[], tsv: string): { drafts: BatchDraft[]; applied: number } {
  const rows = tsv.replace(/\r/g, '').split('\n').filter((r) => r.trim()).map((r) => r.split('\t'));
  let applied = 0;
  const out = drafts.map((d, i) => {
    const row = rows[i];
    if (!row) return d;
    applied++;
    const [title, ...names] = row;
    return {
      ...d,
      title: title?.trim() || d.title,
      clips: d.clips.map((c) => (names[c.position - 1] !== undefined && names[c.position - 1].trim() ? { ...c, name: names[c.position - 1].trim() } : c)),
    };
  });
  return { drafts: validateDrafts(out), applied };
}
