import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { Project, Shadow, WordColors } from '@/types/project';
import { BUILTIN_FONTS } from '@/core/fonts';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/storage/db';
import { ColorInput, Select, Slider, Switch, cn } from '@/components/ui';
import { splitWords } from '@/graphics/text';

export type Updater = (fn: (p: Project) => Project, coalesce?: string) => void;

export function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line last:border-0">
      <button className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold tracking-wider text-muted uppercase" onClick={() => setOpen(!open)} aria-expanded={open}>
        {title}
        <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </section>
  );
}

export function FontSelect({ value, onChange }: { value: string; onChange: (family: string, weight: number) => void }) {
  const custom = useLiveQuery(() => db.media.where('kind').equals('font').toArray(), []) ?? [];
  return (
    <Select
      value={value}
      onChange={(e) => {
        const f = BUILTIN_FONTS.find((x) => x.family === e.target.value);
        const c = custom.find((x) => x.fontFamily === e.target.value);
        onChange(e.target.value, f?.weight ?? c?.fontWeight ?? 400);
      }}
      aria-label="Fuente"
    >
      <optgroup label="Incluidas (OFL)">
        {BUILTIN_FONTS.map((f) => (
          <option key={f.family} value={f.family}>
            {f.label}
          </option>
        ))}
      </optgroup>
      {custom.length > 0 && (
        <optgroup label="Personalizadas">
          {custom.map((f) => (
            <option key={f.id} value={f.fontFamily}>
              {f.fontFamily}
            </option>
          ))}
        </optgroup>
      )}
    </Select>
  );
}

export function ShadowEditor({ value, onChange }: { value: Shadow; onChange: (s: Shadow) => void }) {
  return (
    <div className="space-y-2 rounded-lg bg-panel-2 p-2.5">
      <Switch label="Sombra" checked={value.enabled} onChange={(enabled) => onChange({ ...value, enabled })} />
      {value.enabled && (
        <>
          <ColorInput label="Color" value={value.color} onChange={(color) => onChange({ ...value, color })} />
          <Slider label="Desenfoque" min={0} max={1} value={value.blur} onChange={(blur) => onChange({ ...value, blur })} />
          <Slider label="Desplazamiento" min={-0.3} max={0.3} value={value.offsetY} onChange={(offsetY) => onChange({ ...value, offsetY })} />
        </>
      )}
    </div>
  );
}

const SWATCHES = ['#ffffff', '#ffd60a', '#3dff4f', '#ff2b2b', '#ff8a00', '#4cc9f0', '#ff5ec4', '#b8f34c', '#000000'];

/** Selector de color por palabra: toca palabras para asignarles un color individual. */
export function WordColorPicker({ text, colors, onChange }: { text: string; colors: WordColors; onChange: (c: WordColors) => void }) {
  const words = splitWords(text);
  const [sel, setSel] = useState<number[]>([]);
  if (!words.length) return null;
  const apply = (color: string | null) => {
    const next = { ...colors };
    for (const i of sel) {
      if (color) next[String(i)] = color;
      else delete next[String(i)];
    }
    onChange(next);
  };
  return (
    <div className="rounded-lg bg-panel-2 p-2.5">
      <div className="mb-2 text-[11px] font-semibold text-muted">Color por palabra (toca para seleccionar)</div>
      <div className="flex flex-wrap gap-1">
        {words.map((w) => {
          const c = colors[String(w.index)];
          const on = sel.includes(w.index);
          return (
            <button
              key={w.index}
              onClick={() => setSel(on ? sel.filter((x) => x !== w.index) : [...sel, w.index])}
              className={cn('rounded-md border px-1.5 py-0.5 text-xs font-bold', on ? 'border-accent' : 'border-line')}
              style={{ color: c ?? '#e8eaee', background: '#0a0b0d' }}
            >
              {w.text}
            </button>
          );
        })}
      </div>
      {sel.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {SWATCHES.map((s) => (
            <button key={s} onClick={() => apply(s)} className="h-6 w-6 rounded-md border border-line-2" style={{ background: s }} aria-label={`Color ${s}`} />
          ))}
          <input type="color" onChange={(e) => apply(e.target.value)} className="h-6 w-6" aria-label="Color personalizado" />
          <button onClick={() => apply(null)} className="ml-1 text-[11px] text-muted underline">
            Quitar
          </button>
        </div>
      )}
      <p className="mt-2 text-[10px] text-faint">Consejo: escribe *palabra* entre asteriscos para destacarla con el color de resaltado.</p>
    </div>
  );
}
