/**
 * Cálculo de la disposición de título, números y nombres en coordenadas normalizadas.
 * Toda medida se deriva del tamaño del lienzo: al cambiar de resolución se mantienen las proporciones.
 */
import { getFontEpoch } from '@/core/fonts';
import type { NumberFormat, Project } from '@/types/project';
import { canvasFont } from '@/core/fonts';
import { fitText, resolveWordColors, splitWords, type Ctx2D, type TextBlockLayout } from './text';

export interface NumberSlot {
  position: number;
  label: string;
  color: string;
  /** Centro vertical del renglón (px). */
  cy: number;
  /** Borde izquierdo del número (px). */
  x: number;
  width: number;
  fontSize: number;
  font: string;
}

export interface NameLayout {
  position: number;
  x: number;
  cy: number;
  block: TextBlockLayout;
  tooSmall: boolean;
}

export interface RankingLayout {
  width: number;
  height: number;
  header: { height: number; bg: string };
  title: TextBlockLayout & { x: number; y: number; boxWidth: number };
  subtitle: (TextBlockLayout & { x: number; y: number; boxWidth: number }) | null;
  videoArea: { x: number; y: number; w: number; h: number };
  slots: NumberSlot[];
  names: Map<number, NameLayout>;
  warnings: string[];
}

export function formatNumber(position: number, format: NumberFormat): string {
  switch (format) {
    case 'dot':
      return `${position}.`;
    case 'hash':
      return `#${position}`;
    case 'top':
      return `TOP ${position}`;
    case 'plain':
      return `${position}`;
    case 'paren':
      return `${position})`;
    case 'medal':
      return position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `${position}.`;
  }
}

export function numberColor(project: Project, position: number): string {
  const n = project.style.numbers;
  return n.colors[position - 1] ?? n.defaultColor;
}

const cache = new Map<string, RankingLayout>();

export function layoutKey(project: Project, width: number, height: number): string {
  return JSON.stringify([
    getFontEpoch(),
    width,
    height,
    project.title,
    project.titleColors,
    project.subtitle,
    project.style,
    project.clips.map((c) => [c.position, c.name, c.nameColors]),
  ]);
}

export function computeLayout(ctx: Ctx2D, project: Project, width: number, height: number): RankingLayout {
  const key = layoutKey(project, width, height);
  const hit = cache.get(key);
  if (hit) return hit;
  const L = buildLayout(ctx, project, width, height);
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  cache.set(key, L);
  return L;
}

export function clearLayoutCache() {
  cache.clear();
}

function buildLayout(ctx: Ctx2D, project: Project, W: number, H: number): RankingLayout {
  const s = project.style;
  const warnings: string[] = [];
  const headerH = s.title.headerHeight * H;
  const padX = s.title.paddingX * W;
  const boxW = W - padX * 2;

  // --- Título (ajuste automático dentro del encabezado) ---
  const subtitleWords = project.subtitle.trim() ? splitWords(project.subtitle) : [];
  const subMax = subtitleWords.length ? s.subtitle.size * W * 1.3 : 0;
  const titleMaxH = Math.max(headerH * 0.86 - subMax, headerH * 0.4);
  const words = splitWords(project.title);
  const colors = resolveWordColors(words, {
    base: s.title.color,
    highlight: s.title.keywordColor,
    wordColors: project.titleColors,
    auto: s.title.autoHighlight ? { top: s.title.topColor, keyword: s.title.keywordColor } : null,
  });
  const title = fitText(ctx, words, colors, {
    family: s.title.fontFamily,
    weight: s.title.fontWeight,
    maxFontSize: s.title.size * W,
    minFontSize: s.title.size * W * 0.3,
    maxWidth: boxW,
    maxHeight: headerH > 0 ? titleMaxH : H * 0.25,
    maxLines: s.title.maxLines,
    lineHeight: s.title.lineHeight,
    letterSpacing: s.title.letterSpacing,
    uppercase: s.title.uppercase,
  });
  if (!title.fits && words.length) warnings.push('El título es demasiado largo: considera acortarlo o aumentar la altura del encabezado.');

  let subtitle: RankingLayout['subtitle'] = null;
  let subBlock: TextBlockLayout | null = null;
  if (subtitleWords.length) {
    subBlock = fitText(ctx, subtitleWords, subtitleWords.map(() => s.subtitle.color), {
      family: s.subtitle.fontFamily,
      weight: s.subtitle.fontWeight,
      maxFontSize: s.subtitle.size * W,
      minFontSize: s.subtitle.size * W * 0.5,
      maxWidth: boxW,
      maxHeight: subMax,
      maxLines: 1,
      lineHeight: 1.15,
      letterSpacing: 0,
      uppercase: false,
    });
  }
  const blockH = title.height + (subBlock ? subBlock.height + title.fontSize * 0.15 : 0);
  const areaH = headerH > 0 ? headerH : H * 0.25;
  const titleY = (areaH - blockH) / 2 + s.title.offsetY * H;
  const titleL = { ...title, x: padX, y: titleY, boxWidth: boxW };
  if (subBlock) subtitle = { ...subBlock, x: padX, y: titleY + title.height + title.fontSize * 0.15, boxWidth: boxW };

  // --- Área de video ---
  const vaTop = s.videoArea.top * H;
  const vaBottom = Math.max(vaTop + 1, s.videoArea.bottom * H);
  const videoArea = { x: 0, y: vaTop, w: W, h: vaBottom - vaTop };

  // --- Números ---
  const positions = [...new Set(project.clips.map((c) => c.position))].sort((a, b) => a - b);
  const count = Math.max(1, positions.length);
  const colTop = s.numbers.top * H;
  const colBottom = Math.max(colTop + 1, s.numbers.bottom * H);
  const slotH = (colBottom - colTop) / count;
  const numSize = Math.min(s.numbers.size * W, slotH * 0.92);
  const numFont = canvasFont(s.numbers.fontFamily, s.numbers.fontWeight, numSize);
  ctx.font = numFont;
  const labels = positions.map((p) => formatNumber(p, s.numbers.format));
  const maxNumW = Math.max(...labels.map((l) => ctx.measureText(l).width), 0);
  const numX = s.numbers.x * W;
  const slots: NumberSlot[] = positions.map((p, i) => ({
    position: p,
    label: labels[i],
    color: numberColor(project, p),
    cy: colTop + slotH * (i + 0.5),
    x: numX,
    width: ctx.measureText(labels[i]).width,
    fontSize: numSize,
    font: numFont,
  }));
  if (count > 12 && numSize < W * 0.03) warnings.push('Con tantas posiciones los números son pequeños; revisa la legibilidad.');

  // --- Nombres ---
  const nameX = numX + maxNumW + s.names.gap * W;
  const nameMaxW = Math.max(W * 0.15, W - nameX - s.names.marginRight * W);
  const nameMaxSize = numSize * s.names.size;
  const names = new Map<number, NameLayout>();
  for (const clip of project.clips) {
    const slot = slots.find((x) => x.position === clip.position);
    if (!slot || !clip.name.trim()) continue;
    const nw = splitWords(clip.name);
    const ncolors = resolveWordColors(nw, { base: s.names.color, highlight: s.names.highlightColor, wordColors: clip.nameColors, auto: null });
    const block = fitText(ctx, nw, ncolors, {
      family: s.names.fontFamily,
      weight: s.names.fontWeight,
      maxFontSize: nameMaxSize,
      minFontSize: nameMaxSize * 0.4,
      maxWidth: nameMaxW,
      maxHeight: slotH * 0.98,
      maxLines: s.names.maxLines,
      lineHeight: 1.08,
      letterSpacing: 0,
      uppercase: s.names.uppercase,
    });
    const tooSmall = block.fontSize < W * 0.022;
    if (tooSmall) warnings.push(`El nombre de la posición ${clip.position} es muy largo y quedará pequeño (legibilidad baja).`);
    if (!block.fits) warnings.push(`El nombre de la posición ${clip.position} no cabe completo; acórtalo.`);
    names.set(clip.position, { position: clip.position, x: nameX, cy: slot.cy, block, tooSmall });
  }

  return { width: W, height: H, header: { height: headerH, bg: s.title.headerBg }, title: titleL, subtitle, videoArea, slots, names, warnings };
}
