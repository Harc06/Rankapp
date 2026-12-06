/**
 * Cola de renderizado persistente (IndexedDB). Procesa UN trabajo a la vez por defecto para no saturar
 * la memoria. Al reabrir la página, los trabajos que estaban en curso se marcan como «Interrumpido»:
 * nunca se simula que continuaron con el navegador cerrado.
 */
import { create } from 'zustand';
import { db, type QueueJob } from '@/storage/db';
import { runExport, type EngineId } from '@/engines';
import { ExportError } from '@/engines/codecMeta';
import type { ExportProgress } from '@/engines/webcodecs/exportCore';
import { finalizeExport, newExportId, opfsExportName } from '@/services/exports';
import { uid } from '@/utils/id';
import { useSettings } from '@/services/settings';
import { applyVariant, type ExportVariant } from '@/services/variants';

export interface ActiveJob {
  jobId: string;
  projectId: string;
  projectName: string;
  thumbnail: string | null;
  progress: ExportProgress & { engine: EngineId };
  startedAt: number;
  width: number;
  height: number;
  fps: number;
}

export interface JobFailure {
  jobId: string;
  code: string;
  message: string;
  suggestions: string[];
}

interface QueueState {
  running: boolean;
  active: ActiveJob | null;
  lastFailure: JobFailure | null;
  lastCompleted: { jobId: string; exportId: string } | null;
  enqueue: (projectIds: string[], opts?: { front?: boolean; start?: boolean; variants?: ExportVariant[] }) => Promise<string[]>;
  start: () => void;
  cancel: (jobId: string) => Promise<void>;
  remove: (jobId: string) => Promise<void>;
  move: (jobId: string, dir: -1 | 1) => Promise<void>;
  retry: (jobId: string) => Promise<void>;
  clearFinished: () => Promise<void>;
  setPaused: (p: boolean) => Promise<void>;
}

const controllers = new Map<string, AbortController>();

const STAGE_TO_STATUS: Record<string, QueueJob['status']> = {
  preparing: 'preparing',
  analyzing: 'preparing',
  decoding: 'processing',
  composing: 'processing',
  audio: 'processing',
  encoding: 'encoding',
  muxing: 'finalizing',
  validating: 'finalizing',
  done: 'finalizing',
};

export const useQueue = create<QueueState>((set, get) => ({
  running: false,
  active: null,
  lastFailure: null,
  lastCompleted: null,

  enqueue: async (projectIds, opts = {}) => {
    const jobs = await db.queue.toArray();
    const minOrder = Math.min(0, ...jobs.map((j) => j.order));
    const maxOrder = Math.max(0, ...jobs.map((j) => j.order));
    const ids: string[] = [];
    let k = 0;
    const variants: (ExportVariant | null)[] = opts.variants?.length ? opts.variants : [null];
    const total = projectIds.length * variants.length;
    for (const pid of projectIds) {
      const p = await db.projects.get(pid);
      if (!p) continue;
      for (const variant of variants) {
        const id = uid('job');
        ids.push(id);
        await db.queue.put({
          id,
          projectId: pid,
          projectName: variant ? `${p.name} · ${variant.label}` : p.name,
          order: opts.front ? minOrder - total + k : maxOrder + 1 + k,
          status: 'pending',
          createdAt: Date.now(),
          startedAt: null,
          finishedAt: null,
          progress: 0,
          stage: '',
          error: null,
          exportId: null,
          engine: null,
          variant,
        });
        k++;
      }
      await db.projects.update(pid, { status: 'queued' });
    }
    if (opts.start !== false) get().start();
    return ids;
  },

  start: () => {
    if (get().running) return;
    set({ running: true });
    void runLoop().finally(() => set({ running: false }));
  },

  cancel: async (jobId) => {
    const c = controllers.get(jobId);
    if (c) c.abort();
    else {
      await db.queue.update(jobId, { status: 'cancelled', finishedAt: Date.now() });
    }
  },

  remove: async (jobId) => {
    const j = await db.queue.get(jobId);
    if (!j) return;
    if (controllers.has(jobId)) return;
    await db.queue.delete(jobId);
    if (j.status === 'pending') await db.projects.update(j.projectId, { status: 'ready' });
  },

  move: async (jobId, dir) => {
    const jobs = (await db.queue.toArray()).filter((j) => j.status === 'pending').sort((a, b) => a.order - b.order);
    const i = jobs.findIndex((j) => j.id === jobId);
    const k = i + dir;
    if (i < 0 || k < 0 || k >= jobs.length) return;
    const a = jobs[i];
    const b = jobs[k];
    await db.queue.bulkPut([{ ...a, order: b.order }, { ...b, order: a.order }]);
  },

  retry: async (jobId) => {
    await db.queue.update(jobId, { status: 'pending', error: null, progress: 0, stage: '', startedAt: null, finishedAt: null });
    get().start();
  },

  clearFinished: async () => {
    await db.queue.where('status').anyOf('completed', 'cancelled', 'error', 'interrupted').delete();
  },

  setPaused: async (p) => {
    await useSettings.getState().update({ queuePaused: p });
    if (!p) get().start();
  },
}));

async function runLoop() {
  for (;;) {
    if (useSettings.getState().settings.queuePaused) return;
    const next = (await db.queue.where('status').equals('pending').toArray()).sort((a, b) => a.order - b.order)[0];
    if (!next) return;
    await processJob(next);
  }
}

async function processJob(job: QueueJob) {
  const stored = await db.projects.get(job.projectId);
  if (!stored) {
    await db.queue.update(job.id, { status: 'error', error: 'El proyecto ya no existe.', finishedAt: Date.now() });
    return;
  }
  const project = job.variant ? applyVariant(stored, job.variant) : stored;
  const controller = new AbortController();
  controllers.set(job.id, controller);
  const startedAt = Date.now();
  await db.queue.update(job.id, { status: 'preparing', startedAt, progress: 0, error: null });
  let thumb: string | null = project.thumbnail;
  const first = [...project.clips].sort((a, b) => b.position - a.position)[0];
  if (!thumb && first?.mediaId) thumb = (await db.media.get(first.mediaId))?.thumbnail ?? null;
  const exportId = newExportId();
  let lastWrite = 0;
  try {
    const outcome = await runExport(project, {
      signal: controller.signal,
      outputName: opfsExportName(exportId),
      onProgress: (p) => {
        useQueue.setState({
          active: { jobId: job.id, projectId: project.id, projectName: job.projectName, thumbnail: thumb, progress: p, startedAt, width: project.export.width, height: project.export.height, fps: project.export.fps },
        });
        const now = performance.now();
        if (now - lastWrite > 1000 || p.stage === 'done') {
          lastWrite = now;
          void db.queue.update(job.id, { status: STAGE_TO_STATUS[p.stage] ?? 'processing', progress: p.progress, stage: p.stage, engine: p.engine });
        }
      },
    });
    const rec = await finalizeExport(project, outcome, exportId);
    await db.queue.update(job.id, { status: 'completed', progress: 1, stage: 'done', finishedAt: Date.now(), exportId: rec.id, engine: outcome.engine });
    useQueue.setState({ lastCompleted: { jobId: job.id, exportId: rec.id } });
  } catch (e) {
    const err = e instanceof ExportError ? e : new ExportError('encode-failed', (e as Error)?.message ?? String(e));
    const cancelled = err.code === 'cancelled';
    await db.queue.update(job.id, { status: cancelled ? 'cancelled' : 'error', error: cancelled ? null : err.message, finishedAt: Date.now() });
    await db.projects.update(project.id, { status: cancelled ? 'ready' : 'error' });
    await db.stats.add({ type: cancelled ? 'export-cancelled' : 'export-failed', at: Date.now(), projectId: project.id, channelId: project.channelId, templateId: project.templateId, engine: null, width: project.export.width, height: project.export.height, fps: project.export.fps, duration: null, size: null, elapsedMs: Date.now() - startedAt });
    if (!cancelled) useQueue.setState({ lastFailure: { jobId: job.id, code: err.code, message: err.message, suggestions: err.suggestions } });
  } finally {
    controllers.delete(job.id);
    useQueue.setState({ active: null });
  }
}

/** Al iniciar: los trabajos que estaban en curso cuando se cerró la página quedan «Interrumpidos». */
export async function recoverQueue() {
  const stale = await db.queue.where('status').anyOf('preparing', 'processing', 'encoding', 'finalizing').toArray();
  for (const j of stale) {
    await db.queue.update(j.id, { status: 'interrupted', error: 'La exportación se interrumpió (la página se cerró, se recargó o el navegador suspendió el proceso). Pulsa Reintentar para empezar de nuevo.', finishedAt: Date.now() });
    await db.projects.update(j.projectId, { status: 'ready' });
  }
  return stale.length;
}
