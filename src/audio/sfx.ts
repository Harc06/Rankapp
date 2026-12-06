/**
 * Biblioteca de efectos de sonido ORIGINALES sintetizados de forma procedural (sin muestras de terceros,
 * sin problemas de licencia). Se generan como PCM Float32 estéreo a la frecuencia solicitada.
 */
export const BUILTIN_SFX = [
  { id: 'builtin:pop', label: 'Pop' },
  { id: 'builtin:click', label: 'Click' },
  { id: 'builtin:ding', label: 'Ding' },
  { id: 'builtin:whoosh', label: 'Whoosh' },
  { id: 'builtin:impact', label: 'Impacto suave' },
  { id: 'builtin:reveal', label: 'Revelación' },
  { id: 'builtin:drumroll', label: 'Redoble' },
] as const;

export type StereoBuffer = [Float32Array, Float32Array];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296 - 0.5;
  };
}

export function synthesizeSfx(id: string, rate: number): StereoBuffer | null {
  const name = id.replace(/^builtin:/, '');
  const make = (sec: number) => new Float32Array(Math.round(sec * rate));
  const noise = rng(1234);
  let L: Float32Array;
  switch (name) {
    case 'pop': {
      L = make(0.18);
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        const f = 900 * Math.exp(-t * 30) + 180;
        L[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 28) * 0.8;
      }
      break;
    }
    case 'click': {
      L = make(0.05);
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        L[i] = (noise() * 0.6 + Math.sin(2 * Math.PI * 2400 * t) * 0.4) * Math.exp(-t * 160);
      }
      break;
    }
    case 'ding': {
      L = make(1.2);
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 4) * Math.min(1, t * 400);
        L[i] = (Math.sin(2 * Math.PI * 1318.5 * t) * 0.5 + Math.sin(2 * Math.PI * 2637 * t) * 0.2 + Math.sin(2 * Math.PI * 3951 * t) * 0.08) * env;
      }
      break;
    }
    case 'whoosh': {
      L = make(0.6);
      let lp = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        const p = t / 0.6;
        const env = Math.sin(Math.PI * p) ** 2;
        const cutoff = 0.02 + 0.25 * Math.sin(Math.PI * p);
        lp += (noise() - lp) * cutoff;
        L[i] = lp * env * 2.2;
      }
      break;
    }
    case 'impact': {
      L = make(0.7);
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        const f = 120 * Math.exp(-t * 6) + 40;
        L[i] = (Math.sin(2 * Math.PI * f * t) * 0.9 + noise() * 0.25 * Math.exp(-t * 40)) * Math.exp(-t * 7);
      }
      break;
    }
    case 'reveal': {
      L = make(1.0);
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        let v = 0;
        notes.forEach((f, k) => {
          const st = k * 0.07;
          if (t >= st) v += Math.sin(2 * Math.PI * f * (t - st)) * Math.exp(-(t - st) * 3.5) * 0.22;
        });
        L[i] = v;
      }
      break;
    }
    case 'drumroll': {
      L = make(1.6);
      let lp = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / rate;
        const hitRate = 18 + t * 10;
        const ph = (t * hitRate) % 1;
        lp += (noise() - lp) * 0.35;
        const crescendo = 0.3 + 0.7 * (t / 1.6);
        L[i] = lp * Math.exp(-ph * 12) * crescendo * 1.6;
      }
      break;
    }
    default:
      return null;
  }
  return [L, L.slice()];
}
