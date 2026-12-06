import { loadFontFiles } from '@/core/fonts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, ChevronLeft, ChevronRight, Grid3x3, Move } from 'lucide-react';
import type { Project } from '@/types/project';
import { PreviewPlayer } from '@/rendering/player';
import { resolveMedia } from '@/engines';
import { buildTimeline } from '@/timeline/timeline';
import { Button, cn } from '@/components/ui';
import { formatClock } from '@/utils/format';
import { safeZoneOf, useSettings } from '@/services/settings';
import { numberColor } from '@/graphics/layout';

interface Props {
  project: Project;
  onTime?: (t: number) => void;
  seekTo?: { t: number; n: number } | null;
  onDragEdit?: (fn: (p: Project) => Project, coalesce: string) => void;
  className?: string;
  maxHeight?: string;
}

/** Vista previa fiel: mismo motor de composición que la exportación, a menor resolución. */
export function PreviewPanel({ project, onTime, seekTo, onDragEdit, className, maxHeight = '70dvh' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<PreviewPlayer | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const settings = useSettings((s) => s.settings);
  const [guides, setGuides] = useState(settings.showGuides);
  const [current, setCurrent] = useState<number | null>(null);
  const timeline = useMemo(() => buildTimeline(project), [project]);
  const scale = settings.previewScale;
  const W = Math.max(180, Math.round(project.export.width * scale));
  const H = Math.max(320, Math.round(project.export.height * scale));

  useEffect(() => {
    const c = canvasRef.current!;
    const pl = new PreviewPlayer(c, project, resolveMedia, {});
    playerRef.current = pl;
    pl.onTime = (time, st) => {
      setT(time);
      setCurrent(st.currentPosition);
      onTime?.(time);
    };
    pl.onEnded = () => setPlaying(false);
    void pl.ready().then(() => pl.seek(pl.currentTime));
    return () => {
      pl.dispose();
      playerRef.current = null;
    };
    // El reproductor se crea una vez por tamaño de lienzo; los cambios de proyecto se aplican con setProject.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H]);

  useEffect(() => {
    playerRef.current?.setProject(project);
  }, [project]);

  // Fuente de emoji incluida: carga solo los subconjuntos necesarios y vuelve a dibujar.
  const emojiKey = project.style.emojiFont === 'bundled' ? JSON.stringify([project.title, project.subtitle, project.intro.text, project.outro.text, project.clips.map((c) => c.name)]) : '';
  useEffect(() => {
    if (!emojiKey) return;
    let alive = true;
    void import('@/core/emojiFont').then(async ({ emojiFilesForProject }) => {
      const files = emojiFilesForProject(project);
      if (!files.length) return;
      await loadFontFiles(files);
      if (alive) {
        playerRef.current?.setProject(project);
        void playerRef.current?.seek(playerRef.current.currentTime);
      }
    }).catch((e) => console.warn('[emoji]', e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emojiKey]);

  useEffect(() => {
    playerRef.current?.setGuides(guides ? { safe: safeZoneOf(settings), showGrid: true } : null);
  }, [guides, settings]);

  useEffect(() => {
    if (seekTo) void playerRef.current?.seek(seekTo.t);
  }, [seekTo]);

  const toggle = () => {
    const pl = playerRef.current;
    if (!pl) return;
    if (pl.isPlaying) {
      pl.pause();
      setPlaying(false);
    } else {
      pl.play();
      setPlaying(true);
    }
  };
  const seek = (time: number) => void playerRef.current?.seek(time);
  const step = 1 / project.export.fps;

  // Arrastre de elementos sobre el lienzo (título, columna de números, encuadre del clip actual).
  const drag = useRef<{ x: number; y: number; region: 'title' | 'numbers' | 'video'; clipId: string | null } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onDragEdit) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    const s = project.style;
    const region = ny < s.title.headerHeight ? 'title' : nx < s.numbers.x + 0.12 ? 'numbers' : 'video';
    const seg = timeline.clipSegments.find((sg) => sg.position === current);
    drag.current = { x: e.clientX, y: e.clientY, region, clipId: seg?.clipId ?? null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || !onDragEdit) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - d.x) / r.width;
    const dy = (e.clientY - d.y) / r.height;
    if (Math.abs(dx) + Math.abs(dy) < 0.002) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.region === 'title') onDragEdit((p) => ({ ...p, style: { ...p.style, title: { ...p.style.title, offsetY: clamp(p.style.title.offsetY + dy, -0.3, 0.3) } } }), 'drag-title');
    else if (d.region === 'numbers')
      onDragEdit((p) => ({ ...p, style: { ...p.style, numbers: { ...p.style.numbers, x: clamp(p.style.numbers.x + dx, 0, 0.6), top: clamp(p.style.numbers.top + dy, 0, 0.9), bottom: clamp(p.style.numbers.bottom + dy, 0.1, 1) } } }), 'drag-numbers');
    else if (d.clipId) onDragEdit((p) => ({ ...p, clips: p.clips.map((c) => (c.id === d.clipId ? { ...c, transform: { ...c.transform, x: clamp(c.transform.x + dx, -1, 1), y: clamp(c.transform.y + dy, -1, 1) } } : c)) }), `drag-video-${d.clipId}`);
  };
  const onPointerUp = () => (drag.current = null);

  return (
    <div className={cn('flex flex-col items-center', className)}>
      <div className="checker relative overflow-hidden rounded-xl border border-line shadow-2xl" style={{ aspectRatio: `${project.export.width} / ${project.export.height}`, maxHeight, height: maxHeight, maxWidth: '100%' }}>
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className={cn('block h-full w-full', onDragEdit && 'cursor-move touch-none')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={() => !onDragEdit && toggle()}
          data-testid="preview-canvas"
          aria-label="Vista previa del video"
        />
        {timeline.errors.length > 0 && (
          <div className="absolute inset-x-2 bottom-2 rounded-lg bg-black/75 p-2 text-[11px] text-warn">{timeline.errors[0]}</div>
        )}
      </div>

      {/* Controles */}
      <div className="mt-3 w-full max-w-md">
        <div className="relative h-6">
          <input type="range" min={0} max={Math.max(0.01, timeline.duration)} step={0.01} value={t} onChange={(e) => seek(Number(e.target.value))} className="absolute inset-0 w-full" aria-label="Posición de reproducción" />
        </div>
        <div className="flex h-2 w-full overflow-hidden rounded">
          {timeline.clipSegments.map((s) => (
            <button
              key={s.index}
              title={`Posición ${s.position}`}
              onClick={() => seek(s.start + 0.001)}
              className="h-full border-r border-bg"
              style={{ width: `${(s.duration / Math.max(0.01, timeline.duration)) * 100}%`, background: numberColor(project, s.position!), opacity: current === s.position ? 1 : 0.45 }}
            />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-1 gap-y-2">
          <span className="w-16 shrink-0 font-mono text-xs whitespace-nowrap text-muted tabular-nums">{formatClock(t)}</span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => seek(0)} aria-label="Inicio">
              <SkipBack size={16} />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => seek(t - step)} aria-label="Fotograma anterior">
              <ChevronLeft size={18} />
            </Button>
            <Button variant="primary" size="icon" className="h-11 w-11 rounded-full" onClick={toggle} aria-label={playing ? 'Pausar' : 'Reproducir'} data-testid="play-toggle">
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => seek(t + step)} aria-label="Fotograma siguiente">
              <ChevronRight size={18} />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => seek(timeline.duration)} aria-label="Final">
              <SkipForward size={16} />
            </Button>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-1">
            <select
              value={rate}
              onChange={(e) => {
                const r = Number(e.target.value);
                setRate(r);
                playerRef.current?.setRate(r);
              }}
              className="h-8 rounded-lg border border-line bg-panel-2 px-1 text-xs"
              aria-label="Velocidad de previsualización"
            >
              {[0.25, 0.5, 1, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
            <Button variant={guides ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => setGuides(!guides)} aria-label="Guías y zonas seguras" title="Guías y zonas seguras">
              <Grid3x3 size={15} />
            </Button>
          </div>
        </div>
        <div className="mt-1 text-center text-[11px] text-faint">
          {formatClock(timeline.duration)} total · vista previa a {W}×{H}
          {onDragEdit && (
            <span className="ml-1 inline-flex items-center gap-1">
              · <Move size={11} /> arrastra el título, los números o el video
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
