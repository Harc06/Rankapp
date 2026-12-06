import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clapperboard, Link2, Redo2, Undo2, Check, Loader2, AlertTriangle } from 'lucide-react';
import { useRouter, navigate } from '@/state/router';
import { useEditor } from './editorStore';
import { Button, cn, Field, Input, Segmented, Select } from '@/components/ui';
import { ClipImporter } from './ClipImporter';
import { ClipList } from './ClipList';
import { PreviewPanel } from './PreviewPanel';
import { Inspector, INSPECTOR_TABS, type InspectorTab } from './inspector/Inspector';
import { TimelinePanel } from './TimelinePanel';
import { ExportDialog } from './ExportDialog';
import { TemplatePicker } from './TemplatePicker';
import { assignMediaToProject } from './clipAssign';
import { useSettings } from '@/services/settings';
import { applyTemplate } from '@/services/templates';
import { missingMedia, resizePositions } from '@/services/projects';
import { buildTimeline } from '@/timeline/timeline';
import { useQueue } from '@/queue/queue';
import { toast } from '@/state/toast';
import type { Clip, Project } from '@/types/project';
import { relinkMedia, importFile } from '@/services/media';
import { db } from '@/storage/db';
import { useIsDesktop } from '@/hooks/useMediaQuery';

type MobileTab = 'clips' | InspectorTab | 'template';

export default function EditorPage() {
  const { route } = useRouter();
  const { project, load, update, undo, redo, past, future, dirty, selectedClipId, select, currentTime, setTime, close } = useEditor();
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<InspectorTab>('title');
  const [mobileTab, setMobileTab] = useState<MobileTab>('clips');
  const [seekTo, setSeekTo] = useState<{ t: number; n: number } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [missing, setMissing] = useState<Clip[]>([]);
  const meaning = useSettings((s) => s.settings.fileNumberMeaning);
  const relinkRef = useRef<HTMLInputElement>(null);
  const desktop = useIsDesktop();

  useEffect(() => {
    if (!route.id) return;
    void load(route.id).then((ok) => setNotFound(!ok));
    return () => close();
  }, [route.id, load, close]);

  useEffect(() => {
    if (!project) return;
    void missingMedia(project).then((m) => setMissing(m.filter((c) => c.mediaId)));
    // Solo al abrir el proyecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const timeline = useMemo(() => (project ? buildTimeline(project) : null), [project]);
  if (notFound) return <div className="p-8">Proyecto no encontrado. <Button onClick={() => navigate('projects')}>Mis proyectos</Button></div>;
  if (!project || !timeline) return <div className="p-8 text-sm text-muted">Cargando proyecto…</div>;
  const selectedClip = project.clips.find((c) => c.id === selectedClipId) ?? null;

  const seek = (t: number) => setSeekTo({ t, n: Date.now() });
  const generate = async () => {
    if (timeline.errors.length) {
      toast.error('El proyecto no está listo', timeline.errors[0]);
      return;
    }
    await useEditor.getState().save();
    const [id] = await useQueue.getState().enqueue([project.id], { front: true, start: true });
    setJobId(id);
  };

  const relink = async (files: File[]) => {
    let p = project;
    const pending = [...missing];
    for (const f of files) {
      const target = pending.find((c) => c.originalName === f.name) ?? pending[0];
      if (!target) break;
      try {
        if (target.mediaId && (await db.media.get(target.mediaId))) await relinkMedia(target.mediaId, f);
        else {
          const r = await importFile(f);
          p = { ...p, clips: p.clips.map((c) => (c.id === target.id ? { ...c, mediaId: r.asset.id, meta: r.asset.meta } : c)) };
        }
        pending.splice(pending.indexOf(target), 1);
      } catch (e) {
        toast.error('No se pudo reasociar', (e as Error).message);
      }
    }
    if (p !== project) update(() => p);
    setMissing(pending);
    if (!pending.length) toast.success('Archivos reasociados');
    seek(currentTime);
  };

  const clipsPanel = (
    <div className="space-y-4">
      <ClipImporter
        compact
        onImported={(items) => {
          const assets = items.map((i) => i.asset).filter((a) => a.kind === 'video' || a.kind === 'image');
          if (!assets.length) return;
          const r = assignMediaToProject(project, assets, meaning);
          update(() => r.project);
          r.warnings.forEach((w) => toast.warn('Importación', w));
        }}
      />
      <ClipList project={project} onChange={update} selectedId={selectedClipId} onSelect={(id) => {
        select(id);
        const seg = timeline.clipSegments.find((s) => s.clipId === id);
        if (seg) seek(seg.start + 0.01);
      }} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Posiciones">
          <Select value={project.clips.length} onChange={(e) => update((p) => resizePositions(p, Number(e.target.value)))}>
            {Array.from({ length: 19 }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>
                TOP {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Orden de reproducción">
          <Select value={project.timing.order} onChange={(e) => update((p) => ({ ...p, timing: { ...p.timing, order: e.target.value as Project['timing']['order'] } }))}>
            <option value="descending">{project.clips.length} → 1 (recomendado)</option>
            <option value="ascending">1 → {project.clips.length}</option>
          </Select>
        </Field>
      </div>
      <Field label="Los números en los nombres de archivo indican…">
        <Segmented value={meaning} onChange={(v) => void useSettings.getState().update({ fileNumberMeaning: v })} options={[{ value: 'position', label: 'Posición del ranking' }, { value: 'playback', label: 'Orden de reproducción' }]} />
      </Field>
    </div>
  );

  const topBar = (
    <div className="safe-top flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
      <Button variant="ghost" size="icon" onClick={() => navigate('projects')} aria-label="Volver">
        <ArrowLeft size={18} />
      </Button>
      <Input value={project.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }), 'name')} className="h-9 max-w-xs border-transparent bg-transparent font-bold hover:border-line" aria-label="Nombre interno del proyecto" />
      <span className="hidden items-center gap-1 text-[11px] text-faint sm:flex">
        {dirty ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />} {dirty ? 'Guardando…' : 'Guardado'}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="icon" disabled={!past.length} onClick={undo} aria-label="Deshacer" title="Deshacer (Ctrl+Z)">
          <Undo2 size={16} />
        </Button>
        <Button variant="ghost" size="icon" disabled={!future.length} onClick={redo} aria-label="Rehacer" title="Rehacer (Ctrl+Shift+Z)">
          <Redo2 size={16} />
        </Button>
        <Button variant="primary" onClick={() => void generate()} data-testid="generate" className="hidden sm:inline-flex">
          <Clapperboard size={16} /> GENERAR VIDEO
        </Button>
      </div>
    </div>
  );

  const banner = missing.length > 0 && (
    <div className="flex flex-wrap items-center gap-2 border-b border-warn/30 bg-warn/10 px-4 py-2 text-xs text-warn">
      <AlertTriangle size={14} /> El proyecto necesita volver a asociar {missing.length} video(s): {missing.map((c) => c.originalName || `#${c.position}`).join(', ')}.
      <input ref={relinkRef} type="file" multiple accept="video/*,image/*" className="hidden" onChange={(e) => void relink(Array.from(e.target.files ?? [])).finally(() => (e.target.value = ''))} />
      <Button size="sm" variant="outline" onClick={() => relinkRef.current?.click()}>
        <Link2 size={13} /> Reasociar archivos
      </Button>
    </div>
  );

  const tabs = (
    <div className="flex gap-1 overflow-x-auto border-b border-line px-2 py-1.5">
      {INSPECTOR_TABS.map((t) => (
        <button key={t.id} onClick={() => setTab(t.id)} className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap', tab === t.id ? 'bg-panel-3 text-text' : 'text-muted hover:text-text')}>
          {t.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      {topBar}
      {banner}
      {/* Escritorio: cuatro áreas */}
      {desktop ? (
      <div className="grid min-h-0 flex-1 grid-cols-[340px_1fr_360px] grid-rows-[1fr_190px]">
        <aside className="row-span-1 overflow-y-auto border-r border-line p-4">{clipsPanel}</aside>
        <section className="flex min-h-0 items-center justify-center overflow-hidden p-4">
          <PreviewPanel project={project} onTime={setTime} seekTo={seekTo} onDragEdit={update} maxHeight="calc(100dvh - 380px)" />
        </section>
        <aside className="row-span-2 flex min-h-0 flex-col border-l border-line">
          {tabs}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'title' && (
              <div className="border-b border-line p-4">
                <div className="mb-2 text-xs font-bold tracking-wider text-muted uppercase">Plantilla</div>
                <TemplatePicker value={project.templateId} onChange={(t) => update((p) => applyTemplate(p, t))} />
              </div>
            )}
            <Inspector project={project} update={update} tab={tab} selectedClip={selectedClip} />
          </div>
        </aside>
        <div className="col-span-2 min-h-0">
          <TimelinePanel project={project} time={currentTime} onSeek={seek} onSelectClip={(id) => select(id)} selectedClipId={selectedClipId} />
        </div>
      </div>

      ) : (
      /* Móvil / tablet vertical: editor vertical con paneles plegables */
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-line bg-bg px-2 py-3">
          <PreviewPanel project={project} onTime={setTime} seekTo={seekTo} onDragEdit={update} maxHeight="38dvh" />
        </div>
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-panel px-2 py-1.5">
          {([{ id: 'clips', label: 'Clips' }, { id: 'template', label: 'Plantilla' }, ...INSPECTOR_TABS] as { id: MobileTab; label: string }[]).map((t) => (
            <button key={t.id} onClick={() => setMobileTab(t.id)} className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap', mobileTab === t.id ? 'bg-accent text-accent-ink' : 'text-muted')}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-panel">
          {mobileTab === 'clips' ? (
            <div className="p-3">{clipsPanel}</div>
          ) : mobileTab === 'template' ? (
            <div className="p-3">
              <TemplatePicker layout="grid" value={project.templateId} onChange={(t) => update((p) => applyTemplate(p, t))} />
            </div>
          ) : (
            <Inspector project={project} update={update} tab={mobileTab} selectedClip={selectedClip ?? project.clips[0]} />
          )}
        </div>
        <div className="safe-bottom shrink-0 border-t border-line bg-panel p-3">
          <Button variant="primary" size="lg" className="w-full" onClick={() => void generate()} data-testid="generate-mobile">
            <Clapperboard size={18} /> GENERAR VIDEO
          </Button>
        </div>
      </div>
      )}
      <ExportDialog jobId={jobId} onClose={() => setJobId(null)} />
    </div>
  );
}
