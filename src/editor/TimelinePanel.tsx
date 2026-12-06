import { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Music2, Volume2, Flag } from 'lucide-react';
import type { Project } from '@/types/project';
import { buildTimeline, timelineEvents } from '@/timeline/timeline';
import { numberColor } from '@/graphics/layout';
import { Button } from '@/components/ui';
import { formatClock } from '@/utils/format';

/** Línea de tiempo: clips, marcadores de revelación, pista de audio, cursor y zoom. */
export function TimelinePanel({ project, time, onSeek, onSelectClip, selectedClipId }: { project: Project; time: number; onSeek: (t: number) => void; onSelectClip: (id: string) => void; selectedClipId: string | null }) {
  const tl = useMemo(() => buildTimeline(project), [project]);
  const events = useMemo(() => timelineEvents(project, tl), [project, tl]);
  const [zoom, setZoom] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  const pxPerSec = 40 * zoom;
  const width = Math.max(300, tl.duration * pxPerSec);
  const seekFromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(tl.duration, (e.clientX - r.left) / pxPerSec)));
  };
  const ticks = [];
  const tickStep = zoom >= 2 ? 1 : zoom >= 1 ? 2 : 5;
  for (let s = 0; s <= tl.duration; s += tickStep) ticks.push(s);
  return (
    <div className="flex h-full flex-col border-t border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-xs">
        <span className="font-bold text-muted">LÍNEA DE TIEMPO · {formatClock(tl.duration)}</span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-faint tabular-nums">{formatClock(time)}</span>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom(Math.max(0.25, zoom / 1.5))} aria-label="Alejar">
            <ZoomOut size={14} />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setZoom(Math.min(8, zoom * 1.5))} aria-label="Acercar">
            <ZoomIn size={14} />
          </Button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div ref={ref} className="relative h-full select-none" style={{ width }} onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); seekFromEvent(e); }} onPointerMove={(e) => e.buttons === 1 && seekFromEvent(e)}>
          <div className="relative h-5 border-b border-line text-[10px] text-faint">
            {ticks.map((s) => (
              <span key={s} className="absolute top-0.5 border-l border-line-2 pl-1" style={{ left: s * pxPerSec }}>
                {s}s
              </span>
            ))}
          </div>
          {/* Pista de video */}
          <div className="relative mt-1 h-12">
            {tl.segments.map((s) => {
              const clip = s.clipId ? project.clips.find((c) => c.id === s.clipId) : null;
              const color = s.position ? numberColor(project, s.position) : '#555';
              return (
                <button
                  key={s.index}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    onSeek(s.start + 0.01);
                    if (clip) onSelectClip(clip.id);
                  }}
                  className="absolute top-0 h-full overflow-hidden rounded-md border text-left text-[11px] font-bold"
                  style={{ left: s.start * pxPerSec, width: Math.max(4, s.duration * pxPerSec - 2), background: `${color}22`, borderColor: clip?.id === selectedClipId ? '#b8f34c' : `${color}88`, color }}
                >
                  <span className="block truncate px-1.5 pt-1">{s.kind === 'clip' ? `#${s.position}` : s.kind === 'intro' ? 'Intro' : 'Outro'}</span>
                  <span className="block truncate px-1.5 text-[10px] font-medium text-muted">{clip?.name || clip?.originalName}</span>
                </button>
              );
            })}
            {events
              .filter((e) => e.kind === 'nameReveal' || e.kind === 'finalReveal')
              .map((e, i) => (
                <Flag key={i} size={11} className="absolute -top-0.5 text-accent" style={{ left: e.time * pxPerSec - 2 }} aria-label={`Revelación posición ${e.position}`} />
              ))}
          </div>
          {/* Pista de audio */}
          <div className="relative mt-1 h-6">
            {tl.segments.map((s) => {
              const clip = s.clipId ? project.clips.find((c) => c.id === s.clipId) : null;
              const has = clip?.meta?.hasAudio && !clip.muted;
              return (
                <div key={s.index} className="absolute top-0 flex h-full items-center gap-1 rounded bg-info/10 px-1 text-[10px] text-info" style={{ left: s.start * pxPerSec, width: Math.max(2, s.duration * pxPerSec - 2), opacity: has ? 1 : 0.25 }}>
                  <Volume2 size={10} /> {has ? '' : 'sin audio'}
                </div>
              );
            })}
          </div>
          {project.audio.musicId && (
            <div className="relative mt-1 flex h-5 items-center gap-1 rounded bg-warn/10 px-1 text-[10px] text-warn" style={{ width: tl.duration * pxPerSec }}>
              <Music2 size={10} /> Música
            </div>
          )}
          <div className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent" style={{ left: time * pxPerSec }}>
            <div className="-ml-1 h-2 w-2 rotate-45 bg-accent" />
          </div>
        </div>
      </div>
    </div>
  );
}
