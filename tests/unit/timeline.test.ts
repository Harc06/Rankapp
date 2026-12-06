import { describe, expect, it } from 'vitest';
import { buildTimeline, getCompositionStateAtTime, resolveRevealDelay, timelineEvents } from '@/timeline/timeline';
import { project } from './helpers';

describe('línea de tiempo del ranking', () => {
  it('reproduce 5 → 1 por defecto y suma las duraciones', () => {
    const p = project([3, 3, 2.5, 3, 3.008]);
    const tl = buildTimeline(p);
    expect(tl.clipSegments.map((s) => s.position)).toEqual([5, 4, 3, 2, 1]);
    expect(tl.duration).toBeCloseTo(14.508, 3);
    expect(tl.errors).toEqual([]);
  });

  it('orden ascendente reproduce 1 → N', () => {
    const p = project([1, 1, 1], (x) => (x.timing.order = 'ascending'));
    expect(buildTimeline(p).clipSegments.map((s) => s.position)).toEqual([1, 2, 3]);
  });

  it('revelación acumulativa: los nombres aparecen y persisten', () => {
    const p = project([2, 2, 2, 2, 2]);
    const tl = buildTimeline(p);
    const visibleAt = (t: number) => getCompositionStateAtTime(p, tl, t).entries.filter((e) => e.visible).map((e) => e.position).sort();
    expect(visibleAt(0.5)).toEqual([5]);
    expect(visibleAt(2.5)).toEqual([4, 5]);
    expect(visibleAt(9.9)).toEqual([1, 2, 3, 4, 5]);
    // La numeración completa siempre está presente.
    expect(getCompositionStateAtTime(p, tl, 0.1).entries.map((e) => e.position).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('revelación individual: solo el nombre actual', () => {
    const p = project([2, 2, 2], (x) => (x.timing.revealMode = 'individual'));
    const tl = buildTimeline(p);
    const s = getCompositionStateAtTime(p, tl, 3);
    expect(s.entries.filter((e) => e.visible).map((e) => e.position)).toEqual([2]);
    expect(s.currentPosition).toBe(2);
  });

  it('revelar todos al final y mostrar todos desde el inicio', () => {
    const atEnd = project([2, 2, 2], (x) => (x.timing.revealMode = 'all'));
    const tl = buildTimeline(atEnd);
    expect(getCompositionStateAtTime(atEnd, tl, 0).entries.every((e) => e.visible)).toBe(true);
  });

  it('es determinista: mismo proyecto y tiempo ⇒ mismo estado', () => {
    const p = project([2, 3, 1.5], (x) => { x.timing.transition = 'crossfade'; x.timing.transitionDuration = 0.5; });
    const tl = buildTimeline(p);
    for (const t of [0, 0.7, 1.75, 2.1, 4.33, 5.9]) expect(getCompositionStateAtTime(p, tl, t)).toEqual(getCompositionStateAtTime(p, buildTimeline(p), t));
  });

  it('las transiciones solapan clips y acortan la duración total', () => {
    const p = project([2, 2, 2], (x) => { x.timing.transition = 'fade'; x.timing.transitionDuration = 0.5; });
    const tl = buildTimeline(p);
    expect(tl.duration).toBeCloseTo(5, 5);
    const s = getCompositionStateAtTime(p, tl, 1.75);
    expect(s.transition?.type).toBe('fade');
    expect(s.secondary).not.toBeNull();
  });

  it('retrasos de revelación por segundos, porcentaje y antes del final', () => {
    expect(resolveRevealDelay({ kind: 'seconds', value: 1 }, 'cumulative', 4)).toBe(1);
    expect(resolveRevealDelay({ kind: 'percent', value: 50 }, 'cumulative', 4)).toBe(2);
    expect(resolveRevealDelay({ kind: 'beforeEnd', value: 1 }, 'cumulative', 4)).toBe(3);
    expect(resolveRevealDelay({ kind: 'seconds', value: 10 }, 'cumulative', 4)).toBeLessThan(4);
  });

  it('respeta recortes y velocidad', () => {
    const p = project([10, 10], (x) => { x.clips[0].trimStart = 2; x.clips[0].trimEnd = 6; x.clips[1].speed = 2; });
    const tl = buildTimeline(p);
    expect(tl.duration).toBeCloseTo(4 + 5, 5);
  });

  it('genera eventos de cambio de clip y revelación final', () => {
    const p = project([1, 1, 1]);
    const ev = timelineEvents(p, buildTimeline(p));
    expect(ev.filter((e) => e.kind === 'clipChange').length).toBeGreaterThanOrEqual(2);
    expect(ev.some((e) => e.kind === 'finalReveal')).toBe(true);
  });

  it('informa error si falta medio', () => {
    const p = project([1, 1], (x) => (x.clips[1].mediaId = null));
    expect(buildTimeline(p).errors.length).toBeGreaterThan(0);
  });
});
