/**
 * Utilidades de texto para Canvas 2D: segmentación de grafemas (no corta emojis compuestos),
 * palabras con colores individuales, marcado *destacado*, ajuste automático de líneas y medición real.
 */
import type { WordColors } from '@/types/project';
import { canvasFont } from '@/core/fonts';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let segmenter: Intl.Segmenter | null | undefined;
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  }
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  // Alternativa: agrupa secuencias ZWJ, selectores de variación, modificadores y banderas.
  const cps = Array.from(text);
  const out: string[] = [];
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i];
    const prev = out.length ? out[out.length - 1] : '';
    const last = prev ? Array.from(prev).pop()! : '';
    const isJoiner = c === '‍' || /[︎️⃣]/u.test(c) || /\p{Emoji_Modifier}/u.test(c) || /\p{M}/u.test(c);
    const ri = /\p{Regional_Indicator}/u.test(c);
    const prevRiCount = Array.from(prev).filter((x) => /\p{Regional_Indicator}/u.test(x)).length;
    if (prev && (isJoiner || last === '‍' || (ri && prevRiCount === 1 && Array.from(prev).length === 1))) {
      out[out.length - 1] = prev + c;
    } else out.push(c);
  }
  return out;
}

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
export function isEmojiGrapheme(g: string): boolean {
  return EMOJI_RE.test(g);
}

export interface Word {
  text: string;
  index: number;
  /** true si se marcó con *asteriscos* para destacar. */
  marked: boolean;
}

/** Divide un texto en palabras, reconociendo el marcado *destacado* (que puede abarcar varias palabras). */
export function splitWords(text: string): Word[] {
  const words: Word[] = [];
  let marked = false;
  let idx = 0;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let w = raw;
    let startMark = false;
    let endMark = false;
    if (w.startsWith('*') && w.length > 1) {
      startMark = true;
      w = w.slice(1);
    }
    if (w.endsWith('*') && w.length > 1) {
      endMark = true;
      w = w.slice(0, -1);
    } else if (/\*[!?.,;:)"'»]*$/.test(w) && w.length > 1) {
      endMark = true;
      w = w.replace(/\*([!?.,;:)"'»]*)$/, '$1');
    }
    if (w === '*') {
      marked = !marked;
      continue;
    }
    if (startMark) marked = true;
    words.push({ text: w, index: idx++, marked });
    if (endMark) marked = false;
  }
  return words;
}

export function plainText(text: string): string {
  return splitWords(text)
    .map((w) => w.text)
    .join(' ');
}

export interface ColorRules {
  base: string;
  highlight: string;
  wordColors: WordColors;
  /** Reglas automáticas para títulos ("TOP 5" y palabra clave). */
  auto?: { top: string; keyword: string } | null;
}

/** Color de cada palabra aplicando: color manual > marcado *...* > automático > base. */
export function resolveWordColors(words: Word[], rules: ColorRules): string[] {
  const colors = words.map(() => rules.base);
  if (rules.auto) {
    const up = words.map((w) => w.text.toUpperCase().replace(/[^\p{L}\p{N}#]/gu, ''));
    for (let i = 0; i < up.length; i++) {
      if (up[i] === 'TOP') {
        colors[i] = rules.auto.top;
        if (i + 1 < up.length && /^#?\d+$/.test(up[i + 1])) colors[i + 1] = rules.auto.top;
      } else if (/^TOP\d+$/.test(up[i])) colors[i] = rules.auto.top;
    }
    let kw = -1;
    for (let i = 0; i < up.length - 1; i++) {
      if (/(EST|MÁS|MAS|MEJORES|PEORES)$/.test(up[i]) && up[i].length > 3) {
        kw = i + 1;
        break;
      }
    }
    if (kw === -1) {
      for (let i = up.length - 1; i >= 0; i--) {
        if (up[i].length > 2 && colors[i] === rules.base && !/^\d+$/.test(up[i])) {
          kw = i;
          break;
        }
      }
    }
    if (kw >= 0 && colors[kw] === rules.base && words.length > 2) colors[kw] = rules.auto.keyword;
  }
  words.forEach((w, i) => {
    if (w.marked) colors[i] = rules.highlight;
    const manual = rules.wordColors[String(w.index)];
    if (manual) colors[i] = manual;
  });
  return colors;
}

export interface Run {
  text: string;
  color: string;
}
export interface LaidLine {
  runs: Run[];
  width: number;
}
export interface TextBlockLayout {
  lines: LaidLine[];
  fontSize: number;
  lineHeightPx: number;
  width: number;
  height: number;
  font: string;
  fits: boolean;
}

export interface FitOptions {
  family: string;
  weight: number;
  maxFontSize: number;
  minFontSize: number;
  maxWidth: number;
  maxHeight: number;
  maxLines: number;
  lineHeight: number;
  letterSpacing: number;
  uppercase: boolean;
}

function setLetterSpacing(ctx: Ctx2D, px: number) {
  const c = ctx as Ctx2D & { letterSpacing?: string };
  if ('letterSpacing' in c) c.letterSpacing = `${px}px`;
}

export function supportsLetterSpacing(ctx: Ctx2D): boolean {
  return 'letterSpacing' in ctx;
}

/** Ajuste de líneas por palabras con medición real del lienzo. */
function wrap(ctx: Ctx2D, words: Word[], colors: string[], maxWidth: number, uppercase: boolean): LaidLine[] {
  const space = ctx.measureText(' ').width;
  const lines: LaidLine[] = [];
  let cur: LaidLine = { runs: [], width: 0 };
  words.forEach((w, i) => {
    const text = uppercase ? w.text.toLocaleUpperCase() : w.text;
    const ww = ctx.measureText(text).width;
    const extra = cur.runs.length ? space : 0;
    if (cur.runs.length && cur.width + extra + ww > maxWidth) {
      lines.push(cur);
      cur = { runs: [], width: 0 };
    }
    if (cur.runs.length) {
      cur.runs.push({ text: ' ', color: colors[i] });
      cur.width += space;
    }
    cur.runs.push({ text, color: colors[i] });
    cur.width += ww;
  });
  if (cur.runs.length) lines.push(cur);
  return lines;
}

/** Busca el mayor tamaño de fuente que cabe en la caja (ancho, alto y número de líneas). */
export function fitText(ctx: Ctx2D, words: Word[], colors: string[], o: FitOptions): TextBlockLayout {
  let size = o.maxFontSize;
  let best: TextBlockLayout | null = null;
  for (let iter = 0; iter < 40; iter++) {
    const font = canvasFont(o.family, o.weight, size);
    ctx.font = font;
    setLetterSpacing(ctx, o.letterSpacing * size);
    const lines = wrap(ctx, words, colors, o.maxWidth, o.uppercase);
    const lineHeightPx = size * o.lineHeight;
    const width = Math.max(0, ...lines.map((l) => l.width));
    const height = lines.length * lineHeightPx;
    const fits = lines.length <= o.maxLines && width <= o.maxWidth + 0.5 && height <= o.maxHeight + 0.5;
    best = { lines, fontSize: size, lineHeightPx, width, height, font, fits };
    if (fits || size <= o.minFontSize) break;
    size = Math.max(o.minFontSize, size * 0.93);
  }
  setLetterSpacing(ctx, 0);
  return best!;
}

export interface DrawTextOptions {
  strokeColor: string;
  strokeWidth: number; // px
  shadow: { color: string; blur: number; offsetY: number } | null;
  letterSpacing: number; // px
  /** Si se indica, solo se dibujan los primeros N grafemas (efecto máquina de escribir). */
  maxGraphemes?: number;
  /** Color que sustituye al de todos los fragmentos (animaciones de color). */
  overrideColor?: string;
  overrideAlpha?: number;
}

interface Piece {
  text: string;
  color: string;
  emoji: boolean;
  x: number;
}

function piecesForLine(ctx: Ctx2D, line: LaidLine, maxGraphemes: number | undefined, consumed: { n: number }): Piece[] {
  const pieces: Piece[] = [];
  let x = 0;
  for (const run of line.runs) {
    let buf = '';
    let bufEmoji = false;
    const flush = () => {
      if (!buf) return;
      pieces.push({ text: buf, color: run.color, emoji: bufEmoji, x });
      x += ctx.measureText(buf).width;
      buf = '';
    };
    for (const g of graphemes(run.text)) {
      if (maxGraphemes !== undefined && consumed.n >= maxGraphemes) break;
      consumed.n++;
      const e = isEmojiGrapheme(g);
      if (buf && e !== bufEmoji) flush();
      bufEmoji = e;
      buf += g;
    }
    flush();
  }
  return pieces;
}

/**
 * Dibuja una línea con contorno grueso (solo en texto, nunca alrededor de emojis a color),
 * sombra y colores por fragmento. `x` es el borde izquierdo y `y` la línea base alfabética.
 */
export function drawRichLine(ctx: Ctx2D, line: LaidLine, x: number, y: number, o: DrawTextOptions, consumed = { n: 0 }) {
  setLetterSpacing(ctx, o.letterSpacing);
  const pieces = piecesForLine(ctx, line, o.maxGraphemes, consumed);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (o.strokeWidth > 0) {
    ctx.save();
    if (o.shadow) {
      ctx.shadowColor = o.shadow.color;
      ctx.shadowBlur = o.shadow.blur;
      ctx.shadowOffsetY = o.shadow.offsetY;
    }
    ctx.strokeStyle = o.strokeColor;
    ctx.lineWidth = o.strokeWidth;
    for (const p of pieces) if (!p.emoji) ctx.strokeText(p.text, x + p.x, y);
    ctx.restore();
  } else if (o.shadow) {
    ctx.save();
    ctx.shadowColor = o.shadow.color;
    ctx.shadowBlur = o.shadow.blur;
    ctx.shadowOffsetY = o.shadow.offsetY;
    for (const p of pieces) {
      ctx.fillStyle = o.overrideColor ?? p.color;
      ctx.fillText(p.text, x + p.x, y);
    }
    ctx.restore();
  }
  for (const p of pieces) {
    ctx.fillStyle = p.emoji ? '#000' : (o.overrideColor ?? p.color);
    ctx.fillText(p.text, x + p.x, y);
  }
  if (o.overrideAlpha && o.overrideAlpha > 0) {
    ctx.save();
    ctx.globalAlpha *= o.overrideAlpha;
    ctx.fillStyle = '#ffffff';
    for (const p of pieces) if (!p.emoji) ctx.fillText(p.text, x + p.x, y);
    ctx.restore();
  }
  setLetterSpacing(ctx, 0);
}

export function countGraphemes(lines: LaidLine[]): number {
  let n = 0;
  for (const l of lines) for (const r of l.runs) n += graphemes(r.text).length;
  return n;
}
