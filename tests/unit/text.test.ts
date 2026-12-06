import { describe, expect, it } from 'vitest';
import { graphemes, isEmojiGrapheme, plainText, splitWords, resolveWordColors } from '@/graphics/text';

describe('texto', () => {
  it('segmenta grafemas con emojis compuestos', () => {
    expect(graphemes('a👨‍👩‍👧b')).toEqual(['a', '👨‍👩‍👧', 'b']);
    expect(graphemes('🇪🇸😂')).toHaveLength(2);
    expect(isEmojiGrapheme('😂')).toBe(true);
    expect(isEmojiGrapheme('A')).toBe(false);
  });

  it('reconoce el marcado *destacado* (también de varias palabras)', () => {
    const w = splitWords('This cat deserves an *Oscar*! 😂');
    expect(w.find((x) => x.text.startsWith('Oscar'))?.marked).toBe(true);
    expect(w.find((x) => x.text === 'cat')?.marked).toBe(false);
    const multi = splitWords('el *gato más* rápido');
    expect(multi.filter((x) => x.marked).map((x) => x.text)).toEqual(['gato', 'más']);
    expect(plainText('el *gato* rápido')).toBe('el gato rápido');
  });

  it('colorea TOP N y la palabra clave automáticamente', () => {
    const words = splitWords('TOP 5 FUNNIEST CAT MOMENTS');
    const colors = resolveWordColors(words, { base: '#fff', highlight: '#f0f', wordColors: {}, auto: { top: '#0f0', keyword: '#ff0' } });
    expect(colors[0]).toBe('#0f0');
    expect(colors[1]).toBe('#0f0');
    expect(colors).toContain('#ff0');
  });
});
