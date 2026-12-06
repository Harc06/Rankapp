import {
  PROJECT_SCHEMA_VERSION,
  type AudioSettings,
  type Clip,
  type ExportSettings,
  type IntroOutro,
  type Project,
  type RankingStyle,
  type Template,
  type Timing,
} from '@/types/project';
import { uid } from '@/utils/id';

/** Colores clásicos de la referencia: 1 rojo, 2 naranja, 3 amarillo, 4 plata, 5 blanco. */
export const CLASSIC_NUMBER_COLORS = [
  '#ff2b2b',
  '#ff8a00',
  '#ffd60a',
  '#c9ced6',
  '#ffffff',
  '#ffffff',
  '#ffffff',
  '#ffffff',
  '#ffffff',
  '#ffffff',
];

export function defaultStyle(): RankingStyle {
  return {
    canvasBg: '#000000',
    emojiFont: 'system',
    title: {
      fontFamily: 'Anton',
      fontWeight: 400,
      size: 0.105,
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 0.1,
      shadow: { enabled: true, color: 'rgba(0,0,0,0.85)', blur: 0.08, offsetY: 0.05 },
      opacity: 1,
      align: 'center',
      lineHeight: 1.05,
      letterSpacing: 0.01,
      uppercase: true,
      maxLines: 3,
      headerHeight: 0.22,
      headerBg: '#000000',
      offsetY: 0,
      paddingX: 0.05,
      autoHighlight: true,
      topColor: '#3dff4f',
      keywordColor: '#ffd60a',
    },
    subtitle: {
      fontFamily: 'Montserrat ExtraBold',
      fontWeight: 800,
      size: 0.035,
      color: '#d8dde5',
      strokeColor: '#000000',
      strokeWidth: 0.08,
    },
    numbers: {
      fontFamily: 'Anton',
      fontWeight: 400,
      size: 0.1,
      colors: [...CLASSIC_NUMBER_COLORS],
      defaultColor: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 0.16,
      shadow: { enabled: true, color: 'rgba(0,0,0,0.8)', blur: 0.1, offsetY: 0.04 },
      opacity: 1,
      format: 'dot',
      x: 0.035,
      top: 0.27,
      bottom: 0.88,
      highlight: 'none',
      highlightColor: '#3dff4f',
    },
    names: {
      fontFamily: 'Montserrat ExtraBold',
      fontWeight: 800,
      size: 0.64,
      color: '#ffffff',
      highlightColor: '#ffd60a',
      strokeColor: '#000000',
      strokeWidth: 0.2,
      shadow: { enabled: true, color: 'rgba(0,0,0,0.85)', blur: 0.12, offsetY: 0.05 },
      background: null,
      gap: 0.018,
      marginRight: 0.04,
      maxLines: 2,
      uppercase: false,
      animation: { type: 'pop', duration: 0.35, intensity: 1, direction: 'left', easing: 'back' },
    },
    videoArea: { top: 0.22, bottom: 1, fit: 'cover', background: '#000000', gradient: null },
  };
}

export function defaultTiming(): Timing {
  return {
    revealMode: 'cumulative',
    revealDelay: { kind: 'seconds', value: 0.5 },
    order: 'descending',
    transition: 'cut',
    transitionDuration: 0.4,
  };
}

export function defaultAudio(): AudioSettings {
  return {
    masterVolume: 1,
    normalize: false,
    limiter: true,
    musicId: null,
    musicVolume: 0.35,
    musicFadeIn: 1,
    musicFadeOut: 2,
    ducking: true,
    pan: 0,
    clipFade: 0.03,
    sfx: {
      clipChange: { sound: null, volume: 0.8 },
      nameReveal: { sound: null, volume: 0.8 },
      finalReveal: { sound: null, volume: 1 },
      end: { sound: null, volume: 0.8 },
    },
  };
}

export function defaultExport(): ExportSettings {
  return {
    width: 1080,
    height: 1920,
    fps: 30,
    quality: 'high',
    bitrate: null,
    audioBitrate: 192_000,
    videoCodec: 'auto',
    engine: 'auto',
    hardware: 'no-preference',
  };
}

export function defaultIntro(text = 'Wait for number 1!'): IntroOutro {
  return { enabled: false, text, duration: 2, background: '#000000', textColor: '#ffffff', mediaId: null };
}

export function makeClip(position: number, partial: Partial<Clip> = {}): Clip {
  return {
    id: uid('clip'),
    position,
    name: '',
    nameColors: {},
    mediaId: null,
    originalName: '',
    trimStart: 0,
    trimEnd: null,
    volume: 1,
    muted: false,
    speed: 1,
    fit: null,
    transform: { x: 0, y: 0, scale: 1, rotation: 0 },
    rotate: 0,
    revealDelay: null,
    meta: null,
    ...partial,
  };
}

export function makeProject(template: Template, init: Partial<Project> = {}, count = 5): Project {
  const now = Date.now();
  const clips = init.clips ?? Array.from({ length: count }, (_, i) => makeClip(i + 1));
  return {
    version: PROJECT_SCHEMA_VERSION,
    id: uid('prj'),
    name: 'Nuevo ranking',
    title: `TOP ${clips.length}`,
    titleColors: {},
    subtitle: '',
    templateId: template.id,
    channelId: null,
    language: 'es',
    platform: 'all',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    style: structuredClone(template.style),
    timing: structuredClone(template.timing),
    audio: structuredClone(template.audio),
    export: structuredClone(template.export),
    intro: defaultIntro(),
    outro: defaultIntro('Follow for more!'),
    publish: {
      youtubeTitle: '',
      description: '',
      hashtags: '',
      facebookText: '',
      instagramText: '',
      category: '',
      credits: '',
    },
    outputFilename: '',
    thumbnail: null,
    ...init,
    clips,
  };
}
