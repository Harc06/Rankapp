import type { AnimationSettings, Easing } from '@/types/project';

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function ease(kind: Easing, t: number): number {
  const x = clamp01(t);
  switch (kind) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'elastic': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
  }
}

export function bounceOut(t: number): number {
  const x = clamp01(t);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x - 1.5 / d1) * (x - 1.5 / d1) + 0.75;
  if (x < 2.5 / d1) return n1 * (x - 2.25 / d1) * (x - 2.25 / d1) + 0.9375;
  return n1 * (x - 2.625 / d1) * (x - 2.625 / d1) + 0.984375;
}

export interface AnimFrame {
  alpha: number;
  scale: number;
  dx: number; // fracción del ancho del lienzo
  dy: number; // fracción de la altura del lienzo
  /** 0..1 de grafemas visibles (máquina de escribir). */
  reveal: number;
  /** Mezcla hacia el color de resaltado (0..1). */
  colorMix: number;
  /** Brillo blanco superpuesto (0..1). */
  flash: number;
  /** Progreso del marcador de resaltado (0..1) y su opacidad. */
  marker: number;
  markerAlpha: number;
}

export const IDENTITY_FRAME: AnimFrame = { alpha: 1, scale: 1, dx: 0, dy: 0, reveal: 1, colorMix: 0, flash: 0, marker: 0, markerAlpha: 0 };

/** Calcula el estado de animación de un elemento a partir de la edad (segundos desde su aparición). */
export function animationFrame(a: AnimationSettings, age: number): AnimFrame {
  if (a.type === 'none' || a.duration <= 0 || age >= a.duration + 0.6 || !Number.isFinite(age)) return IDENTITY_FRAME;
  const p = clamp01(age / a.duration);
  const e = ease(a.easing, p);
  const k = a.intensity;
  const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[a.direction];
  const f: AnimFrame = { ...IDENTITY_FRAME };
  switch (a.type) {
    case 'fade':
      f.alpha = e;
      break;
    case 'pop':
      f.scale = 0.35 + 0.65 * e;
      f.alpha = clamp01(p * 3);
      if (k !== 1) f.scale = 1 - (1 - f.scale) * k;
      break;
    case 'bounce':
      f.dy = -(1 - bounceOut(p)) * 0.04 * k;
      f.alpha = clamp01(p * 4);
      break;
    case 'slide':
      f.dx = dir[0] * (1 - e) * 0.35 * k;
      f.dy = dir[1] * (1 - e) * 0.1 * k;
      f.alpha = clamp01(p * 2);
      break;
    case 'zoom':
      f.scale = 1 + (1 - e) * 1.2 * k;
      f.alpha = e;
      break;
    case 'typewriter':
      f.reveal = p;
      break;
    case 'highlight': {
      f.marker = clamp01(p * 1.6);
      const tail = clamp01((age - a.duration) / 0.6);
      f.markerAlpha = 0.85 * (1 - tail);
      break;
    }
    case 'flash':
      f.flash = (1 - p) * clamp01(k);
      break;
    case 'colorShift':
      f.colorMix = 1 - e;
      break;
  }
  return f;
}

/** Interpolación de colores hexadecimales (#rgb / #rrggbb). Si no es hex devuelve el destino. */
export function mixColor(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return t < 0.5 ? from : to;
  const m = (i: number) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

function parseHex(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
