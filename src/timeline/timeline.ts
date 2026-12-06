/**
 * Línea de tiempo global y determinista de Ranking Studio.
 *
 * Toda la lógica temporal (qué clip se ve, qué nombres están revelados, transiciones, animaciones)
 * se deriva EXCLUSIVAMENTE de (proyecto, timestamp). La vista previa y la exportación usan las mismas
 * funciones, por lo que saltar a cualquier instante reconstruye el estado exacto sin depender de
 * eventos previos de reproducción.
 */
import type { Clip, Project, RevealDelay, RevealMode, TransitionType } from '@/types/project';

export type SegmentKind = 'intro' | 'clip' | 'outro';

export interface Segment {
  kind: SegmentKind;
  /** Índice dentro de timeline.segments. */
  index: number;
  clipId: string | null;
  position: number | null;
  mediaId: string | null;
  /** Inicio y fin en la línea de tiempo global (segundos). */
  start: number;
  end: number;
  duration: number;
  /** Tiempo de origen = sourceStart + (t - start) * speed. */
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  /** Instante global en el que se revela el nombre de esta posición (null para intro/outro). */
  revealTime: number | null;
}

export interface Timeline {
  segments: Segment[];
  clipSegments: Segment[];
  duration: number;
  transition: TransitionType;
  /** Duración efectiva del solapamiento entre clips (0 para cortes directos). */
  transitionDuration: number;
  /** Posiciones presentes ordenadas de forma ascendente (1, 2, 3...). */
  positions: number[];
  errors: string[];
}

export const MIN_CLIP_DURATION = 0.1;
/** Una imagen no tiene duración propia: se muestra este tiempo (recortable desde el clip). */
export const IMAGE_CLIP_DURATION = 3;

export function sourceDuration(meta: Clip['meta']): number {
  if (!meta) return 0;
  if (meta.duration > 0) return meta.duration;
  return meta.mimeType.startsWith('image/') ? IMAGE_CLIP_DURATION : 0;
}

export function effectiveSourceRange(clip: Clip): { start: number; end: number } | null {
  const total = sourceDuration(clip.meta);
  if (!(total > 0)) return null;
  const start = Math.min(Math.max(0, clip.trimStart), total);
  const endRaw = clip.trimEnd == null ? total : Math.min(clip.trimEnd, total);
  const end = Math.max(start, endRaw);
  if (end - start < MIN_CLIP_DURATION) return null;
  return { start, end };
}

export function effectiveClipDuration(clip: Clip): number {
  const r = effectiveSourceRange(clip);
  if (!r) return 0;
  return (r.end - r.start) / clip.speed;
}

/** Retraso de revelación (segundos desde el inicio del segmento), limitado a la duración efectiva. */
export function resolveRevealDelay(delay: RevealDelay, mode: RevealMode, duration: number): number {
  let d: number;
  if (mode === 'atEnd') {
    d = delay.kind === 'beforeEnd' ? duration - delay.value : duration - 1.5;
  } else if (delay.kind === 'seconds') {
    d = delay.value;
  } else if (delay.kind === 'percent') {
    d = (duration * Math.min(100, delay.value)) / 100;
  } else {
    d = duration - delay.value;
  }
  const max = Math.max(0, duration - 0.05);
  return Math.min(Math.max(0, d), max);
}

/** Orden de reproducción de los clips según la configuración (5→1 por defecto). */
export function playbackOrder(project: Project): Clip[] {
  const sorted = [...project.clips].sort((a, b) => a.position - b.position);
  return project.timing.order === 'descending' ? sorted.reverse() : sorted;
}

export function buildTimeline(project: Project): Timeline {
  const errors: string[] = [];
  const segments: Segment[] = [];
  const ordered = playbackOrder(project);
  const durations = ordered.map((c) => effectiveClipDuration(c));

  ordered.forEach((c, i) => {
    if (!c.mediaId) errors.push(`La posición ${c.position} no tiene un video asociado.`);
    else if (durations[i] <= 0) errors.push(`La posición ${c.position} no tiene una duración válida (revisa los recortes).`);
  });

  const positions = [...new Set(project.clips.map((c) => c.position))].sort((a, b) => a - b);
  if (positions.length !== project.clips.length) errors.push('Hay posiciones duplicadas en el ranking.');

  const valid = ordered.map((c, i) => ({ clip: c, dur: durations[i] })).filter((x) => x.dur > 0 && x.clip.mediaId);
  const minDur = valid.length ? Math.min(...valid.map((v) => v.dur)) : 0;
  const transition = project.timing.transition;
  const td = transition === 'cut' || valid.length < 2 ? 0 : Math.min(project.timing.transitionDuration, minDur / 2);

  let cursor = 0;
  if (project.intro.enabled) {
    segments.push(mkStatic('intro', segments.length, project.intro.mediaId, 0, project.intro.duration));
    cursor = project.intro.duration;
  }

  valid.forEach(({ clip, dur }, i) => {
    const range = effectiveSourceRange(clip)!;
    const start = i === 0 ? cursor : cursor - td;
    const end = start + dur;
    const delay = resolveRevealDelay(clip.revealDelay ?? project.timing.revealDelay, project.timing.revealMode, dur);
    segments.push({
      kind: 'clip',
      index: segments.length,
      clipId: clip.id,
      position: clip.position,
      mediaId: clip.mediaId,
      start,
      end,
      duration: dur,
      sourceStart: range.start,
      sourceEnd: range.end,
      speed: clip.speed,
      revealTime: start + delay,
    });
    cursor = end;
  });

  if (project.outro.enabled) {
    segments.push(mkStatic('outro', segments.length, project.outro.mediaId, cursor, project.outro.duration));
    cursor += project.outro.duration;
  }

  return {
    segments,
    clipSegments: segments.filter((s) => s.kind === 'clip'),
    duration: cursor,
    transition,
    transitionDuration: td,
    positions,
    errors,
  };
}

function mkStatic(kind: SegmentKind, index: number, mediaId: string | null, start: number, duration: number): Segment {
  return {
    kind,
    index,
    clipId: null,
    position: null,
    mediaId,
    start,
    end: start + duration,
    duration,
    sourceStart: 0,
    sourceEnd: duration,
    speed: 1,
    revealTime: null,
  };
}

export interface LayerRef {
  segment: Segment;
  /** Tiempo dentro del archivo de origen (segundos). */
  sourceTime: number;
}

export interface RankEntryState {
  position: number;
  name: string;
  nameColors: Record<string, string>;
  visible: boolean;
  /** Segundos transcurridos desde la revelación (negativo si aún no se revela). */
  revealAge: number;
  isCurrent: boolean;
}

export interface CompositionState {
  time: number;
  duration: number;
  phase: 'intro' | 'clips' | 'outro' | 'empty';
  /** Capa principal (clip entrante durante una transición). */
  primary: LayerRef | null;
  /** Capa saliente durante una transición. */
  secondary: LayerRef | null;
  transition: { type: TransitionType; progress: number } | null;
  currentPosition: number | null;
  currentSegmentIndex: number;
  entries: RankEntryState[];
  showRanking: boolean;
  /** Progreso local (0..1) de intro/outro. */
  staticProgress: number;
}

export function sourceTimeAt(seg: Segment, t: number): number {
  const local = Math.max(0, t - seg.start) * seg.speed;
  // Nunca pedir más allá del último fotograma disponible del recorte.
  return Math.min(seg.sourceStart + local, Math.max(seg.sourceStart, seg.sourceEnd - 1e-3));
}

export function segmentAt(timeline: Timeline, t: number): Segment | null {
  const segs = timeline.segments;
  if (!segs.length) return null;
  // El segmento "actual" es el último cuyo inicio ya ocurrió (en transiciones, el entrante).
  let found = segs[0];
  for (const s of segs) {
    if (s.start <= t + 1e-9) found = s;
    else break;
  }
  return found;
}

/**
 * Estado visual completo del ranking en el instante `t` (segundos en la línea de tiempo global).
 * Función pura: mismo proyecto + mismo t ⇒ mismo resultado.
 */
export function getCompositionStateAtTime(project: Project, timeline: Timeline, time: number): CompositionState {
  const t = Math.min(Math.max(0, time), Math.max(0, timeline.duration - 1e-6));
  const seg = segmentAt(timeline, t);
  const clipsById = new Map(project.clips.map((c) => [c.id, c]));
  const mode = project.timing.revealMode;

  const base: CompositionState = {
    time: t,
    duration: timeline.duration,
    phase: 'empty',
    primary: null,
    secondary: null,
    transition: null,
    currentPosition: null,
    currentSegmentIndex: -1,
    entries: [],
    showRanking: false,
    staticProgress: 0,
  };
  if (!seg) return base;

  base.currentSegmentIndex = seg.index;
  base.primary = { segment: seg, sourceTime: sourceTimeAt(seg, t) };

  if (seg.kind !== 'clip') {
    base.phase = seg.kind;
    base.staticProgress = seg.duration > 0 ? (t - seg.start) / seg.duration : 1;
    // Durante el outro se mantiene el ranking completo visible (todos los nombres ya revelados).
    if (seg.kind === 'outro') {
      base.showRanking = false;
    }
    return base;
  }

  base.phase = 'clips';
  base.showRanking = true;
  base.currentPosition = seg.position;

  // Transición: el segmento anterior aún no terminó.
  const prev = timeline.segments[seg.index - 1];
  if (prev && prev.kind === 'clip' && timeline.transitionDuration > 0 && t < prev.end) {
    const progress = Math.min(1, Math.max(0, (t - seg.start) / timeline.transitionDuration));
    base.secondary = { segment: prev, sourceTime: sourceTimeAt(prev, t) };
    base.transition = { type: timeline.transition, progress };
  }

  const segByPos = new Map(timeline.clipSegments.map((s) => [s.position!, s]));
  base.entries = timeline.positions.map((p) => {
    const s = segByPos.get(p);
    const clip = s?.clipId ? clipsById.get(s.clipId) : project.clips.find((c) => c.position === p);
    const revealTime = s?.revealTime ?? Number.POSITIVE_INFINITY;
    let visible: boolean;
    let revealAge = t - revealTime;
    switch (mode) {
      case 'all':
        visible = true;
        revealAge = Number.POSITIVE_INFINITY;
        break;
      case 'individual':
        visible = p === seg.position && t >= revealTime;
        break;
      default:
        visible = t >= revealTime;
    }
    return {
      position: p,
      name: clip?.name ?? '',
      nameColors: clip?.nameColors ?? {},
      visible,
      revealAge,
      isCurrent: p === seg.position,
    };
  });
  return base;
}

export type TimelineEventKind = 'clipChange' | 'nameReveal' | 'finalReveal' | 'end';
export interface TimelineEvent {
  time: number;
  kind: TimelineEventKind;
  position: number | null;
}

/** Eventos discretos (para efectos de sonido). Derivados de forma determinista de la línea de tiempo. */
export function timelineEvents(project: Project, timeline: Timeline): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const segs = timeline.clipSegments;
  const last = segs[segs.length - 1];
  segs.forEach((s, i) => {
    if (i > 0) events.push({ time: s.start, kind: 'clipChange', position: s.position });
    if (s.revealTime != null && project.timing.revealMode !== 'all') {
      const isFinal = s === last;
      events.push({ time: s.revealTime, kind: isFinal ? 'finalReveal' : 'nameReveal', position: s.position });
    }
  });
  if (last) events.push({ time: Math.max(0, last.end - 0.6), kind: 'end', position: null });
  return events.sort((a, b) => a.time - b.time);
}

/** Validación de los tiempos de revelación: devuelve advertencias legibles. */
export function validateReveals(project: Project): string[] {
  const warnings: string[] = [];
  for (const clip of project.clips) {
    const dur = effectiveClipDuration(clip);
    if (dur <= 0) continue;
    const delay = clip.revealDelay ?? project.timing.revealDelay;
    const raw =
      delay.kind === 'seconds' ? delay.value : delay.kind === 'percent' ? (dur * delay.value) / 100 : dur - delay.value;
    if (raw > dur || raw < 0) {
      warnings.push(
        `La revelación de la posición ${clip.position} (${raw.toFixed(2)} s) excede la duración efectiva del clip (${dur.toFixed(2)} s); se ajustará automáticamente.`,
      );
    }
  }
  return warnings;
}
