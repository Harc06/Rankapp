/** Estado del proyecto en edición con historial (deshacer/rehacer) y guardado automático en IndexedDB. */
import { create } from 'zustand';
import type { Clip, Project } from '@/types/project';
import { db } from '@/storage/db';
import { useSettings } from '@/services/settings';

const MAX_HISTORY = 80;

interface EditorState {
  project: Project | null;
  past: Project[];
  future: Project[];
  dirty: boolean;
  savedAt: number | null;
  selectedClipId: string | null;
  currentTime: number;
  load: (id: string) => Promise<boolean>;
  setProject: (p: Project) => void;
  /** Aplica un cambio. `coalesce` agrupa cambios continuos (deslizadores, escritura) en un solo paso. */
  update: (fn: (p: Project) => Project, coalesce?: string) => void;
  updateClip: (id: string, patch: Partial<Clip>, coalesce?: string) => void;
  undo: () => void;
  redo: () => void;
  save: () => Promise<void>;
  select: (id: string | null) => void;
  setTime: (t: number) => void;
  close: () => void;
}

let lastCoalesce = '';
let lastCoalesceAt = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (!useSettings.getState().settings.autosave) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void useEditor.getState().save(), 700);
}

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  past: [],
  future: [],
  dirty: false,
  savedAt: null,
  selectedClipId: null,
  currentTime: 0,

  load: async (id) => {
    const p = await db.projects.get(id);
    if (!p) return false;
    set({ project: p, past: [], future: [], dirty: false, savedAt: p.updatedAt, selectedClipId: null, currentTime: 0 });
    return true;
  },

  setProject: (p) => set({ project: p, past: [], future: [], dirty: false }),

  update: (fn, coalesce) => {
    const cur = get().project;
    if (!cur) return;
    const next = { ...fn(cur), updatedAt: Date.now() };
    const now = Date.now();
    const merge = coalesce && coalesce === lastCoalesce && now - lastCoalesceAt < 1200;
    lastCoalesce = coalesce ?? '';
    lastCoalesceAt = now;
    set({
      project: next,
      past: merge ? get().past : [...get().past.slice(-MAX_HISTORY + 1), cur],
      future: [],
      dirty: true,
    });
    scheduleSave();
  },

  updateClip: (id, patch, coalesce) => get().update((p) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), coalesce ? `${coalesce}:${id}` : undefined),

  undo: () => {
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1];
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future], dirty: true });
    lastCoalesce = '';
    scheduleSave();
  },

  redo: () => {
    const { past, project, future } = get();
    if (!future.length || !project) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1), dirty: true });
    lastCoalesce = '';
    scheduleSave();
  },

  save: async () => {
    const p = get().project;
    if (!p) return;
    const status = p.status === 'draft' && p.clips.length > 0 && p.clips.every((c) => c.mediaId) ? 'ready' : p.status;
    const toSave = { ...p, status };
    await db.projects.put(toSave);
    if (get().project?.id === p.id) set({ dirty: false, savedAt: Date.now(), project: { ...get().project!, status } });
  },

  select: (id) => set({ selectedClipId: id }),
  setTime: (t) => set({ currentTime: t }),
  close: () => {
    if (saveTimer) clearTimeout(saveTimer);
    if (get().dirty) void get().save();
    set({ project: null, past: [], future: [] });
  },
}));
