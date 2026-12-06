import { makeClip } from '@/core/defaults';
import type { Clip, Project } from '@/types/project';
import type { MediaAsset } from '@/storage/db';
import { leadingNumber, naturalCompare } from '@/utils/format';

export interface AssignResult {
  project: Project;
  warnings: string[];
}

/**
 * Asigna medios importados a las posiciones del ranking.
 * - Orden natural de nombres (01, 02, 10...).
 * - Si TODOS los archivos tienen número y `meaning = position`, el número es la posición del ranking.
 * - Si `meaning = playback`, el número indica el orden de reproducción (el primero en verse = posición más alta).
 */
export function assignMediaToProject(project: Project, assets: MediaAsset[], meaning: 'position' | 'playback'): AssignResult {
  const warnings: string[] = [];
  const sorted = [...assets].sort((a, b) => naturalCompare(a.name, b.name));
  const nums = sorted.map((a) => leadingNumber(a.name));
  const count = Math.max(2, Math.min(20, Math.max(sorted.length, project.clips.filter((c) => c.mediaId).length)));
  const byPos = new Map<number, MediaAsset>();
  const allNumbered = nums.every((n) => n != null) && new Set(nums).size === nums.length;

  if (allNumbered && meaning === 'position' && nums.every((n) => n! >= 1 && n! <= 20)) {
    sorted.forEach((a, i) => byPos.set(nums[i]!, a));
  } else if (meaning === 'playback') {
    const desc = project.timing.order === 'descending';
    sorted.forEach((a, i) => byPos.set(desc ? count - i : i + 1, a));
  } else {
    sorted.forEach((a, i) => byPos.set(i + 1, a));
  }
  if (sorted.length > 20) warnings.push('Se admiten hasta 20 posiciones; se ignoraron los archivos sobrantes.');

  const maxPos = Math.max(count, ...byPos.keys());
  const existing = new Map(project.clips.map((c) => [c.position, c]));
  const clips: Clip[] = [];
  for (let p = 1; p <= Math.min(20, maxPos); p++) {
    const asset = byPos.get(p);
    const base = existing.get(p) ?? makeClip(p);
    clips.push(
      asset
        ? { ...base, position: p, mediaId: asset.id, originalName: asset.name, meta: asset.meta, trimStart: 0, trimEnd: null }
        : base,
    );
  }
  const title = /^TOP \d+$/i.test(project.title.trim()) ? `TOP ${clips.length}` : project.title;
  const missing = clips.filter((c) => !c.mediaId).map((c) => c.position);
  if (missing.length) warnings.push(`Faltan videos para las posiciones: ${missing.join(', ')}.`);
  return { project: { ...project, title, clips }, warnings };
}

/** Intercambia/reordena posiciones: mueve el clip `id` a la posición `to` y reenumera. */
export function moveClipToIndex(project: Project, fromIndex: number, toIndex: number): Project {
  const sorted = [...project.clips].sort((a, b) => a.position - b.position);
  const [m] = sorted.splice(fromIndex, 1);
  sorted.splice(toIndex, 0, m);
  return { ...project, clips: sorted.map((c, i) => ({ ...c, position: i + 1 })) };
}
