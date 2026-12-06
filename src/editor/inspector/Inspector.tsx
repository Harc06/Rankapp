import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Mic, Music2, RotateCw, Save, Upload, Copy, Square } from 'lucide-react';
import type { Clip, ExportSettings, FitMode, NameAnimation, NumberFormat, Project, RevealDelay, TransitionType } from '@/types/project';
import { Button, ColorInput, Field, Input, Segmented, Select, Slider, Switch, Textarea, cn } from '@/components/ui';
import { FontSelect, Section, ShadowEditor, WordColorPicker, type Updater } from './common';
import { db } from '@/storage/db';
import { importFile } from '@/services/media';
import { saveTemplateFromProject } from '@/services/templates';
import { BUILTIN_SFX } from '@/audio/sfx';
import { bitrateFor } from '@/engines/codecMeta';
import { effectiveClipDuration, sourceDuration, validateReveals } from '@/timeline/timeline';
import { formatDuration } from '@/utils/format';
import { toast } from '@/state/toast';
import { computeLayout } from '@/graphics/layout';
import { generatePublishMeta } from '@/services/publishMeta';
import { useSettings } from '@/services/settings';
import { LocalAiPanel } from './LocalAiPanel';

export type InspectorTab = 'title' | 'numbers' | 'names' | 'video' | 'audio' | 'export' | 'publish';

export const INSPECTOR_TABS: { id: InspectorTab; label: string }[] = [
  { id: 'title', label: 'Título' },
  { id: 'numbers', label: 'Números' },
  { id: 'names', label: 'Nombres' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'export', label: 'Exportar' },
  { id: 'publish', label: 'Publicar' },
];

export function Inspector({ project, update, tab, selectedClip }: { project: Project; update: Updater; tab: InspectorTab; selectedClip: Clip | null }) {
  switch (tab) {
    case 'title':
      return <TitleTab project={project} update={update} />;
    case 'numbers':
      return <NumbersTab project={project} update={update} />;
    case 'names':
      return <NamesTab project={project} update={update} />;
    case 'video':
      return <VideoTab project={project} update={update} clip={selectedClip} />;
    case 'audio':
      return <AudioTab project={project} update={update} />;
    case 'export':
      return <ExportTab project={project} update={update} />;
    case 'publish':
      return <PublishTab project={project} update={update} />;
  }
}

type StyleKey = keyof Project['style'];
function useStyle<K extends StyleKey>(update: Updater, key: K) {
  return (patch: Partial<Project['style'][K]>, co?: string) => update((p) => ({ ...p, style: { ...p.style, [key]: { ...(p.style[key] as object), ...patch } } }), co ? `${key}.${co}` : undefined);
}

function useLayoutWarnings(project: Project): string[] {
  const c = useRef<HTMLCanvasElement | null>(null);
  if (!c.current) c.current = document.createElement('canvas');
  const ctx = c.current.getContext('2d');
  if (!ctx) return [];
  return computeLayout(ctx, project, project.export.width, project.export.height).warnings;
}

function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1 rounded-lg border border-warn/30 bg-warn/5 p-2.5 text-[11px] text-warn">
      {items.map((w, i) => (
        <li key={i}>• {w}</li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ Título

function TitleTab({ project, update }: { project: Project; update: Updater }) {
  const s = project.style.title;
  const set = useStyle(update, 'title');
  const sub = useStyle(update, 'subtitle');
  const warnings = useLayoutWarnings(project).filter((w) => w.includes('título'));
  return (
    <div>
      <Section title="Texto">
        <Field label="Título principal">
          <Textarea rows={2} value={project.title} onChange={(e) => update((p) => ({ ...p, title: e.target.value }), 'title')} data-testid="title-input" />
        </Field>
        <WordColorPicker text={project.title} colors={project.titleColors} onChange={(titleColors) => update((p) => ({ ...p, titleColors }))} />
        <Field label="Subtítulo (opcional)">
          <Input value={project.subtitle} onChange={(e) => update((p) => ({ ...p, subtitle: e.target.value }), 'subtitle')} />
        </Field>
        <Warnings items={warnings} />
      </Section>
      <Section title="Tipografía">
        <FontSelect value={s.fontFamily} onChange={(fontFamily, fontWeight) => set({ fontFamily, fontWeight })} />
        <Slider label="Tamaño máximo" min={0.03} max={0.2} value={s.size} onChange={(size) => set({ size }, 'size')} />
        <Slider label="Peso" min={100} max={900} step={100} value={s.fontWeight} onChange={(fontWeight) => set({ fontWeight }, 'w')} format={(v) => String(v)} />
        <Slider label="Interlineado" min={0.8} max={1.6} value={s.lineHeight} onChange={(lineHeight) => set({ lineHeight }, 'lh')} />
        <Slider label="Espaciado" min={-0.05} max={0.2} value={s.letterSpacing} onChange={(letterSpacing) => set({ letterSpacing }, 'ls')} />
        <Slider label="Máximo de líneas" min={1} max={5} step={1} value={s.maxLines} onChange={(maxLines) => set({ maxLines }, 'ml')} format={(v) => String(v)} />
        <Segmented value={s.align} onChange={(align) => set({ align })} options={[{ value: 'left', label: 'Izquierda' }, { value: 'center', label: 'Centro' }, { value: 'right', label: 'Derecha' }]} />
        <Switch label="Mayúsculas" checked={s.uppercase} onChange={(uppercase) => set({ uppercase })} />
      </Section>
      <Section title="Colores y contorno">
        <ColorInput label="Color base" value={s.color} onChange={(color) => set({ color }, 'color')} />
        <Switch label="Resaltado automático" hint="«TOP N» y la palabra clave en color" checked={s.autoHighlight} onChange={(autoHighlight) => set({ autoHighlight })} />
        {s.autoHighlight && (
          <>
            <ColorInput label="Color «TOP N»" value={s.topColor} onChange={(topColor) => set({ topColor }, 'top')} />
            <ColorInput label="Color palabra clave" value={s.keywordColor} onChange={(keywordColor) => set({ keywordColor }, 'kw')} />
          </>
        )}
        <ColorInput label="Contorno" value={s.strokeColor} onChange={(strokeColor) => set({ strokeColor }, 'sc')} />
        <Slider label="Grosor del contorno" min={0} max={0.3} value={s.strokeWidth} onChange={(strokeWidth) => set({ strokeWidth }, 'sw')} />
        <Slider label="Opacidad" min={0} max={1} value={s.opacity} onChange={(opacity) => set({ opacity }, 'op')} />
        <ShadowEditor value={s.shadow} onChange={(shadow) => set({ shadow }, 'sh')} />
      </Section>
      <Section title="Encabezado y posición" defaultOpen={false}>
        <Slider label="Altura del encabezado" min={0} max={0.45} value={s.headerHeight} onChange={(headerHeight) => update((p) => ({ ...p, style: { ...p.style, title: { ...p.style.title, headerHeight }, videoArea: { ...p.style.videoArea, top: headerHeight } } }), 'hh')} />
        <ColorInput label="Fondo del encabezado" value={s.headerBg} onChange={(headerBg) => set({ headerBg }, 'hbg')} />
        <Slider label="Posición vertical" min={-0.2} max={0.2} value={s.offsetY} onChange={(offsetY) => set({ offsetY }, 'oy')} />
        <Slider label="Margen lateral" min={0} max={0.2} value={s.paddingX} onChange={(paddingX) => set({ paddingX }, 'px')} />
      </Section>
      <Section title="Subtítulo" defaultOpen={false}>
        <FontSelect value={project.style.subtitle.fontFamily} onChange={(fontFamily, fontWeight) => sub({ fontFamily, fontWeight })} />
        <Slider label="Tamaño" min={0.015} max={0.08} value={project.style.subtitle.size} onChange={(size) => sub({ size }, 'size')} />
        <ColorInput label="Color" value={project.style.subtitle.color} onChange={(color) => sub({ color }, 'c')} />
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Números

const FORMATS: { value: NumberFormat; label: string }[] = [
  { value: 'dot', label: '1.' },
  { value: 'hash', label: '#1' },
  { value: 'top', label: 'TOP 1' },
  { value: 'plain', label: '1' },
  { value: 'paren', label: '1)' },
  { value: 'medal', label: '🥇' },
];

function NumbersTab({ project, update }: { project: Project; update: Updater }) {
  const s = project.style.numbers;
  const set = useStyle(update, 'numbers');
  const count = project.clips.length;
  return (
    <div>
      <Section title="Formato">
        <div className="grid grid-cols-3 gap-1.5">
          {FORMATS.map((f) => (
            <Button key={f.value} size="sm" variant={s.format === f.value ? 'primary' : 'secondary'} onClick={() => set({ format: f.value })}>
              {f.label}
            </Button>
          ))}
        </div>
        <FontSelect value={s.fontFamily} onChange={(fontFamily, fontWeight) => set({ fontFamily, fontWeight })} />
        <Slider label="Tamaño" min={0.03} max={0.2} value={s.size} onChange={(size) => set({ size }, 'size')} />
      </Section>
      <Section title="Colores por posición">
        {Array.from({ length: count }, (_, i) => (
          <ColorInput key={i} label={`Posición ${i + 1}`} value={s.colors[i] ?? s.defaultColor} onChange={(c) => {
            const colors = [...s.colors];
            while (colors.length <= i) colors.push(s.defaultColor);
            colors[i] = c;
            set({ colors }, `c${i}`);
          }} />
        ))}
        <ColorInput label="Contorno" value={s.strokeColor} onChange={(strokeColor) => set({ strokeColor }, 'sc')} />
        <Slider label="Grosor del contorno" min={0} max={0.35} value={s.strokeWidth} onChange={(strokeWidth) => set({ strokeWidth }, 'sw')} />
        <Slider label="Opacidad" min={0} max={1} value={s.opacity} onChange={(opacity) => set({ opacity }, 'op')} />
        <ShadowEditor value={s.shadow} onChange={(shadow) => set({ shadow }, 'sh')} />
      </Section>
      <Section title="Posición actual">
        <Select value={s.highlight} onChange={(e) => set({ highlight: e.target.value as typeof s.highlight })} aria-label="Resaltado de la posición actual">
          <option value="none">Sin resaltado (clásico)</option>
          <option value="glow">Brillo</option>
          <option value="scale">Cambio de tamaño</option>
          <option value="color">Cambio de color</option>
          <option value="background">Fondo</option>
          <option value="pulse">Animación (pulso)</option>
        </Select>
        {s.highlight !== 'none' && <ColorInput label="Color de resaltado" value={s.highlightColor} onChange={(highlightColor) => set({ highlightColor }, 'hc')} />}
      </Section>
      <Section title="Disposición" defaultOpen={false}>
        <Slider label="Posición horizontal" min={0} max={0.5} value={s.x} onChange={(x) => set({ x }, 'x')} />
        <Slider label="Inicio vertical" min={0.05} max={0.8} value={s.top} onChange={(top) => set({ top }, 'top')} />
        <Slider label="Fin vertical" min={0.3} max={1} value={s.bottom} onChange={(bottom) => set({ bottom }, 'bottom')} />
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Nombres

const ANIMS: { value: NameAnimation; label: string }[] = [
  { value: 'none', label: 'Instantánea' },
  { value: 'fade', label: 'Fade in' },
  { value: 'pop', label: 'Pop' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'slide', label: 'Slide' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'typewriter', label: 'Máquina de escribir' },
  { value: 'highlight', label: 'Resaltado' },
  { value: 'flash', label: 'Destello' },
  { value: 'colorShift', label: 'Cambio de color' },
  { value: 'drop', label: 'Caída con rebote' },
  { value: 'wipe', label: 'Barrido' },
  { value: 'swing', label: 'Balanceo' },
  { value: 'glitch', label: 'Glitch' },
];

function RevealDelayEditor({ value, onChange }: { value: RevealDelay; onChange: (d: RevealDelay) => void }) {
  const presets: { label: string; d: RevealDelay }[] = [
    { label: 'Inmediata', d: { kind: 'seconds', value: 0 } },
    { label: '0.5 s', d: { kind: 'seconds', value: 0.5 } },
    { label: '1 s', d: { kind: 'seconds', value: 1 } },
    { label: '2 s', d: { kind: 'seconds', value: 2 } },
    { label: '3 s', d: { kind: 'seconds', value: 3 } },
    { label: 'Cerca del final', d: { kind: 'beforeEnd', value: 1 } },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {presets.map((p) => (
          <Button key={p.label} size="sm" variant={value.kind === p.d.kind && value.value === p.d.value ? 'primary' : 'secondary'} onClick={() => onChange(p.d)}>
            {p.label}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Select value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as RevealDelay['kind'] })} aria-label="Tipo de retraso">
          <option value="seconds">Segundos desde el inicio</option>
          <option value="percent">% de la duración del clip</option>
          <option value="beforeEnd">Segundos antes del final</option>
        </Select>
        <Input type="number" min={0} step={0.1} value={value.value} onChange={(e) => onChange({ ...value, value: Math.max(0, Number(e.target.value)) })} className="w-24" aria-label="Valor del retraso" />
      </div>
    </div>
  );
}

function NamesTab({ project, update }: { project: Project; update: Updater }) {
  const s = project.style.names;
  const set = useStyle(update, 'names');
  const timing = project.timing;
  const setTiming = (patch: Partial<Project['timing']>) => update((p) => ({ ...p, timing: { ...p.timing, ...patch } }));
  const warnings = [...validateReveals(project), ...useLayoutWarnings(project).filter((w) => w.includes('nombre'))];
  return (
    <div>
      <Section title="Revelación">
        <Select value={timing.revealMode} onChange={(e) => setTiming({ revealMode: e.target.value as typeof timing.revealMode })} aria-label="Modo de revelación">
          <option value="cumulative">Acumulativo (los nombres permanecen)</option>
          <option value="individual">Individual (solo la posición actual)</option>
          <option value="atEnd">Revelación al finalizar cada clip</option>
          <option value="all">Revelación completa (todos desde el inicio)</option>
        </Select>
        {timing.revealMode !== 'all' && <RevealDelayEditor value={timing.revealDelay} onChange={(revealDelay) => setTiming({ revealDelay })} />}
        <Warnings items={warnings} />
      </Section>
      <Section title="Tipografía">
        <FontSelect value={s.fontFamily} onChange={(fontFamily, fontWeight) => set({ fontFamily, fontWeight })} />
        <Slider label="Tamaño (relativo al número)" min={0.25} max={1.2} value={s.size} onChange={(size) => set({ size }, 'size')} />
        <Slider label="Máximo de líneas" min={1} max={3} step={1} value={s.maxLines} onChange={(maxLines) => set({ maxLines }, 'ml')} format={(v) => String(v)} />
        <Switch label="Mayúsculas" checked={s.uppercase} onChange={(uppercase) => set({ uppercase })} />
        <Field label="Emojis (título y nombres)" hint="«Incluidos» usa Noto Color Emoji (OFL) para que se vean igual en cualquier dispositivo. Solo se descarga la parte de la fuente que contiene tus emojis.">
          <Segmented
            value={project.style.emojiFont ?? 'system'}
            onChange={(emojiFont) => update((p) => ({ ...p, style: { ...p.style, emojiFont } }))}
            options={[{ value: 'system', label: 'Del sistema' }, { value: 'bundled', label: 'Incluidos (Noto)' }]}
          />
        </Field>
      </Section>
      <Section title="Colores">
        <ColorInput label="Color" value={s.color} onChange={(color) => set({ color }, 'c')} />
        <ColorInput label="Color destacado (*palabra*)" value={s.highlightColor} onChange={(highlightColor) => set({ highlightColor }, 'hc')} />
        <ColorInput label="Contorno" value={s.strokeColor} onChange={(strokeColor) => set({ strokeColor }, 'sc')} />
        <Slider label="Grosor del contorno" min={0} max={0.4} value={s.strokeWidth} onChange={(strokeWidth) => set({ strokeWidth }, 'sw')} />
        <Switch label="Fondo detrás del nombre" checked={s.background != null} onChange={(on) => set({ background: on ? 'rgba(0,0,0,0.55)' : null })} />
        {s.background != null && <ColorInput label="Color de fondo" value={s.background} onChange={(background) => set({ background }, 'bg')} />}
        <ShadowEditor value={s.shadow} onChange={(shadow) => set({ shadow }, 'sh')} />
      </Section>
      <Section title="Animación">
        <Select value={s.animation.type} onChange={(e) => set({ animation: { ...s.animation, type: e.target.value as NameAnimation } })} aria-label="Animación">
          {ANIMS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </Select>
        {s.animation.type !== 'none' && (
          <>
            <Slider label="Duración" min={0.1} max={2} value={s.animation.duration} onChange={(duration) => set({ animation: { ...s.animation, duration } }, 'ad')} format={(v) => `${v.toFixed(2)} s`} />
            <Slider label="Intensidad" min={0.2} max={2} value={s.animation.intensity} onChange={(intensity) => set({ animation: { ...s.animation, intensity } }, 'ai')} />
            <Select value={s.animation.easing} onChange={(e) => set({ animation: { ...s.animation, easing: e.target.value as typeof s.animation.easing } })} aria-label="Curva">
              <option value="linear">Lineal</option>
              <option value="easeOut">Desaceleración</option>
              <option value="easeIn">Aceleración</option>
              <option value="easeInOut">Suave</option>
              <option value="back">Rebote suave</option>
              <option value="elastic">Elástica</option>
            </Select>
            {s.animation.type === 'slide' && (
              <Segmented value={s.animation.direction} onChange={(direction) => set({ animation: { ...s.animation, direction } })} options={[{ value: 'left', label: '←' }, { value: 'right', label: '→' }, { value: 'up', label: '↑' }, { value: 'down', label: '↓' }]} />
            )}
          </>
        )}
      </Section>
      <Section title="Disposición" defaultOpen={false}>
        <Slider label="Separación del número" min={0} max={0.08} value={s.gap} onChange={(gap) => set({ gap }, 'gap')} />
        <Slider label="Margen derecho" min={0} max={0.25} value={s.marginRight} onChange={(marginRight) => set({ marginRight }, 'mr')} />
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Video / clip

const FITS: { value: FitMode; label: string }[] = [
  { value: 'cover', label: 'Rellenar' },
  { value: 'contain', label: 'Ajustar' },
  { value: 'blur', label: 'Fondo desenfocado' },
  { value: 'black', label: 'Fondo negro' },
  { value: 'color', label: 'Fondo personalizado' },
];

function VideoTab({ project, update, clip }: { project: Project; update: Updater; clip: Clip | null }) {
  const va = project.style.videoArea;
  const setVa = useStyle(update, 'videoArea');
  const setClip = (patch: Partial<Clip>, co?: string) => clip && update((p) => ({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) }), co ? `clip.${co}.${clip.id}` : undefined);
  const total = sourceDuration(clip?.meta ?? null);
  return (
    <div>
      {clip ? (
        <Section title={`Clip · posición ${clip.position}`}>
          {!clip.mediaId && <p className="text-xs text-warn">Esta posición no tiene video.</p>}
          {clip.meta && (
            <p className="text-[11px] text-faint">
              {clip.meta.width}×{clip.meta.height} · {clip.meta.fps ?? '?'} FPS · {formatDuration(clip.meta.duration)} · {clip.meta.videoCodec}
              {clip.meta.hasAudio ? ` · audio ${clip.meta.audioCodec}` : ' · sin audio'}
              {clip.meta.rotation ? ` · rotación ${clip.meta.rotation}°` : ''}
            </p>
          )}
          {total > 0 && (
            <>
              <Slider label="Recorte inicial" min={0} max={total} value={clip.trimStart} onChange={(v) => setClip({ trimStart: Math.min(v, (clip.trimEnd ?? total) - 0.2) }, 'ts')} format={(v) => `${v.toFixed(2)} s`} />
              <Slider label="Recorte final" min={0} max={total} value={clip.trimEnd ?? total} onChange={(v) => setClip({ trimEnd: v >= total - 0.01 ? null : Math.max(v, clip.trimStart + 0.2) }, 'te')} format={(v) => `${v.toFixed(2)} s`} />
              <p className="text-[11px] text-muted">Duración efectiva: {formatDuration(effectiveClipDuration(clip))}</p>
            </>
          )}
          <Slider label="Velocidad" min={0.25} max={4} step={0.05} value={clip.speed} onChange={(speed) => setClip({ speed }, 'sp')} format={(v) => `${v.toFixed(2)}×`} />
          <Slider label="Volumen" min={0} max={2} value={clip.volume} onChange={(volume) => setClip({ volume }, 'vol')} format={(v) => `${Math.round(v * 100)}%`} />
          <Switch label="Silenciar clip" checked={clip.muted} onChange={(muted) => setClip({ muted })} />
          <Field label="Encuadre del clip">
            <Select value={clip.fit ?? ''} onChange={(e) => setClip({ fit: (e.target.value || null) as FitMode | null })}>
              <option value="">Según la plantilla ({FITS.find((f) => f.value === va.fit)?.label})</option>
              {FITS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Slider label="Zoom" min={0.5} max={3} value={clip.transform.scale} onChange={(scale) => setClip({ transform: { ...clip.transform, scale } }, 'sc')} format={(v) => `${v.toFixed(2)}×`} />
          <Slider label="Desplazamiento X" min={-1} max={1} value={clip.transform.x} onChange={(x) => setClip({ transform: { ...clip.transform, x } }, 'x')} />
          <Slider label="Desplazamiento Y" min={-1} max={1} value={clip.transform.y} onChange={(y) => setClip({ transform: { ...clip.transform, y } }, 'y')} />
          <Slider label="Inclinación" min={-45} max={45} step={0.5} value={clip.transform.rotation} onChange={(rotation) => setClip({ transform: { ...clip.transform, rotation } }, 'rot')} format={(v) => `${v.toFixed(1)}°`} />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setClip({ rotate: (clip.rotate + 90) % 360 })}>
              <RotateCw size={14} /> Rotar 90°
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setClip({ transform: { x: 0, y: 0, scale: 1, rotation: 0 }, rotate: 0 })}>
              Restablecer encuadre
            </Button>
          </div>
          <Switch label="Retraso de revelación propio" checked={clip.revealDelay != null} onChange={(on) => setClip({ revealDelay: on ? { ...project.timing.revealDelay } : null })} />
          {clip.revealDelay && <RevealDelayEditor value={clip.revealDelay} onChange={(revealDelay) => setClip({ revealDelay })} />}
        </Section>
      ) : (
        <p className="px-4 py-3 text-xs text-muted">Selecciona un clip en la lista para editar su recorte, velocidad, volumen y encuadre.</p>
      )}
      <Section title="Adaptación de video (global)">
        <Select value={va.fit} onChange={(e) => setVa({ fit: e.target.value as FitMode })} aria-label="Modo de ajuste">
          {FITS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </Select>
        <ColorInput label="Color de fondo" value={va.background} onChange={(background) => setVa({ background }, 'bg')} />
        <Field label="Degradado (colores separados por comas, opcional)">
          <Input value={va.gradient ?? ''} placeholder="#1a1a2e, #16213e" onChange={(e) => setVa({ gradient: e.target.value.trim() || null }, 'grad')} />
        </Field>
        <Slider label="Inicio del área de video" min={0} max={0.5} value={va.top} onChange={(top) => setVa({ top }, 'top')} />
        <Slider label="Fin del área de video" min={0.5} max={1} value={va.bottom} onChange={(bottom) => setVa({ bottom }, 'bottom')} />
      </Section>
      <Section title="Transiciones">
        <Select value={project.timing.transition} onChange={(e) => update((p) => ({ ...p, timing: { ...p.timing, transition: e.target.value as TransitionType } }))} aria-label="Transición">
          <option value="cut">Corte directo</option>
          <option value="fade">Fundido a negro</option>
          <option value="crossfade">Fundido cruzado</option>
          <option value="flash">Flash</option>
          <option value="zoom">Zoom</option>
          <option value="slide">Deslizamiento</option>
          <option value="blur">Desenfoque</option>
        </Select>
        {project.timing.transition !== 'cut' && (
          <Slider label="Duración" min={0.1} max={1.5} value={project.timing.transitionDuration} onChange={(transitionDuration) => update((p) => ({ ...p, timing: { ...p.timing, transitionDuration } }), 'td')} format={(v) => `${v.toFixed(2)} s`} />
        )}
        <p className="text-[11px] text-faint">Las transiciones solapan los clips: la duración total se reduce y los títulos y números nunca se reinician.</p>
      </Section>
      <IntroOutro project={project} update={update} which="intro" />
      <IntroOutro project={project} update={update} which="outro" />
    </div>
  );
}

function IntroOutro({ project, update, which }: { project: Project; update: Updater; which: 'intro' | 'outro' }) {
  const v = project[which];
  const set = (patch: Partial<typeof v>, co?: string) => update((p) => ({ ...p, [which]: { ...p[which], ...patch } }), co ? `${which}.${co}` : undefined);
  const ref = useRef<HTMLInputElement>(null);
  const examples = which === 'intro' ? ['Wait for number 1!', 'Espera al número 1'] : ['Which one is your favorite?', 'Follow for more!', 'Subscribe for more rankings'];
  return (
    <Section title={which === 'intro' ? 'Intro' : 'Outro / llamada a la acción'} defaultOpen={false}>
      <Switch label={which === 'intro' ? 'Activar intro' : 'Activar outro'} checked={v.enabled} onChange={(enabled) => set({ enabled })} />
      {v.enabled && (
        <>
          <Input value={v.text} onChange={(e) => set({ text: e.target.value }, 'text')} />
          <div className="flex flex-wrap gap-1">
            {examples.map((x) => (
              <button key={x} className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted" onClick={() => set({ text: x })}>
                {x}
              </button>
            ))}
          </div>
          <Slider label="Duración" min={0.5} max={8} value={v.duration} onChange={(duration) => set({ duration }, 'd')} format={(x) => `${x.toFixed(1)} s`} />
          <ColorInput label="Fondo" value={v.background} onChange={(background) => set({ background }, 'bg')} />
          <ColorInput label="Texto" value={v.textColor} onChange={(textColor) => set({ textColor }, 'tc')} />
          <input ref={ref} type="file" accept="image/*,video/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const r = await importFile(f);
              set({ mediaId: r.asset.id });
            } catch (err) {
              toast.error('No se pudo importar', (err as Error).message);
            }
          }} />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => ref.current?.click()}>
              <Upload size={14} /> Imagen o video / logotipo
            </Button>
            {v.mediaId && (
              <Button size="sm" variant="ghost" onClick={() => set({ mediaId: null })}>
                Quitar
              </Button>
            )}
          </div>
        </>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ Audio

function AudioTab({ project, update }: { project: Project; update: Updater }) {
  const a = project.audio;
  const set = (patch: Partial<Project['audio']>, co?: string) => update((p) => ({ ...p, audio: { ...p.audio, ...patch } }), co ? `audio.${co}` : undefined);
  const audios = useLiveQuery(() => db.media.where('kind').equals('audio').toArray(), []) ?? [];
  const musicRef = useRef<HTMLInputElement>(null);
  const sfxRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const importAudio = async (f: File | undefined, apply: (id: string) => void) => {
    if (!f) return;
    try {
      const r = await importFile(f);
      if (r.asset.kind !== 'audio') throw new Error('El archivo no es de audio.');
      apply(r.asset.id);
    } catch (e) {
      toast.error('No se pudo importar el audio', (e as Error).message);
    }
  };
  const recordVoice = async () => {
    if (recording) {
      recording.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(null);
        const type = rec.mimeType.split(';')[0] || 'audio/webm';
        const file = new File(chunks, `narracion-${Date.now()}.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type });
        await importAudio(file, (id) => set({ musicId: id, musicVolume: 1, ducking: false }));
        toast.success('Narración grabada', 'Se añadió como pista de audio de fondo del video.');
      };
      rec.start();
      setRecording(rec);
    } catch (e) {
      toast.error('No se pudo acceder al micrófono', (e as Error).message);
    }
  };
  const slots: { key: keyof Project['audio']['sfx']; label: string }[] = [
    { key: 'clipChange', label: 'Cambio de clip' },
    { key: 'nameReveal', label: 'Aparición de nombres' },
    { key: 'finalReveal', label: 'Revelación del número 1' },
    { key: 'end', label: 'Final del ranking' },
  ];
  return (
    <div>
      <Section title="Mezcla">
        <Slider label="Volumen global" min={0} max={2} value={a.masterVolume} onChange={(masterVolume) => set({ masterVolume }, 'mv')} format={(v) => `${Math.round(v * 100)}%`} />
        <Slider label="Balance" min={-1} max={1} value={a.pan} onChange={(pan) => set({ pan }, 'pan')} format={(v) => (Math.abs(v) < 0.02 ? 'Centro' : v < 0 ? `I ${Math.round(-v * 100)}` : `D ${Math.round(v * 100)}`)} />
        <Switch label="Normalizar volumen de los clips" hint="Iguala el nivel medio de cada clip (análisis local)" checked={a.normalize} onChange={(normalize) => set({ normalize })} />
        <Switch label="Limitador de picos" hint="Evita saturación en la mezcla final" checked={a.limiter} onChange={(limiter) => set({ limiter })} />
        <Slider label="Micro-fundido en cortes" min={0} max={0.5} value={a.clipFade} onChange={(clipFade) => set({ clipFade }, 'cf')} format={(v) => `${Math.round(v * 1000)} ms`} />
      </Section>
      <Section title="Música de fondo / narración">
        <Select value={a.musicId ?? ''} onChange={(e) => set({ musicId: e.target.value || null })} aria-label="Música">
          <option value="">Sin música</option>
          {audios.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        <input ref={musicRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac" className="hidden" onChange={(e) => void importAudio(e.target.files?.[0], (id) => set({ musicId: id })).finally(() => (e.target.value = ''))} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => musicRef.current?.click()}>
            <Music2 size={14} /> Importar audio
          </Button>
          <Button size="sm" variant={recording ? 'danger' : 'secondary'} onClick={() => void recordVoice()}>
            {recording ? <Square size={14} /> : <Mic size={14} />} {recording ? 'Detener grabación' : 'Grabar narración'}
          </Button>
        </div>
        {a.musicId && (
          <>
            <Slider label="Volumen" min={0} max={1.5} value={a.musicVolume} onChange={(musicVolume) => set({ musicVolume }, 'muv')} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Fundido de entrada" min={0} max={5} value={a.musicFadeIn} onChange={(musicFadeIn) => set({ musicFadeIn }, 'fi')} format={(v) => `${v.toFixed(1)} s`} />
            <Slider label="Fundido de salida" min={0} max={5} value={a.musicFadeOut} onChange={(musicFadeOut) => set({ musicFadeOut }, 'fo')} format={(v) => `${v.toFixed(1)} s`} />
            <Switch label="Ducking" hint="Baja la música cuando los clips tienen sonido" checked={a.ducking} onChange={(ducking) => set({ ducking })} />
          </>
        )}
        <p className="text-[11px] text-faint">Usa solo música con licencia o de tu autoría. El audio se procesa localmente.</p>
      </Section>
      <Section title="Efectos de sonido">
        <input ref={sfxRef} type="file" accept="audio/*" className="hidden" onChange={(e) => void importAudio(e.target.files?.[0], () => toast.success('Efecto importado', 'Ya puedes asignarlo.')).finally(() => (e.target.value = ''))} />
        {slots.map((s) => (
          <div key={s.key} className="grid grid-cols-[1fr_auto] items-center gap-2">
            <Field label={s.label}>
              <Select value={a.sfx[s.key].sound ?? ''} onChange={(e) => set({ sfx: { ...a.sfx, [s.key]: { ...a.sfx[s.key], sound: e.target.value || null } } })}>
                <option value="">Ninguno</option>
                <optgroup label="Originales incluidos">
                  {BUILTIN_SFX.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </optgroup>
                {audios.length > 0 && (
                  <optgroup label="Importados">
                    {audios.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
            </Field>
            <input type="range" min={0} max={1.5} step={0.05} value={a.sfx[s.key].volume} onChange={(e) => set({ sfx: { ...a.sfx, [s.key]: { ...a.sfx[s.key], volume: Number(e.target.value) } } }, `sfx${s.key}`)} className="mt-5 w-20" aria-label={`Volumen ${s.label}`} />
          </div>
        ))}
        <Button size="sm" variant="ghost" onClick={() => sfxRef.current?.click()}>
          <Upload size={14} /> Importar efecto propio
        </Button>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Exportar

const RESOLUTIONS: Record<string, [number, number][]> = {
  '9:16': [[720, 1280], [1080, 1920], [1440, 2560], [2160, 3840]],
  '1:1': [[720, 720], [1080, 1080], [1440, 1440], [2160, 2160]],
  '4:5': [[864, 1080], [1080, 1350], [1440, 1800], [2160, 2700]],
  '16:9': [[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160]],
};

function aspectOf(w: number, h: number) {
  const r = w / h;
  return Object.keys(RESOLUTIONS).find((k) => {
    const [a, b] = k.split(':').map(Number);
    return Math.abs(a / b - r) < 0.01;
  }) ?? '9:16';
}

function ExportTab({ project, update }: { project: Project; update: Updater }) {
  const e = project.export;
  const set = (patch: Partial<ExportSettings>) => update((p) => ({ ...p, export: { ...p.export, ...patch } }));
  const aspect = aspectOf(e.width, e.height);
  const [tplName, setTplName] = useState('');
  const br = bitrateFor(e);
  return (
    <div>
      <Section title="Formato">
        <Segmented value={aspect} onChange={(a) => {
          const [w, h] = RESOLUTIONS[a][1];
          set({ width: w, height: h });
        }} options={Object.keys(RESOLUTIONS).map((k) => ({ value: k, label: k }))} />
        <div className="grid grid-cols-2 gap-1.5">
          {RESOLUTIONS[aspect].map(([w, h]) => (
            <Button key={w} size="sm" variant={e.width === w && e.height === h ? 'primary' : 'secondary'} onClick={() => set({ width: w, height: h })}>
              {w}×{h}
            </Button>
          ))}
        </div>
        <Field label="FPS">
          <Segmented value={String(e.fps)} onChange={(v) => set({ fps: Number(v) })} options={[24, 25, 30, 50, 60].map((f) => ({ value: String(f), label: String(f) }))} />
        </Field>
        <p className="text-[11px] text-faint">4K y 60 FPS solo se usarán si tu dispositivo supera la comprobación real de codificación (ver Diagnóstico). Si no es posible, se te avisará antes de cambiar nada.</p>
      </Section>
      <Section title="Calidad">
        <Select value={e.quality} onChange={(ev) => set({ quality: ev.target.value as ExportSettings['quality'] })} aria-label="Perfil de calidad">
          <option value="fast">Rápido (prioriza velocidad y tamaño)</option>
          <option value="standard">Estándar (equilibrio)</option>
          <option value="high">Alta calidad</option>
          <option value="max">Máxima calidad</option>
          <option value="custom">Personalizado</option>
        </Select>
        {e.quality === 'custom' && (
          <Slider label="Bitrate de video" min={1} max={80} step={0.5} value={(e.bitrate ?? br) / 1e6} onChange={(v) => set({ bitrate: Math.round(v * 1e6) })} format={(v) => `${v.toFixed(1)} Mbps`} />
        )}
        <p className="text-[11px] text-muted">Bitrate estimado: {(br / 1e6).toFixed(1)} Mbps (H.264). El control de calidad usa bitrate variable (CRF no está disponible en WebCodecs).</p>
        <Field label="Audio">
          <Select value={e.audioBitrate} onChange={(ev) => set({ audioBitrate: Number(ev.target.value) })}>
            {[128000, 160000, 192000, 256000, 320000].map((b) => (
              <option key={b} value={b}>
                AAC {b / 1000} kbps estéreo 48 kHz
              </option>
            ))}
          </Select>
        </Field>
      </Section>
      <Section title="Avanzado" defaultOpen={false}>
        <Field label="Códec de video">
          <Select value={e.videoCodec} onChange={(ev) => set({ videoCodec: ev.target.value as ExportSettings['videoCodec'] })}>
            <option value="auto">Automático (H.264 preferido)</option>
            <option value="avc">H.264 (máxima compatibilidad)</option>
            <option value="hevc">H.265 / HEVC</option>
            <option value="vp9">VP9</option>
            <option value="av1">AV1</option>
          </Select>
        </Field>
        <Field label="Motor multimedia">
          <Select value={e.engine} onChange={(ev) => set({ engine: ev.target.value as ExportSettings['engine'] })}>
            <option value="auto">Automático (recomendado)</option>
            <option value="webcodecs">WebCodecs + Mediabunny</option>
            <option value="mediarecorder">MediaRecorder (tiempo real)</option>
          </Select>
        </Field>
        <Field label="Aceleración" hint="Es una preferencia: el navegador decide si realmente usa hardware.">
          <Select value={e.hardware} onChange={(ev) => set({ hardware: ev.target.value as ExportSettings['hardware'] })}>
            <option value="no-preference">Automático</option>
            <option value="prefer-hardware">Preferir hardware</option>
            <option value="prefer-software">Preferir software</option>
          </Select>
        </Field>
      </Section>
      <Section title="Archivo y plantilla" defaultOpen={false}>
        <Field label="Nombre del archivo de salida">
          <Input value={project.outputFilename} placeholder={project.name} onChange={(ev) => update((p) => ({ ...p, outputFilename: ev.target.value }), 'ofn')} />
        </Field>
        <Field label="Guardar el estilo actual como plantilla">
          <div className="flex gap-2">
            <Input value={tplName} placeholder="Nombre de la plantilla" onChange={(ev) => setTplName(ev.target.value)} />
            <Button disabled={!tplName.trim()} onClick={async () => {
              const t = await saveTemplateFromProject(project, tplName.trim());
              update((p) => ({ ...p, templateId: t.id }));
              setTplName('');
              toast.success('Plantilla guardada', t.name);
            }}>
              <Save size={14} />
            </Button>
          </div>
        </Field>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Publicación

function PublishTab({ project, update }: { project: Project; update: Updater }) {
  const m = project.publish;
  const localAi = useSettings((s) => s.settings.localAi);
  const set = (patch: Partial<Project['publish']>) => update((p) => ({ ...p, publish: { ...p.publish, ...patch } }), 'publish');
  const copy = async (t: string) => {
    await navigator.clipboard?.writeText(t).catch(() => {});
    toast.success('Copiado');
  };
  const fields: { key: keyof Project['publish']; label: string; rows: number }[] = [
    { key: 'youtubeTitle', label: 'Título para YouTube', rows: 1 },
    { key: 'description', label: 'Descripción', rows: 4 },
    { key: 'hashtags', label: 'Hashtags', rows: 2 },
    { key: 'facebookText', label: 'Texto para Facebook', rows: 3 },
    { key: 'instagramText', label: 'Texto para Instagram', rows: 3 },
    { key: 'category', label: 'Categoría', rows: 1 },
    { key: 'credits', label: 'Créditos de los clips', rows: 3 },
  ];
  return (
    <div>
      <Section title="Metadatos de publicación">
        <Button size="sm" variant="outline" onClick={async () => set(await generatePublishMeta(project))}>
          Rellenar a partir del ranking
        </Button>
        <p className="text-[11px] text-faint">Genera textos con reglas a partir del título y los nombres (no usa inteligencia artificial ni servicios externos). Puedes editarlos libremente.</p>
        {localAi && <LocalAiPanel project={project} update={update} />}
        {fields.map((f) => (
          <Field key={f.key} label={f.label}>
            <div className="relative">
              <Textarea rows={f.rows} value={m[f.key]} onChange={(e) => set({ [f.key]: e.target.value })} className={cn('pr-9')} />
              <button className="absolute top-2 right-2 text-faint hover:text-text" onClick={() => void copy(m[f.key])} aria-label={`Copiar ${f.label}`}>
                <Copy size={14} />
              </button>
            </div>
          </Field>
        ))}
        <div className="flex gap-2">
          <Button size="sm" onClick={() => downloadText(`${project.name}-metadatos.txt`, fields.map((f) => `${f.label}:\n${m[f.key]}\n`).join('\n'), 'text/plain')}>
            Exportar TXT
          </Button>
          <Button size="sm" onClick={() => downloadText(`${project.name}-metadatos.json`, JSON.stringify({ project: project.name, title: project.title, ...m }, null, 2), 'application/json')}>
            Exportar JSON
          </Button>
        </div>
      </Section>
    </div>
  );
}

export function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, '');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
