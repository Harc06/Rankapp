/** Convierte borradores de producción masiva en proyectos reales (importa medios y guarda en IndexedDB). */
import { db } from '@/storage/db';
import { importFile } from '@/services/media';
import { createProject } from '@/services/projects';
import { makeClip } from '@/core/defaults';
import type { Project } from '@/types/project';
import type { BatchDraft } from './batch';

export interface GlobalOverrides {
  templateId?: string | null;
  channelId?: string | null;
  fps?: number | null;
  width?: number | null;
  height?: number | null;
  musicKey?: string | null;
}

export interface MaterializeResult {
  projects: Project[];
  errors: string[];
}

export async function materializeDrafts(
  drafts: BatchDraft[],
  files: Map<string, File>,
  global: GlobalOverrides = {},
  onProgress?: (done: number, total: number, label: string) => void,
): Promise<MaterializeResult> {
  const imported = new Map<string, string>(); // fileKey → mediaId
  const errors: string[] = [];
  const projects: Project[] = [];
  const getMedia = async (key: string | null): Promise<string | null> => {
    if (!key) return null;
    if (imported.has(key)) return imported.get(key)!;
    const f = files.get(key);
    if (!f) return null;
    const r = await importFile(f, { dedupe: true });
    if (!r.usable) errors.push(`${f.name}: ${r.warnings.join(' ') || 'no se puede usar en este navegador.'}`);
    imported.set(key, r.asset.id);
    return r.asset.id;
  };
  let i = 0;
  for (const d of drafts) {
    onProgress?.(i, drafts.length, d.name);
    try {
      const p = await createProject({
        name: d.name,
        title: d.title,
        subtitle: d.subtitle,
        count: d.clips.length,
        templateId: global.templateId ?? d.templateId ?? undefined,
        channelId: global.channelId ?? d.channelId,
        width: global.width ?? d.width ?? undefined,
        height: global.height ?? d.height ?? undefined,
        fps: global.fps ?? d.fps ?? undefined,
      });
      const clips = [];
      for (const c of [...d.clips].sort((a, b) => a.position - b.position)) {
        const mediaId = await getMedia(c.file);
        const asset = mediaId ? await db.media.get(mediaId) : undefined;
        clips.push({ ...makeClip(c.position), name: c.name, mediaId, originalName: asset?.name ?? '', meta: asset?.meta ?? null });
      }
      p.clips = clips;
      const musicId = await getMedia(global.musicKey ?? d.music);
      if (musicId) p.audio.musicId = musicId;
      if (d.order) p.timing.order = d.order;
      if (d.revealMode) p.timing.revealMode = d.revealMode;
      if (d.outputFilename) p.outputFilename = d.outputFilename;
      if (d.publish) p.publish = { ...p.publish, ...Object.fromEntries(Object.entries(d.publish).filter(([, v]) => v !== undefined)) };
      p.status = clips.every((c) => c.mediaId) ? 'ready' : 'draft';
      p.thumbnail = (clips[0]?.mediaId && (await db.media.get(clips[0].mediaId))?.thumbnail) || null;
      p.updatedAt = Date.now();
      await db.projects.put(p);
      projects.push(p);
    } catch (e) {
      errors.push(`${d.name}: ${(e as Error).message}`);
    }
    i++;
  }
  onProgress?.(drafts.length, drafts.length, '');
  return { projects, errors };
}
