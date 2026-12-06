import { db } from '@/storage/db';
import { makeClip, makeProject } from '@/core/defaults';
import { ProjectSchema, type Channel, type Clip, type Project } from '@/types/project';
import { uid } from '@/utils/id';
import { getTemplate } from './templates';
import { useSettings } from './settings';

export interface NewProjectOptions {
  name?: string;
  title?: string;
  subtitle?: string;
  count?: number;
  templateId?: string;
  channelId?: string | null;
  language?: string;
  platform?: Project['platform'];
  width?: number;
  height?: number;
  fps?: number;
  clips?: Clip[];
}

export async function createProject(o: NewProjectOptions = {}): Promise<Project> {
  const settings = useSettings.getState().settings;
  let channel: Channel | undefined;
  if (o.channelId) channel = await db.channels.get(o.channelId);
  const tpl = await getTemplate(o.templateId ?? channel?.templateId ?? settings.defaultTemplateId);
  const count = o.clips?.length ?? o.count ?? 5;
  const p = makeProject(tpl, {
    name: o.name ?? `Ranking ${new Date().toLocaleDateString('es')}`,
    title: o.title ?? `TOP ${count}`,
    subtitle: o.subtitle ?? '',
    channelId: o.channelId ?? null,
    language: o.language ?? channel?.language ?? 'es',
    platform: o.platform ?? channel?.platform ?? 'all',
    ...(o.clips ? { clips: o.clips } : {}),
  }, count);
  p.export.width = o.width ?? channel?.width ?? (tpl.builtin ? settings.defaultExport.width : p.export.width);
  p.export.height = o.height ?? channel?.height ?? (tpl.builtin ? settings.defaultExport.height : p.export.height);
  p.export.fps = o.fps ?? channel?.fps ?? (tpl.builtin ? settings.defaultExport.fps : p.export.fps);
  if (tpl.builtin) {
    p.export.quality = settings.defaultExport.quality;
    p.export.videoCodec = settings.defaultExport.videoCodec;
    p.export.engine = settings.defaultExport.engine;
    p.export.hardware = settings.defaultExport.hardware;
  }
  if (channel) {
    if (channel.musicId) p.audio.musicId = channel.musicId;
    if (channel.fontFamily) p.style.title.fontFamily = channel.fontFamily;
    if (channel.cta) p.outro.text = channel.cta;
    p.publish.hashtags = channel.hashtags;
    p.publish.description = channel.descriptionTemplate.replaceAll('{title}', p.title);
  }
  await db.projects.put(p);
  await db.stats.add({ type: 'project-created', at: Date.now(), projectId: p.id, channelId: p.channelId, templateId: p.templateId, engine: null, width: null, height: null, fps: null, duration: null, size: null, elapsedMs: null });
  return p;
}

export async function saveProject(p: Project) {
  await db.projects.put({ ...p, updatedAt: Date.now() });
}

export async function duplicateProject(p: Project): Promise<Project> {
  const now = Date.now();
  const copy: Project = { ...structuredClone(p), id: uid('prj'), name: `${p.name} (copia)`, status: 'draft', createdAt: now, updatedAt: now, clips: p.clips.map((c) => ({ ...structuredClone(c), id: uid('clip') })) };
  await db.projects.put(copy);
  return copy;
}

export async function deleteProject(id: string) {
  await db.projects.delete(id);
  await db.queue.where('projectId').equals(id).filter((j) => j.status === 'pending').delete();
}

/** Ajusta la cantidad de posiciones (2..20) conservando los clips existentes. */
export function resizePositions(p: Project, count: number): Project {
  const n = Math.max(2, Math.min(20, Math.round(count)));
  const clips = [...p.clips].sort((a, b) => a.position - b.position).slice(0, n);
  for (let i = clips.length; i < n; i++) clips.push(makeClip(i + 1));
  const title = /^TOP \d+$/i.test(p.title.trim()) ? `TOP ${n}` : p.title.replace(/\bTOP\s*\d+\b/i, `TOP ${n}`);
  return { ...p, title, clips: clips.map((c, i) => ({ ...c, position: i + 1 })) };
}

/** Migra/valida un proyecto importado. */
export function parseProject(data: unknown): Project {
  const r = ProjectSchema.safeParse(data);
  if (!r.success) throw new Error(`Proyecto no válido: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
}

/** Medios que faltan (sin archivo accesible en este dispositivo). */
export async function missingMedia(p: Project): Promise<Clip[]> {
  const { getMediaBlob } = await import('@/storage/files');
  const out: Clip[] = [];
  for (const c of p.clips) {
    if (!c.mediaId) {
      out.push(c);
      continue;
    }
    const row = await db.media.get(c.mediaId);
    const b = row ? await getMediaBlob(c.mediaId, row.storage) : null;
    if (!b) out.push(c);
  }
  return out;
}
