import { z } from 'zod';

/** Versión del formato de proyecto/plantilla. Incrementar con migraciones en storage/migrations.ts. */
export const PROJECT_SCHEMA_VERSION = 1;

export const ShadowSchema = z.object({
  enabled: z.boolean(),
  color: z.string(),
  /** Desenfoque relativo al tamaño de fuente (0..1). */
  blur: z.number().min(0).max(2),
  /** Desplazamiento vertical relativo al tamaño de fuente. */
  offsetY: z.number().min(-1).max(1),
});
export type Shadow = z.infer<typeof ShadowSchema>;

export const EasingSchema = z.enum(['linear', 'easeOut', 'easeIn', 'easeInOut', 'back', 'elastic']);
export type Easing = z.infer<typeof EasingSchema>;

export const NameAnimationSchema = z.enum([
  'none',
  'fade',
  'pop',
  'bounce',
  'slide',
  'zoom',
  'typewriter',
  'highlight',
  'flash',
  'colorShift',
  'drop',
  'wipe',
  'swing',
  'glitch',
]);
export type NameAnimation = z.infer<typeof NameAnimationSchema>;

export const AnimationSettingsSchema = z.object({
  type: NameAnimationSchema,
  duration: z.number().min(0).max(5),
  intensity: z.number().min(0).max(2),
  direction: z.enum(['left', 'right', 'up', 'down']),
  easing: EasingSchema,
});
export type AnimationSettings = z.infer<typeof AnimationSettingsSchema>;

/** Colores por palabra: índice de palabra → color CSS. */
export const WordColorsSchema = z.record(z.string(), z.string());
export type WordColors = z.infer<typeof WordColorsSchema>;

export const TextAlignSchema = z.enum(['left', 'center', 'right']);

export const TitleStyleSchema = z.object({
  fontFamily: z.string(),
  fontWeight: z.number().int().min(100).max(900),
  /** Tamaño máximo como fracción del ancho del lienzo. El ajuste automático puede reducirlo. */
  size: z.number().min(0.02).max(0.3),
  color: z.string(),
  strokeColor: z.string(),
  /** Grosor del contorno relativo al tamaño de fuente. */
  strokeWidth: z.number().min(0).max(0.5),
  shadow: ShadowSchema,
  opacity: z.number().min(0).max(1),
  align: TextAlignSchema,
  lineHeight: z.number().min(0.7).max(2),
  letterSpacing: z.number().min(-0.2).max(0.5),
  uppercase: z.boolean(),
  maxLines: z.number().int().min(1).max(5),
  /** Altura del encabezado como fracción de la altura del lienzo. */
  headerHeight: z.number().min(0).max(0.6),
  headerBg: z.string(),
  /** Desplazamiento vertical del bloque de título (fracción de la altura). */
  offsetY: z.number().min(-0.5).max(0.5),
  /** Margen horizontal (fracción del ancho). */
  paddingX: z.number().min(0).max(0.3),
  autoHighlight: z.boolean(),
  /** Color automático para "TOP N" cuando autoHighlight está activo. */
  topColor: z.string(),
  /** Color para la palabra clave (última palabra significativa) cuando autoHighlight está activo. */
  keywordColor: z.string(),
});
export type TitleStyle = z.infer<typeof TitleStyleSchema>;

export const SubtitleStyleSchema = z.object({
  fontFamily: z.string(),
  fontWeight: z.number().int(),
  size: z.number().min(0.01).max(0.15),
  color: z.string(),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0).max(0.5),
});
export type SubtitleStyle = z.infer<typeof SubtitleStyleSchema>;

export const NumberFormatSchema = z.enum(['dot', 'hash', 'top', 'plain', 'paren', 'medal']);
export type NumberFormat = z.infer<typeof NumberFormatSchema>;

export const HighlightModeSchema = z.enum(['none', 'glow', 'scale', 'color', 'background', 'pulse']);
export type HighlightMode = z.infer<typeof HighlightModeSchema>;

export const NumberStyleSchema = z.object({
  fontFamily: z.string(),
  fontWeight: z.number().int(),
  size: z.number().min(0.02).max(0.25),
  /** Colores por posición: índice 0 = posición 1. */
  colors: z.array(z.string()),
  defaultColor: z.string(),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0).max(0.5),
  shadow: ShadowSchema,
  opacity: z.number().min(0).max(1),
  format: NumberFormatSchema,
  /** Posición horizontal (fracción del ancho). */
  x: z.number().min(0).max(1),
  /** Inicio/fin verticales de la columna dentro del área de video (fracción de la altura del lienzo). */
  top: z.number().min(0).max(1),
  bottom: z.number().min(0).max(1),
  highlight: HighlightModeSchema,
  highlightColor: z.string(),
});
export type NumberStyle = z.infer<typeof NumberStyleSchema>;

export const NameStyleSchema = z.object({
  fontFamily: z.string(),
  fontWeight: z.number().int(),
  /** Tamaño relativo al tamaño del número. */
  size: z.number().min(0.1).max(1.5),
  color: z.string(),
  highlightColor: z.string(),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0).max(0.5),
  shadow: ShadowSchema,
  background: z.string().nullable(),
  /** Separación entre número y nombre (fracción del ancho). */
  gap: z.number().min(0).max(0.2),
  /** Margen derecho (fracción del ancho). */
  marginRight: z.number().min(0).max(0.3),
  maxLines: z.number().int().min(1).max(3),
  uppercase: z.boolean(),
  animation: AnimationSettingsSchema,
});
export type NameStyle = z.infer<typeof NameStyleSchema>;

export const FitModeSchema = z.enum(['cover', 'contain', 'blur', 'black', 'color']);
export type FitMode = z.infer<typeof FitModeSchema>;

export const VideoAreaSchema = z.object({
  /** Borde superior del área de video (fracción). Normalmente coincide con la altura del encabezado. */
  top: z.number().min(0).max(0.9),
  bottom: z.number().min(0.1).max(1),
  fit: FitModeSchema,
  background: z.string(),
  /** Color o degradado de fondo personalizado (CSS lineal simple: "#a,#b"). */
  gradient: z.string().nullable(),
});
export type VideoArea = z.infer<typeof VideoAreaSchema>;

export const RankingStyleSchema = z.object({
  canvasBg: z.string(),
  title: TitleStyleSchema,
  subtitle: SubtitleStyleSchema,
  numbers: NumberStyleSchema,
  names: NameStyleSchema,
  videoArea: VideoAreaSchema,
  /** «bundled»: usa la fuente Noto Color Emoji incluida (mismo resultado en todos los dispositivos). */
  emojiFont: z.enum(['system', 'bundled']).default('system'),
});
export type RankingStyle = z.infer<typeof RankingStyleSchema>;

export const RevealModeSchema = z.enum(['cumulative', 'individual', 'atEnd', 'all']);
export type RevealMode = z.infer<typeof RevealModeSchema>;

export const RevealDelaySchema = z.object({
  kind: z.enum(['seconds', 'percent', 'beforeEnd']),
  value: z.number().min(0),
});
export type RevealDelay = z.infer<typeof RevealDelaySchema>;

export const TransitionTypeSchema = z.enum(['cut', 'fade', 'flash', 'zoom', 'slide', 'blur', 'crossfade']);
export type TransitionType = z.infer<typeof TransitionTypeSchema>;

export const TimingSchema = z.object({
  revealMode: RevealModeSchema,
  revealDelay: RevealDelaySchema,
  /** descending = 5→1 (por defecto). ascending = 1→5. */
  order: z.enum(['descending', 'ascending']),
  transition: TransitionTypeSchema,
  transitionDuration: z.number().min(0).max(2),
});
export type Timing = z.infer<typeof TimingSchema>;

export const ClipTransformSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number().min(0.1).max(10),
  rotation: z.number(),
});
export type ClipTransform = z.infer<typeof ClipTransformSchema>;

export const MediaMetaSchema = z.object({
  duration: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),
  fps: z.number().nullable(),
  videoCodec: z.string().nullable(),
  audioCodec: z.string().nullable(),
  hasVideo: z.boolean(),
  hasAudio: z.boolean(),
  audioChannels: z.number().nullable(),
  sampleRate: z.number().nullable(),
  size: z.number(),
  mimeType: z.string(),
  hdr: z.boolean(),
  canDecodeVideo: z.boolean(),
  canDecodeAudio: z.boolean(),
});
export type MediaMeta = z.infer<typeof MediaMetaSchema>;

export const ClipSchema = z.object({
  id: z.string(),
  /** Posición en el ranking (1 = el mejor, se reproduce al final). */
  position: z.number().int().min(1),
  name: z.string(),
  nameColors: WordColorsSchema,
  /** Referencia al archivo en la biblioteca local (MediaAsset.id). null = falta asociar. */
  mediaId: z.string().nullable(),
  originalName: z.string(),
  trimStart: z.number().min(0),
  /** null = hasta el final del clip. */
  trimEnd: z.number().nullable(),
  volume: z.number().min(0).max(4),
  muted: z.boolean(),
  speed: z.number().min(0.25).max(4),
  fit: FitModeSchema.nullable(),
  transform: ClipTransformSchema,
  /** Rotación adicional manual en grados (múltiplos de 90). */
  rotate: z.number(),
  revealDelay: RevealDelaySchema.nullable(),
  meta: MediaMetaSchema.nullable(),
});
export type Clip = z.infer<typeof ClipSchema>;

export const SfxSlotSchema = z.object({
  sound: z.string().nullable(),
  volume: z.number().min(0).max(2),
});
export type SfxSlot = z.infer<typeof SfxSlotSchema>;

export const AudioSettingsSchema = z.object({
  masterVolume: z.number().min(0).max(4),
  normalize: z.boolean(),
  limiter: z.boolean(),
  musicId: z.string().nullable(),
  musicVolume: z.number().min(0).max(2),
  musicFadeIn: z.number().min(0).max(10),
  musicFadeOut: z.number().min(0).max(10),
  ducking: z.boolean(),
  /** Balance estéreo global (-1 izquierda, 1 derecha). */
  pan: z.number().min(-1).max(1),
  clipFade: z.number().min(0).max(2),
  sfx: z.object({
    clipChange: SfxSlotSchema,
    nameReveal: SfxSlotSchema,
    finalReveal: SfxSlotSchema,
    end: SfxSlotSchema,
  }),
});
export type AudioSettings = z.infer<typeof AudioSettingsSchema>;

export const QualityPresetSchema = z.enum(['fast', 'standard', 'high', 'max', 'custom']);
export type QualityPreset = z.infer<typeof QualityPresetSchema>;

export const VideoCodecChoiceSchema = z.enum(['auto', 'avc', 'hevc', 'vp9', 'av1']);
export const EngineChoiceSchema = z.enum(['auto', 'webcodecs', 'mediarecorder']);
export const HardwarePrefSchema = z.enum(['no-preference', 'prefer-hardware', 'prefer-software']);

export const ExportSettingsSchema = z.object({
  width: z.number().int().min(144).max(4096),
  height: z.number().int().min(144).max(4096),
  fps: z.number().int().min(12).max(60),
  quality: QualityPresetSchema,
  /** Bitrate en bps para el modo personalizado. */
  bitrate: z.number().nullable(),
  audioBitrate: z.number(),
  videoCodec: VideoCodecChoiceSchema,
  engine: EngineChoiceSchema,
  hardware: HardwarePrefSchema,
});
export type ExportSettings = z.infer<typeof ExportSettingsSchema>;

export const IntroOutroSchema = z.object({
  enabled: z.boolean(),
  text: z.string(),
  duration: z.number().min(0.5).max(15),
  background: z.string(),
  textColor: z.string(),
  mediaId: z.string().nullable(),
});
export type IntroOutro = z.infer<typeof IntroOutroSchema>;

export const PublishMetaSchema = z.object({
  youtubeTitle: z.string(),
  description: z.string(),
  hashtags: z.string(),
  facebookText: z.string(),
  instagramText: z.string(),
  category: z.string(),
  credits: z.string(),
});
export type PublishMeta = z.infer<typeof PublishMetaSchema>;

export const PlatformSchema = z.enum(['youtube', 'tiktok', 'instagram', 'facebook', 'all']);

export const ProjectSchema = z.object({
  version: z.literal(PROJECT_SCHEMA_VERSION),
  id: z.string(),
  name: z.string(),
  title: z.string(),
  titleColors: WordColorsSchema,
  subtitle: z.string(),
  templateId: z.string(),
  channelId: z.string().nullable(),
  language: z.string(),
  platform: PlatformSchema,
  status: z.enum(['draft', 'ready', 'queued', 'exported', 'error']),
  createdAt: z.number(),
  updatedAt: z.number(),
  clips: z.array(ClipSchema),
  style: RankingStyleSchema,
  timing: TimingSchema,
  audio: AudioSettingsSchema,
  export: ExportSettingsSchema,
  intro: IntroOutroSchema,
  outro: IntroOutroSchema,
  publish: PublishMetaSchema,
  outputFilename: z.string(),
  thumbnail: z.string().nullable(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const TemplateSchema = z.object({
  version: z.literal(PROJECT_SCHEMA_VERSION),
  id: z.string(),
  name: z.string(),
  description: z.string(),
  builtin: z.boolean(),
  favorite: z.boolean(),
  style: RankingStyleSchema,
  timing: TimingSchema,
  audio: AudioSettingsSchema,
  export: ExportSettingsSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Template = z.infer<typeof TemplateSchema>;

export const ChannelSchema = z.object({
  id: z.string(),
  name: z.string(),
  platform: PlatformSchema,
  language: z.string(),
  templateId: z.string().nullable(),
  accentColor: z.string(),
  fontFamily: z.string().nullable(),
  logoMediaId: z.string().nullable(),
  musicId: z.string().nullable(),
  width: z.number().int(),
  height: z.number().int(),
  fps: z.number().int(),
  cta: z.string(),
  hashtags: z.string(),
  descriptionTemplate: z.string(),
  createdAt: z.number(),
});
export type Channel = z.infer<typeof ChannelSchema>;
