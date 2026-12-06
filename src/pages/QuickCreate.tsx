import { useEffect, useMemo, useState } from 'react';
import { Clapperboard, Settings2, Sparkles } from 'lucide-react';
import { Button, Card, Input, PageHeader } from '@/components/ui';
import { ClipImporter } from '@/editor/ClipImporter';
import { ClipList } from '@/editor/ClipList';
import { TemplatePicker } from '@/editor/TemplatePicker';
import { PreviewPanel } from '@/editor/PreviewPanel';
import { ExportDialog } from '@/editor/ExportDialog';
import { assignMediaToProject } from '@/editor/clipAssign';
import { useEditor } from '@/editor/editorStore';
import { createProject } from '@/services/projects';
import { applyTemplate } from '@/services/templates';
import { useSettings } from '@/services/settings';
import { buildTimeline } from '@/timeline/timeline';
import { useQueue } from '@/queue/queue';
import { navigate } from '@/state/router';
import { toast } from '@/state/toast';
import { db } from '@/storage/db';
import { plainText } from '@/graphics/text';

/** Modo de creación rápida: título → clips → nombres → orden → plantilla → vista previa → GENERAR. */
export default function QuickCreate() {
  const { project, update, setProject, close } = useEditor();
  const [title, setTitle] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const meaning = useSettings((s) => s.settings.fileNumberMeaning);
  const defaultTpl = useSettings((s) => s.settings.defaultTemplateId);
  const timeline = useMemo(() => (project ? buildTimeline(project) : null), [project]);

  useEffect(() => () => close(), [close]);

  const step = !project ? 1 : project.clips.every((c) => c.mediaId) ? 3 : 2;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Creación rápida" subtitle="Un video en pocos pasos. Los ajustes avanzados se heredan de la plantilla." />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card className="p-4">
            <Step n={1} label="Título del ranking" done={!!(project?.title || title)} />
            <Input
              value={project ? project.title : title}
              placeholder="TOP 5 FUNNIEST CAT MOMENTS"
              onChange={(e) => (project ? update((p) => ({ ...p, title: e.target.value, name: plainText(e.target.value) || p.name }), 'title') : setTitle(e.target.value))}
              className="h-12 text-base font-bold"
              data-testid="quick-title"
            />
          </Card>
          <Card className="p-4">
            <Step n={2} label="Selecciona tus clips" done={step >= 3} />
            <ClipImporter
              onImported={async (items) => {
                const assets = items.map((i) => i.asset).filter((a) => a.kind === 'video' || a.kind === 'image');
                if (!assets.length) return;
                let p = project;
                if (!p) {
                  p = await createProject({ name: plainText(title) || 'Ranking rápido', title: title || `TOP ${Math.max(2, Math.min(20, assets.length))}`, count: Math.max(2, Math.min(20, assets.length)), templateId: defaultTpl });
                }
                const r = assignMediaToProject(p, assets, meaning);
                if (!project) {
                  setProject(r.project);
                  await db.projects.put(r.project);
                } else update(() => r.project);
                r.warnings.forEach((w) => toast.warn('Importación', w));
              }}
            />
          </Card>
          {project && (
            <>
              <Card className="p-4">
                <Step n={3} label="Nombres y orden (el 1 se reproduce al final)" done={project.clips.every((c) => c.name.trim())} />
                <ClipList project={project} onChange={update} compact />
              </Card>
              <Card className="p-4">
                <Step n={4} label="Plantilla" done />
                <TemplatePicker value={project.templateId} onChange={(t) => update((p) => applyTemplate(p, t))} />
              </Card>
            </>
          )}
        </div>
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Card className="p-4">
            <Step n={5} label="Vista previa" done={false} />
            {project ? (
              <PreviewPanel project={project} maxHeight="52dvh" />
            ) : (
              <div className="flex aspect-[9/16] max-h-[52dvh] items-center justify-center rounded-xl border border-dashed border-line text-center text-sm text-muted">
                <div>
                  <Sparkles className="mx-auto mb-2 text-accent" />
                  Importa tus clips para ver el ranking
                </div>
              </div>
            )}
          </Card>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!project || !!timeline?.errors.length}
            data-testid="quick-generate"
            onClick={async () => {
              if (!project) return;
              await useEditor.getState().save();
              const [id] = await useQueue.getState().enqueue([project.id], { front: true, start: true });
              setJobId(id);
            }}
          >
            <Clapperboard size={18} /> GENERAR VIDEO
          </Button>
          {timeline?.errors.length ? <p className="text-center text-xs text-warn">{timeline.errors[0]}</p> : null}
          {project && (
            <Button variant="ghost" className="w-full" onClick={async () => {
              await useEditor.getState().save();
              navigate('editor', project.id);
            }}>
              <Settings2 size={15} /> Abrir en el editor avanzado
            </Button>
          )}
        </div>
      </div>
      <ExportDialog jobId={jobId} onClose={() => setJobId(null)} />
    </div>
  );
}

function Step({ n, label, done }: { n: number; label: string; done: boolean }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-sm font-bold">
      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${done ? 'bg-accent text-accent-ink' : 'bg-panel-3 text-muted'}`}>{n}</span>
      {label}
    </div>
  );
}


