/**
 * Proyectos portables y copias de seguridad.
 * - Ligero (.json): solo configuración; los medios se vuelven a vincular en el otro dispositivo.
 * - Completo (.zip): configuración + medios originales (sin recomprimir).
 * - Copia de seguridad (.zip): proyectos, plantillas, canales, ajustes y (opcionalmente) medios.
 */
import { db, type MediaAsset } from '@/storage/db';
import { getMediaBlob, storeMediaBlob } from '@/storage/files';
import { importFile } from './media';
import { parseProject } from './projects';
import { TemplateSchema, ChannelSchema, type Project } from '@/types/project';
import { uid } from '@/utils/id';
import { safeZipPath } from '@/batch/zipImport';
import { sanitizeFilename } from '@/utils/format';
import { downloadBlob } from './exports';

export const PORTABLE_FORMAT = 'ranking-studio-project';
export const BACKUP_FORMAT = 'ranking-studio-backup';

interface PortableMediaRef {
  id: string;
  name: string;
  kind: MediaAsset['kind'];
  size: number;
  file: string | null;
}

function mediaIdsOf(p: Project): string[] {
  const ids = new Set<string>();
  p.clips.forEach((c) => c.mediaId && ids.add(c.mediaId));
  if (p.audio.musicId) ids.add(p.audio.musicId);
  if (p.intro.mediaId) ids.add(p.intro.mediaId);
  if (p.outro.mediaId) ids.add(p.outro.mediaId);
  return [...ids];
}

export async function exportProjectLight(p: Project) {
  const media: PortableMediaRef[] = [];
  for (const id of mediaIdsOf(p)) {
    const m = await db.media.get(id);
    media.push({ id, name: m?.name ?? id, kind: m?.kind ?? 'video', size: m?.size ?? 0, file: null });
  }
  const json = JSON.stringify({ format: PORTABLE_FORMAT, version: 1, exportedAt: new Date().toISOString(), project: p, media }, null, 2);
  await downloadBlob(new Blob([json], { type: 'application/json' }), sanitizeFilename(`${p.name}.ranking`, 'json'));
}

export async function exportProjectFull(p: Project, onProgress?: (d: number, t: number) => void) {
  const { ZipWriter, BlobWriter, BlobReader, TextReader } = await import('@zip.js/zip.js');
  const writer = new BlobWriter('application/zip');
  const zip = new ZipWriter(writer, { level: 0, useWebWorkers: false });
  const ids = mediaIdsOf(p);
  const media: PortableMediaRef[] = [];
  let i = 0;
  for (const id of ids) {
    const m = await db.media.get(id);
    const blob = await getMediaBlob(id, m?.storage);
    let file: string | null = null;
    if (blob && m) {
      file = `media/${id}/${m.name.replace(/[\\/:*?"<>|]/g, '_')}`;
      await zip.add(file, new BlobReader(blob));
    }
    media.push({ id, name: m?.name ?? id, kind: m?.kind ?? 'video', size: m?.size ?? 0, file });
    onProgress?.(++i, ids.length);
  }
  await zip.add('project.json', new TextReader(JSON.stringify({ format: PORTABLE_FORMAT, version: 1, exportedAt: new Date().toISOString(), project: p, media }, null, 2)));
  await zip.close();
  await downloadBlob(await writer.getData(), sanitizeFilename(`${p.name}.ranking`, 'zip'));
}

/** Importa un proyecto (.json ligero o .zip completo). Devuelve el proyecto nuevo y los medios que faltan. */
export async function importProjectFile(file: File): Promise<{ project: Project; missing: string[] }> {
  let data: { format?: string; project?: unknown; media?: PortableMediaRef[] };
  const files = new Map<string, File>();
  if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
    const { ZipReader, BlobReader, BlobWriter, TextWriter } = await import('@zip.js/zip.js');
    const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
    try {
      const entries = await reader.getEntries();
      const pj = entries.find((e) => e.filename === 'project.json');
      if (!pj || !('getData' in pj) || typeof pj.getData !== 'function') throw new Error('El ZIP no contiene project.json.');
      data = JSON.parse(await pj.getData(new TextWriter()));
      for (const e of entries) {
        const path = safeZipPath(e.filename);
        if (!path || !path.startsWith('media/') || e.directory || !('getData' in e) || typeof e.getData !== 'function') continue;
        const blob = await e.getData(new BlobWriter());
        files.set(path, new File([blob], path.split('/').pop()!, { type: blob.type }));
      }
    } finally {
      await reader.close();
    }
  } else {
    data = JSON.parse(await file.text());
  }
  if (data.format !== PORTABLE_FORMAT && !data.project) throw new Error('El archivo no es un proyecto de Ranking Studio.');
  const project = parseProject(data.project ?? data);
  // Remapeo de medios: reutiliza los existentes con el mismo id o importa los incluidos en el ZIP.
  const remap = new Map<string, string>();
  const missing: string[] = [];
  for (const ref of data.media ?? []) {
    const existing = await db.media.get(ref.id);
    if (existing) continue;
    const f = ref.file ? files.get(ref.file) : undefined;
    if (f) {
      const r = await importFile(new File([f], ref.name, { type: f.type }), { dedupe: true });
      remap.set(ref.id, r.asset.id);
    } else missing.push(ref.name);
  }
  const map = (id: string | null) => (id && remap.has(id) ? remap.get(id)! : id);
  const now = Date.now();
  const copy: Project = {
    ...project,
    id: uid('prj'),
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    clips: project.clips.map((c) => ({ ...c, mediaId: map(c.mediaId) })),
    audio: { ...project.audio, musicId: map(project.audio.musicId) },
    intro: { ...project.intro, mediaId: map(project.intro.mediaId) },
    outro: { ...project.outro, mediaId: map(project.outro.mediaId) },
  };
  if (copy.channelId && !(await db.channels.get(copy.channelId))) copy.channelId = null;
  await db.projects.put(copy);
  return { project: copy, missing };
}

/** Copia de seguridad completa. */
export async function createBackup(includeMedia: boolean, onProgress?: (d: number, t: number) => void) {
  const { ZipWriter, BlobWriter, BlobReader, TextReader } = await import('@zip.js/zip.js');
  const writer = new BlobWriter('application/zip');
  const zip = new ZipWriter(writer, { level: includeMedia ? 0 : 6, useWebWorkers: false });
  const [projects, templates, channels, settings, media, snippets] = await Promise.all([
    db.projects.toArray(),
    db.templates.filter((t) => !t.builtin).toArray(),
    db.channels.toArray(),
    db.settings.toArray(),
    db.media.toArray(),
    db.snippets.toArray(),
  ]);
  const mediaRows: (MediaAsset & { file: string | null })[] = [];
  let i = 0;
  for (const m of media) {
    let file: string | null = null;
    if (includeMedia) {
      const b = await getMediaBlob(m.id, m.storage);
      if (b) {
        file = `media/${m.id}`;
        await zip.add(file, new BlobReader(b));
      }
    }
    mediaRows.push({ ...m, file });
    onProgress?.(++i, media.length);
  }
  await zip.add('backup.json', new TextReader(JSON.stringify({ format: BACKUP_FORMAT, version: 1, createdAt: new Date().toISOString(), projects, templates, channels, settings, media: mediaRows, snippets }, null, 2)));
  await zip.close();
  await downloadBlob(await writer.getData(), `ranking-studio-backup-${new Date().toISOString().slice(0, 10)}.zip`);
}

export interface RestoreSummary {
  projects: number;
  templates: number;
  channels: number;
  media: number;
  mediaMissing: number;
}

/** Restaura una copia de seguridad. No borra nada: añade o sobrescribe por id. */
export async function restoreBackup(file: File): Promise<RestoreSummary> {
  const { ZipReader, BlobReader, BlobWriter, TextWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  const summary: RestoreSummary = { projects: 0, templates: 0, channels: 0, media: 0, mediaMissing: 0 };
  try {
    const entries = await reader.getEntries();
    const main = entries.find((e) => e.filename === 'backup.json');
    if (!main || !('getData' in main) || typeof main.getData !== 'function') throw new Error('El ZIP no es una copia de seguridad de Ranking Studio.');
    const data = JSON.parse(await main.getData(new TextWriter()));
    if (data.format !== BACKUP_FORMAT) throw new Error('Formato de copia de seguridad desconocido.');
    const byName = new Map(entries.map((e) => [e.filename, e]));
    for (const m of (data.media ?? []) as (MediaAsset & { file: string | null })[]) {
      const e = m.file ? byName.get(m.file) : undefined;
      if (e && 'getData' in e && typeof e.getData === 'function') {
        const blob = await e.getData(new BlobWriter());
        // Se conserva el id original para que los proyectos restaurados sigan enlazados.
        const { file: _f, ...meta } = m;
        void _f;
        const storage = await storeMediaBlob(m.id, new Blob([blob], { type: m.mimeType }), true);
        await db.media.put({ ...meta, storage });
        summary.media++;
      } else if (!(await db.media.get(m.id))) summary.mediaMissing++;
    }
    for (const p of data.projects ?? []) {
      try {
        await db.projects.put(parseProject(p));
        summary.projects++;
      } catch {
        /* proyecto inválido: se omite */
      }
    }
    for (const t of data.templates ?? []) {
      const r = TemplateSchema.safeParse(t);
      if (r.success) {
        await db.templates.put(r.data);
        summary.templates++;
      }
    }
    for (const c of data.channels ?? []) {
      const r = ChannelSchema.safeParse(c);
      if (r.success) {
        await db.channels.put(r.data);
        summary.channels++;
      }
    }
    for (const s of data.settings ?? []) await db.settings.put(s);
    for (const s of data.snippets ?? []) await db.snippets.put(s);
  } finally {
    await reader.close();
  }
  return summary;
}
