/**
 * Fuente de emoji incluida (Noto Color Emoji, SIL OFL 1.1, vía @fontsource/noto-color-emoji).
 * Está dividida en subconjuntos por rango Unicode; solo se cargan los que contienen los emojis usados.
 */
import css from '@fontsource/noto-color-emoji/index.css?raw';
import { BUNDLED_EMOJI_FAMILY, type FontFileDescriptor } from './fonts';
import { graphemes, isEmojiGrapheme } from '@/graphics/text';
import type { Project } from '@/types/project';

const urls = import.meta.glob('/node_modules/@fontsource/noto-color-emoji/files/noto-color-emoji-*-400-normal.woff2', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

interface Subset {
  file: FontFileDescriptor;
  ranges: [number, number][];
}

function parseRanges(r: string): [number, number][] {
  return r.split(',').map((t) => {
    const [a, b] = t.trim().replace(/^U\+/i, '').split('-');
    const lo = parseInt(a, 16);
    return [lo, b ? parseInt(b, 16) : lo];
  });
}

export const EMOJI_SUBSETS: Subset[] = [];
for (const block of css.split('@font-face').slice(1)) {
  const file = /files\/(noto-color-emoji-[a-z0-9]+-400-normal\.woff2)/.exec(block)?.[1];
  const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
  if (!file || !range) continue;
  const key = Object.keys(urls).find((k) => k.endsWith('/' + file));
  if (!key) continue;
  // Peso 400: los navegadores eligen la cara más cercana para cualquier peso del texto.
  EMOJI_SUBSETS.push({ file: { family: BUNDLED_EMOJI_FAMILY, weight: 400, weightRange: '100 900', url: urls[key], unicodeRange: range.trim() }, ranges: parseRanges(range) });
}

/** Subconjuntos necesarios para los emojis presentes en los textos indicados. */
export function emojiFilesForTexts(texts: string[]): FontFileDescriptor[] {
  const cps = new Set<number>();
  for (const t of texts) for (const g of graphemes(t)) if (isEmojiGrapheme(g)) for (const ch of g) cps.add(ch.codePointAt(0)!);
  if (!cps.size) return [];
  return EMOJI_SUBSETS.filter((s) => [...cps].some((cp) => s.ranges.some(([a, b]) => cp >= a && cp <= b))).map((s) => s.file);
}

export function emojiFilesForProject(p: Project): FontFileDescriptor[] {
  if (p.style.emojiFont !== 'bundled') return [];
  return emojiFilesForTexts([p.title, p.subtitle, p.intro.text, p.outro.text, ...p.clips.map((c) => c.name)]);
}
