import { DndContext, PointerSensor, KeyboardSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Copy, GripVertical, ImageOff, RefreshCw, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef } from 'react';
import type { Clip, Project } from '@/types/project';
import { db } from '@/storage/db';
import { Button, cn, Input } from '@/components/ui';
import { numberColor } from '@/graphics/layout';
import { effectiveClipDuration } from '@/timeline/timeline';
import { formatDuration } from '@/utils/format';
import { moveClipToIndex } from './clipAssign';
import { importFile } from '@/services/media';
import { toast } from '@/state/toast';
import { uid } from '@/utils/id';

interface Props {
  project: Project;
  onChange: (fn: (p: Project) => Project, coalesce?: string) => void;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  compact?: boolean;
}

export function ClipList({ project, onChange, selectedId, onSelect, compact }: Props) {
  const sorted = [...project.clips].sort((a, b) => a.position - b.position);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = sorted.findIndex((c) => c.id === e.active.id);
    const to = sorted.findIndex((c) => c.id === e.over!.id);
    onChange((p) => moveClipToIndex(p, from, to));
  };
  const move = (i: number, d: -1 | 1) => {
    const k = i + d;
    if (k < 0 || k >= sorted.length) return;
    onChange((p) => moveClipToIndex(p, i, k));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={sorted.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2" aria-label="Posiciones del ranking">
          {sorted.map((c, i) => (
            <ClipRow
              key={c.id}
              clip={c}
              index={i}
              count={sorted.length}
              project={project}
              selected={selectedId === c.id}
              compact={compact}
              onSelect={() => onSelect?.(c.id)}
              onMove={(d) => move(i, d)}
              onChange={onChange}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function ClipRow({ clip, index, count, project, selected, compact, onSelect, onMove, onChange }: { clip: Clip; index: number; count: number; project: Project; selected: boolean; compact?: boolean; onSelect: () => void; onMove: (d: -1 | 1) => void; onChange: Props['onChange'] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: clip.id });
  const asset = useLiveQuery(() => (clip.mediaId ? db.media.get(clip.mediaId) : undefined), [clip.mediaId]);
  const replaceRef = useRef<HTMLInputElement>(null);
  const dur = effectiveClipDuration(clip);
  const color = numberColor(project, clip.position);
  const setClip = (patch: Partial<Clip>, co?: string) => onChange((p) => ({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) }), co ? `${co}:${clip.id}` : undefined);

  const replace = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await importFile(f);
      setClip({ mediaId: r.asset.id, originalName: r.asset.name, meta: r.asset.meta, trimStart: 0, trimEnd: null });
      r.warnings.forEach((w) => toast.warn('Aviso', w));
    } catch (e) {
      toast.error('No se pudo reemplazar', (e as Error).message);
    }
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group flex items-center gap-2 rounded-xl border bg-panel-2 p-2 transition-colors', selected ? 'border-accent/60' : 'border-line', isDragging && 'z-10 opacity-80 shadow-2xl')}
      onClick={onSelect}
      data-testid={`clip-row-${clip.position}`}
    >
      <button className="hidden cursor-grab touch-none text-faint hover:text-text sm:block" {...attributes} {...listeners} aria-label={`Arrastrar posición ${clip.position}`}>
        <GripVertical size={16} />
      </button>
      <span className="w-8 shrink-0 text-center font-[Anton] text-2xl leading-none" style={{ color, WebkitTextStroke: '1px #000' }}>
        {clip.position}
      </span>
      <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-panel-3">
        {asset?.thumbnail ? <img src={asset.thumbnail} alt="" className="h-full w-full object-cover" /> : <ImageOff size={14} className="absolute inset-0 m-auto text-faint" />}
      </div>
      <div className="min-w-0 flex-1">
        <Input
          value={clip.name}
          placeholder={`Nombre de la posición ${clip.position}`}
          onChange={(e) => setClip({ name: e.target.value }, 'name')}
          onClick={(e) => e.stopPropagation()}
          className="h-9"
          aria-label={`Nombre de la posición ${clip.position}`}
          data-testid={`clip-name-${clip.position}`}
        />
        <div className="mt-1 flex h-6 items-center gap-2 text-[11px] text-faint">
          {clip.mediaId ? (
            <>
              <span className="truncate">{clip.originalName || asset?.name}</span>
              <span className="shrink-0 tabular-nums">{formatDuration(dur)}</span>
            </>
          ) : (
            <span className="text-warn">Sin video</span>
          )}
          {!compact && (
            <div className="ml-auto flex shrink-0 items-center">
              <input ref={replaceRef} type="file" accept="video/*,image/*" className="hidden" onChange={(e) => void replace(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
              <Button size="icon" variant="ghost" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); replaceRef.current?.click(); }} aria-label="Reemplazar video" title="Reemplazar">
                <RefreshCw size={13} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                title="Duplicar"
                aria-label="Duplicar"
                disabled={count >= 20}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange((p) => {
                    const s = [...p.clips].sort((a, b) => a.position - b.position);
                    s.splice(index + 1, 0, { ...structuredClone(clip), id: uid('clip') });
                    return { ...p, clips: s.map((c, i) => ({ ...c, position: i + 1 })) };
                  });
                }}
              >
                <Copy size={13} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                title="Eliminar"
                aria-label="Eliminar posición"
                disabled={count <= 2}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== clip.id).sort((a, b) => a.position - b.position).map((c, i) => ({ ...c, position: i + 1 })) }));
                }}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={index === 0} onClick={(e) => { e.stopPropagation(); onMove(-1); }} aria-label="Subir">
          <ArrowUp size={14} />
        </Button>
        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={index === count - 1} onClick={(e) => { e.stopPropagation(); onMove(1); }} aria-label="Bajar">
          <ArrowDown size={14} />
        </Button>
      </div>
    </li>
  );
}
