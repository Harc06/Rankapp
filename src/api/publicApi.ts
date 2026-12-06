/**
 * API JavaScript pública, disponible en `window.RankingStudio` dentro de la app.
 * Pensada para automatización local (consola del navegador, extensiones propias, Playwright).
 * Todo se ejecuta en este navegador; no hay servidor.
 */
import { db, type ExportRecord } from '@/storage/db';
import { createProject, type NewProjectOptions } from '@/services/projects';
import { importFiles } from '@/services/media';
import { assignMediaToProject } from '@/editor/clipAssign';
import { useSettings } from '@/services/settings';
import { useQueue } from '@/queue/queue';
import { exportBlob } from '@/services/exports';
import type { Manifest } from '@/batch/batch';
import { getCapabilities } from '@/compatibility/capabilities';
import { runExport } from '@/engines';
import { getCompositionStateAtTime, buildTimeline } from '@/timeline/timeline';
import type { Project } from '@/types/project';

export const API_VERSION = '1.0.0';

export interface RankingStudioApi {
  version: string;
  capabilities: typeof getCapabilities;
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  createProject(opts?: NewProjectOptions): Promise<Project>;
  updateProject(id: string, patch: Partial<Project>): Promise<Project>;
  /** Importa archivos a la biblioteca y los asigna a las posiciones del proyecto. */
  attachFiles(projectId: string, files: File[]): Promise<{ project: Project; warnings: string[] }>;
  /** Crea proyectos desde un manifiesto JSON v1 (objeto o texto) o CSV, buscando los archivos indicados. */
  applyManifest(manifest: Manifest | string, files: File[], opts?: { format?: 'json' | 'csv'; enqueue?: boolean }): Promise<{ projectIds: string[]; errors: string[] }>;
  listTemplates(): Promise<{ id: string; name: string }[]>;
  /** Añade proyectos a la cola persistente. */
  enqueue(projectIds: string[], opts?: { variants?: { label: string; width: number; height: number; fps: number }[] }): Promise<string[]>;
  /** Exporta un proyecto directamente (sin cola) y devuelve el Blob resultante. */
  exportProject(id: string, opts?: { onProgress?: (p: number) => void; signal?: AbortSignal }): Promise<{ blob: Blob | null; mimeType: string; duration: number; validationOk: boolean }>;
  queueStatus(): Promise<{ id: string; projectId: string; status: string; progress: number; error: string | null }[]>;
  listExports(): Promise<ExportRecord[]>;
  getExportBlob(exportId: string): Promise<Blob | null>;
  /** Estado determinista de composición (lo mismo que usan la vista previa y la exportación). */
  compositionState(projectId: string, time: number): Promise<ReturnType<typeof getCompositionStateAtTime>>;
  /** Suscripción a eventos de la cola. Devuelve una función para cancelar. */
  onQueueChange(cb: (s: { running: boolean; activeJobId: string | null; progress: number | null }) => void): () => void;
}

export function createApi(): RankingStudioApi {
  return {
    version: API_VERSION,
    capabilities: getCapabilities,
    listProjects: () => db.projects.orderBy('updatedAt').reverse().toArray(),
    getProject: (id) => db.projects.get(id),
    createProject: (opts) => createProject(opts),
    async updateProject(id, patch) {
      const p = await db.projects.get(id);
      if (!p) throw new Error(`Proyecto no encontrado: ${id}`);
      const next = { ...p, ...patch, id, updatedAt: Date.now() } as Project;
      await db.projects.put(next);
      return next;
    },
    async attachFiles(projectId, files) {
      const p = await db.projects.get(projectId);
      if (!p) throw new Error(`Proyecto no encontrado: ${projectId}`);
      const r = await importFiles(files, { dedupe: true });
      const assets = r.imported.map((i) => i.asset).filter((a) => a.kind === 'video' || a.kind === 'image');
      const res = assignMediaToProject(p, assets, useSettings.getState().settings.fileNumberMeaning);
      const next = { ...res.project, status: res.project.clips.every((c) => c.mediaId) ? ('ready' as const) : p.status, updatedAt: Date.now() };
      await db.projects.put(next);
      return { project: next, warnings: [...r.errors, ...res.warnings] };
    },
    async applyManifest(manifest, files, opts = {}) {
      const { draftsFromManifest, parseCsv, parseManifestJson, fileKey } = await import('@/batch/batch');
      const { materializeDrafts } = await import('@/batch/materialize');
      const m = typeof manifest === 'string' ? (opts.format === 'csv' ? parseCsv(manifest) : parseManifestJson(manifest)) : parseManifestJson(JSON.stringify(manifest));
      const map = new Map(files.map((f) => [fileKey(f), f]));
      const [templates, channels] = await Promise.all([db.templates.toArray(), db.channels.toArray()]);
      const drafts = draftsFromManifest(m, [...map.keys()], { templates, channels });
      const bad = drafts.filter((d) => d.errors.some((e) => e.startsWith('[estructura]')));
      const r = await materializeDrafts(drafts.filter((d) => !bad.includes(d)), map);
      const errors = [...bad.map((d) => `${d.name}: ${d.errors.join('; ')}`), ...r.errors];
      if (opts.enqueue) await useQueue.getState().enqueue(r.projects.filter((p) => p.status === 'ready').map((p) => p.id));
      return { projectIds: r.projects.map((p) => p.id), errors };
    },
    listTemplates: async () => (await db.templates.toArray()).map((t) => ({ id: t.id, name: t.name })),
    enqueue: (ids, opts) => useQueue.getState().enqueue(ids, { variants: opts?.variants }),
    async exportProject(id, opts = {}) {
      const p = await db.projects.get(id);
      if (!p) throw new Error(`Proyecto no encontrado: ${id}`);
      const out = await runExport(p, { onProgress: (x) => opts.onProgress?.(x.progress), signal: opts.signal });
      let blob = out.blob;
      if (!blob && out.opfsName) {
        const { readOpfs } = await import('@/storage/files');
        blob = await readOpfs('exports', out.opfsName);
      }
      return { blob, mimeType: out.mimeType, duration: out.duration, validationOk: out.validationOk };
    },
    queueStatus: async () => (await db.queue.orderBy('order').toArray()).map((j) => ({ id: j.id, projectId: j.projectId, status: j.status, progress: j.progress, error: j.error })),
    listExports: () => db.exports.orderBy('createdAt').reverse().toArray(),
    async getExportBlob(id) {
      const r = await db.exports.get(id);
      return r ? exportBlob(r) : null;
    },
    async compositionState(projectId, time) {
      const p = await db.projects.get(projectId);
      if (!p) throw new Error(`Proyecto no encontrado: ${projectId}`);
      return getCompositionStateAtTime(p, buildTimeline(p), time);
    },
    onQueueChange(cb) {
      return useQueue.subscribe((s) => cb({ running: s.running, activeJobId: s.active?.jobId ?? null, progress: s.active?.progress.progress ?? null }));
    },
  };
}

declare global {
  interface Window {
    RankingStudio?: RankingStudioApi;
  }
}

export function installPublicApi() {
  if (typeof window === 'undefined') return;
  window.RankingStudio = createApi();
}
