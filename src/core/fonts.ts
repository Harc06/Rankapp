/**
 * Fuentes de licencia abierta (SIL OFL 1.1) empaquetadas con la aplicación vía @fontsource.
 * Se sirven desde el mismo origen: nunca se depende de un CDN durante el renderizado.
 * Este módulo funciona tanto en el hilo principal como en Web Workers (usa `self.fonts`).
 */
import antonLatin from '@fontsource/anton/files/anton-latin-400-normal.woff2?url';
import antonExt from '@fontsource/anton/files/anton-latin-ext-400-normal.woff2?url';
import archivoLatin from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2?url';
import archivoExt from '@fontsource/archivo-black/files/archivo-black-latin-ext-400-normal.woff2?url';
import montLatin from '@fontsource/montserrat/files/montserrat-latin-800-normal.woff2?url';
import montExt from '@fontsource/montserrat/files/montserrat-latin-ext-800-normal.woff2?url';
import popLatin from '@fontsource/poppins/files/poppins-latin-800-normal.woff2?url';
import popExt from '@fontsource/poppins/files/poppins-latin-ext-800-normal.woff2?url';
import bebasLatin from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import bebasExt from '@fontsource/bebas-neue/files/bebas-neue-latin-ext-400-normal.woff2?url';
import barlowLatin from '@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2?url';
import barlowExt from '@fontsource/barlow-condensed/files/barlow-condensed-latin-ext-800-normal.woff2?url';
import interLatin from '@fontsource/inter/files/inter-latin-900-normal.woff2?url';
import interExt from '@fontsource/inter/files/inter-latin-ext-900-normal.woff2?url';

export interface FontFileDescriptor {
  family: string;
  weight: number;
  url: string;
  unicodeRange?: string;
  /** Rango de pesos (p. ej. «100 900») para evitar la negrita sintética. */
  weightRange?: string;
}

const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const LATIN_EXT =
  'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';

function pair(family: string, weight: number, latin: string, ext: string): FontFileDescriptor[] {
  return [
    { family, weight, url: latin, unicodeRange: LATIN },
    { family, weight, url: ext, unicodeRange: LATIN_EXT },
  ];
}

export const BUILTIN_FONT_FILES: FontFileDescriptor[] = [
  ...pair('Anton', 400, antonLatin, antonExt),
  ...pair('Archivo Black', 400, archivoLatin, archivoExt),
  ...pair('Montserrat ExtraBold', 800, montLatin, montExt),
  ...pair('Poppins ExtraBold', 800, popLatin, popExt),
  ...pair('Bebas Neue', 400, bebasLatin, bebasExt),
  ...pair('Barlow Condensed', 800, barlowLatin, barlowExt),
  ...pair('Inter Black', 900, interLatin, interExt),
];

export interface FontOption {
  family: string;
  weight: number;
  label: string;
  custom?: boolean;
}

export const BUILTIN_FONTS: FontOption[] = [
  { family: 'Anton', weight: 400, label: 'Anton' },
  { family: 'Archivo Black', weight: 400, label: 'Archivo Black' },
  { family: 'Montserrat ExtraBold', weight: 800, label: 'Montserrat ExtraBold' },
  { family: 'Poppins ExtraBold', weight: 800, label: 'Poppins ExtraBold' },
  { family: 'Bebas Neue', weight: 400, label: 'Bebas Neue' },
  { family: 'Barlow Condensed', weight: 800, label: 'Barlow Condensed' },
  { family: 'Inter Black', weight: 900, label: 'Inter Black' },
];

/** Pila de respaldo para emojis y glifos que la fuente principal no contiene. */
export const EMOJI_FALLBACK =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", "Segoe UI Symbol", sans-serif';

/** Familia interna para la fuente de emoji incluida (no colisiona con una «Noto Color Emoji» del sistema). */
export const BUNDLED_EMOJI_FAMILY = 'RS Noto Emoji';
let bundledEmoji = false;
/** Lo fija el compositor según el proyecto antes de medir o dibujar. */
export function setBundledEmoji(on: boolean) {
  bundledEmoji = on;
}

/** Aumenta cada vez que se registran fuentes nuevas: invalida las cachés de maquetación. */
let fontEpoch = 0;
export function getFontEpoch() {
  return fontEpoch;
}

export function fontStack(family: string): string {
  return `"${family}", ${bundledEmoji ? `"${BUNDLED_EMOJI_FAMILY}", ` : ''}${EMOJI_FALLBACK}`;
}

export function canvasFont(family: string, weight: number, sizePx: number): string {
  return `${weight} ${Math.max(1, Math.round(sizePx * 100) / 100)}px ${fontStack(family)}`;
}

type FontSetLike = { add(font: FontFace): void; check?(font: string, text?: string): boolean };

function getFontSet(): FontSetLike | null {
  const g = globalThis as unknown as { fonts?: FontSetLike; document?: { fonts?: FontSetLike } };
  return g.document?.fonts ?? g.fonts ?? null;
}

export function fontsSupportedInContext(): boolean {
  return typeof FontFace !== 'undefined' && getFontSet() !== null;
}

const loaded = new Map<string, Promise<void>>();

/**
 * Carga las fuentes indicadas en el contexto actual (documento o worker) y espera a que estén listas.
 * Se usa antes de exportar para garantizar que el MP4 contenga la tipografía correcta.
 */
export async function loadFontFiles(files: FontFileDescriptor[], baseUrl?: string): Promise<void> {
  const set = getFontSet();
  if (!set || typeof FontFace === 'undefined') throw new Error('Este contexto no permite cargar fuentes (FontFace).');
  await Promise.all(
    files.map((f) => {
      const url = baseUrl ? new URL(f.url, baseUrl).href : f.url;
      const key = `${f.family}|${f.weight}|${url}`;
      let p = loaded.get(key);
      if (!p) {
        const face = new FontFace(f.family, `url(${JSON.stringify(url)})`, {
          weight: f.weightRange ?? String(f.weight),
          style: 'normal',
          ...(f.unicodeRange ? { unicodeRange: f.unicodeRange } : {}),
        });
        p = face.load().then((ff) => {
          set.add(ff);
          fontEpoch++;
        });
        p.catch(() => loaded.delete(key));
        loaded.set(key, p);
      }
      return p;
    }),
  );
}

/** Carga fuentes desde datos binarios (fuentes personalizadas importadas por el usuario). */
export async function loadFontData(family: string, weight: number, data: ArrayBuffer): Promise<void> {
  const set = getFontSet();
  if (!set) throw new Error('Este contexto no permite cargar fuentes.');
  const face = new FontFace(family, data, { weight: String(weight) });
  await face.load();
  set.add(face);
  fontEpoch++;
}

export function filesForFamilies(families: Iterable<string>): FontFileDescriptor[] {
  const wanted = new Set(families);
  return BUILTIN_FONT_FILES.filter((f) => wanted.has(f.family));
}
