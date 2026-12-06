import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Clapperboard, Cpu, FolderKanban, Layers, ListVideo, Plus, Rocket, Zap } from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, SectionTitle, Stat } from '@/components/ui';
import { db } from '@/storage/db';
import { navigate } from '@/state/router';
import { formatDate, formatBytes } from '@/utils/format';
import { getCapabilities, PROFILE_LABEL, ENGINE_LABEL, type Capabilities } from '@/compatibility/capabilities';
import { estimateStorage, type StorageEstimate } from '@/storage/files';

export default function Dashboard() {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().limit(8).toArray(), []) ?? [];
  const counts = useLiveQuery(async () => ({
    projects: await db.projects.count(),
    exports: await db.exports.count(),
    pending: await db.queue.where('status').equals('pending').count(),
    media: await db.media.count(),
  }), []);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [storage, setStorage] = useState<StorageEstimate | null>(null);
  useEffect(() => {
    void getCapabilities().then(setCaps);
    void estimateStorage().then(setStorage);
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Inicio" subtitle="Crea rankings verticales listos para Shorts, Reels y TikTok. Todo el procesamiento ocurre en tu navegador." />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <ActionCard icon={<Zap />} title="Creación rápida" text="Título, clips, nombres y generar." onClick={() => navigate('quick')} primary testId="go-quick" />
        <ActionCard icon={<Plus />} title="Crear ranking" text="Proyecto completo con editor avanzado." onClick={() => navigate('create')} />
        <ActionCard icon={<Layers />} title="Producción masiva" text="Muchos rankings desde carpetas o CSV." onClick={() => navigate('batch')} />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Proyectos" value={counts?.projects ?? '—'} icon={<FolderKanban size={16} />} />
        <Stat label="Videos exportados" value={counts?.exports ?? '—'} icon={<Clapperboard size={16} />} />
        <Stat label="En cola" value={counts?.pending ?? '—'} icon={<ListVideo size={16} />} />
        <Stat label="Almacenamiento usado" value={storage?.usage != null ? formatBytes(storage.usage) : '—'} hint={storage?.quota ? `de ${formatBytes(storage.quota)} disponibles` : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          <SectionTitle action={<Button variant="ghost" size="sm" onClick={() => navigate('projects')}>Ver todos</Button>}>Proyectos recientes</SectionTitle>
          {projects.length === 0 ? (
            <EmptyState icon={<Rocket />} title="Aún no hay proyectos" text="Empieza con la creación rápida: importa 5 clips y genera tu primer ranking." action={<Button variant="primary" onClick={() => navigate('quick')}>Crear mi primer ranking</Button>} />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {projects.map((p) => (
                <button key={p.id} onClick={() => navigate('editor', p.id)} className="group overflow-hidden rounded-xl border border-line bg-panel text-left transition hover:border-accent/60">
                  <div className="aspect-[9/12] bg-panel-2">
                    {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-3xl font-black text-faint">{p.clips.length}</div>}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="text-[11px] text-muted">{formatDate(p.updatedAt)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        <Card className="h-fit p-4">
          <SectionTitle>Este dispositivo</SectionTitle>
          {caps ? (
            <div className="space-y-2 text-sm">
              <p className="flex items-center justify-between"><span className="text-muted">Perfil</span><Badge tone={caps.profile === 'basic' ? 'warn' : 'accent'}>{PROFILE_LABEL[caps.profile]}</Badge></p>
              <p className="flex items-center justify-between gap-2"><span className="text-muted">Motor</span><span className="text-right text-xs">{ENGINE_LABEL[caps.recommended]}</span></p>
              <p className="flex items-center justify-between"><span className="text-muted">Navegador</span><span className="text-xs">{caps.browser}</span></p>
              {caps.notes.slice(0, 3).map((n, i) => <p key={i} className="rounded-lg bg-panel-2 p-2 text-xs text-muted">{n}</p>)}
              <Button size="sm" variant="ghost" className="w-full" onClick={() => navigate('diagnostics')}><Cpu size={14} /> Diagnóstico completo</Button>
            </div>
          ) : (
            <p className="text-sm text-muted">Detectando capacidades…</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function ActionCard({ icon, title, text, onClick, primary, testId }: { icon: React.ReactNode; title: string; text: string; onClick: () => void; primary?: boolean; testId?: string }) {
  return (
    <button onClick={onClick} data-testid={testId} className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${primary ? 'border-accent bg-accent text-accent-ink hover:brightness-105' : 'border-line bg-panel hover:border-accent/60'}`}>
      <span className={`rounded-xl p-2 ${primary ? 'bg-black/10' : 'bg-panel-2 text-accent'}`}>{icon}</span>
      <span>
        <span className="block font-bold">{title}</span>
        <span className={`text-xs ${primary ? 'text-accent-ink/80' : 'text-muted'}`}>{text}</span>
      </span>
    </button>
  );
}
