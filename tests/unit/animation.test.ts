import { describe, expect, it } from 'vitest';
import { animationFrame, IDENTITY_FRAME } from '@/graphics/animation';
import type { AnimationSettings } from '@/types/project';
import { builtinTemplates } from '@/templates/builtin';
import { TemplateSchema } from '@/types/project';

const anim = (type: AnimationSettings['type']): AnimationSettings => ({ type, duration: 0.5, intensity: 1, direction: 'left', easing: 'easeOut' });

describe('animaciones de nombres nuevas', () => {
  it('terminan en el estado de reposo', () => {
    for (const t of ['drop', 'wipe', 'swing', 'glitch'] as const) {
      expect(animationFrame(anim(t), 5)).toEqual(IDENTITY_FRAME);
      const end = animationFrame(anim(t), 0.5);
      expect(end.alpha).toBeCloseTo(1);
      expect(end.dx).toBeCloseTo(0);
      expect(end.dy).toBeCloseTo(0);
      expect(end.rotate).toBeCloseTo(0);
      expect(end.wipe).toBeCloseTo(1);
    }
  });
  it('barrido empieza oculto y crece', () => {
    expect(animationFrame(anim('wipe'), 0).wipe).toBe(0);
    expect(animationFrame(anim('wipe'), 0.25).wipe).toBeGreaterThan(0);
  });
  it('caída empieza por encima', () => {
    expect(animationFrame(anim('drop'), 0.01).dy).toBeLessThan(0);
  });
  it('glitch es determinista (mismo resultado para la misma edad)', () => {
    expect(animationFrame(anim('glitch'), 0.123)).toEqual(animationFrame(anim('glitch'), 0.123));
  });
});

describe('plantillas incluidas', () => {
  it('todas validan con el esquema y tienen id único', () => {
    const t = builtinTemplates();
    expect(t.length).toBe(14);
    expect(new Set(t.map((x) => x.id)).size).toBe(t.length);
    for (const x of t) expect(TemplateSchema.safeParse(x).success, x.id).toBe(true);
  });
});
