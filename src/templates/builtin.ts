import { PROJECT_SCHEMA_VERSION, type RankingStyle, type Template } from '@/types/project';
import { defaultAudio, defaultExport, defaultStyle, defaultTiming } from '@/core/defaults';

type StylePatch = {
  [K in keyof RankingStyle]?: Partial<RankingStyle[K]>;
};

function patchStyle(patch: StylePatch): RankingStyle {
  const base = defaultStyle();
  return {
    canvasBg: patch.canvasBg ?? base.canvasBg,
    emojiFont: base.emojiFont,
    title: { ...base.title, ...patch.title },
    subtitle: { ...base.subtitle, ...patch.subtitle },
    numbers: { ...base.numbers, ...patch.numbers },
    names: { ...base.names, ...patch.names },
    videoArea: { ...base.videoArea, ...patch.videoArea },
  } as RankingStyle;
}

function tpl(id: string, name: string, description: string, style: RankingStyle, extra: Partial<Template> = {}): Template {
  return {
    version: PROJECT_SCHEMA_VERSION,
    id,
    name,
    description,
    builtin: true,
    favorite: false,
    style,
    timing: defaultTiming(),
    audio: defaultAudio(),
    export: defaultExport(),
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  };
}

export const DEFAULT_TEMPLATE_ID = 'viral-classic';

export function builtinTemplates(): Template[] {
  const base = defaultStyle();
  return [
    tpl('viral-classic', 'Viral clásico', 'Encabezado negro, números de colores y nombres blancos con contorno grueso.', base),
    tpl(
      'animals',
      'Animales',
      'Colores llamativos y tipografía redondeada ideal para mascotas.',
      patchStyle({
        title: { fontFamily: 'Poppins ExtraBold', fontWeight: 800, topColor: '#4dff7a', keywordColor: '#ffb703', size: 0.095 },
        numbers: { fontFamily: 'Poppins ExtraBold', fontWeight: 800, colors: ['#ff3b6b', '#ff9f1c', '#ffd23f', '#4cc9f0', '#ffffff'] },
        names: { fontFamily: 'Poppins ExtraBold', animation: { type: 'bounce', duration: 0.5, intensity: 1, direction: 'left', easing: 'back' } },
      }),
    ),
    tpl(
      'gaming',
      'Gaming',
      'Estética neón con brillo en la posición actual.',
      patchStyle({
        canvasBg: '#05010d',
        title: { fontFamily: 'Archivo Black', headerBg: '#05010d', topColor: '#00f5ff', keywordColor: '#ff00e5', color: '#ffffff', shadow: { enabled: true, color: '#7b2cff', blur: 0.25, offsetY: 0 } },
        numbers: { fontFamily: 'Archivo Black', colors: ['#ff00e5', '#00f5ff', '#9dff00', '#ffe600', '#ffffff'], highlight: 'glow', highlightColor: '#00f5ff' },
        names: { fontFamily: 'Archivo Black', fontWeight: 400, highlightColor: '#00f5ff', animation: { type: 'slide', duration: 0.35, intensity: 1, direction: 'left', easing: 'easeOut' } },
        videoArea: { background: '#05010d' },
      }),
    ),
    tpl(
      'sports',
      'Deportes',
      'Tipografía condensada y fuerte.',
      patchStyle({
        title: { fontFamily: 'Bebas Neue', size: 0.13, topColor: '#ffcc00', keywordColor: '#00d26a' },
        numbers: { fontFamily: 'Bebas Neue', size: 0.1, colors: ['#ffcc00', '#c0c0c0', '#cd7f32', '#ffffff', '#ffffff'], format: 'hash' },
        names: { fontFamily: 'Barlow Condensed', fontWeight: 800, size: 0.6, uppercase: true },
      }),
    ),
    tpl(
      'minimal',
      'Minimalista',
      'Diseño limpio, sin contornos pesados.',
      patchStyle({
        title: { fontFamily: 'Inter Black', fontWeight: 900, strokeWidth: 0, size: 0.085, topColor: '#ffffff', keywordColor: '#ffffff', autoHighlight: false, shadow: { enabled: false, color: '#000', blur: 0, offsetY: 0 } },
        numbers: { fontFamily: 'Inter Black', fontWeight: 900, strokeWidth: 0.06, colors: ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], format: 'plain', size: 0.07 },
        names: { fontFamily: 'Inter Black', fontWeight: 900, strokeWidth: 0.08, size: 0.5, animation: { type: 'fade', duration: 0.4, intensity: 1, direction: 'left', easing: 'easeOut' } },
      }),
    ),
    tpl(
      'curiosities',
      'Curiosidades',
      'Estética informativa con fondo para los nombres.',
      patchStyle({
        title: { fontFamily: 'Montserrat ExtraBold', fontWeight: 800, size: 0.085, topColor: '#4cc9f0', keywordColor: '#ffd166' },
        numbers: { fontFamily: 'Montserrat ExtraBold', fontWeight: 800, colors: ['#4cc9f0', '#4cc9f0', '#4cc9f0', '#4cc9f0', '#4cc9f0'], format: 'hash' },
        names: { background: 'rgba(0,0,0,0.55)', strokeWidth: 0.08, animation: { type: 'typewriter', duration: 0.6, intensity: 1, direction: 'left', easing: 'linear' } },
      }),
    ),
    tpl(
      'funny-moments',
      'Funny moments',
      'Estilo humorístico con rebote y colores cálidos.',
      patchStyle({
        title: { fontFamily: 'Archivo Black', topColor: '#3dff4f', keywordColor: '#ff5ec4' },
        numbers: { fontFamily: 'Archivo Black', colors: ['#ff2b2b', '#ff8a00', '#ffd60a', '#c9ced6', '#ffffff'], highlight: 'scale' },
        names: { animation: { type: 'bounce', duration: 0.5, intensity: 1.2, direction: 'left', easing: 'back' } },
      }),
    ),
    tpl(
      'premium-dark',
      'Premium dark',
      'Negro, blanco y dorado.',
      patchStyle({
        title: { fontFamily: 'Montserrat ExtraBold', fontWeight: 800, size: 0.08, topColor: '#d4af37', keywordColor: '#d4af37', strokeWidth: 0.04 },
        numbers: { fontFamily: 'Montserrat ExtraBold', fontWeight: 800, colors: ['#d4af37', '#e5e4e2', '#cd7f32', '#ffffff', '#ffffff'], strokeWidth: 0.08 },
        names: { fontFamily: 'Montserrat ExtraBold', highlightColor: '#d4af37', strokeWidth: 0.1, animation: { type: 'fade', duration: 0.5, intensity: 1, direction: 'left', easing: 'easeInOut' } },
      }),
    ),
    tpl(
      'red-ranking',
      'Ranking rojo',
      'Alto contraste rojo y blanco.',
      patchStyle({
        title: { headerBg: '#c1121f', topColor: '#ffffff', keywordColor: '#ffd60a', strokeColor: '#000000' },
        numbers: { colors: ['#ff1f1f', '#ff1f1f', '#ff1f1f', '#ff1f1f', '#ff1f1f'], highlight: 'pulse' },
      }),
    ),
    tpl(
      'retro',
      'Ranking retro',
      'Colores vintage y tipografía condensada.',
      patchStyle({
        canvasBg: '#1d1a16',
        title: { fontFamily: 'Bebas Neue', headerBg: '#2b2620', color: '#f4e9d8', topColor: '#e76f51', keywordColor: '#e9c46a', size: 0.12 },
        numbers: { fontFamily: 'Bebas Neue', colors: ['#e76f51', '#f4a261', '#e9c46a', '#2a9d8f', '#f4e9d8'], strokeColor: '#1d1a16' },
        names: { fontFamily: 'Barlow Condensed', color: '#f4e9d8', strokeColor: '#1d1a16', highlightColor: '#e9c46a' },
        videoArea: { background: '#1d1a16' },
      }),
    ),
  ];
}
