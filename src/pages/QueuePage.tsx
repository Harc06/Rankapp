import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, ListVideo, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, Progress } from '@/components/ui';
import { db } from '@/storage/db';
import { useQueue } from '@/queue/queue';
import { useSettings } from '@/services/settings';
import { STAGE_LABEL, STATUS_LABEL, STATUS_TONE } from '@/components/exportLabels';
import { formatClock, formatDate } from '@/utils/format';
import { navigate } from '@/state/router';

export default function QueuePage() {
  const jobs = useLiveQuery(() => db.queue.orderBy('order').toArray(), []);
  const q = useQueue();
  const paused = useSettings((s) => s.settings.queuePaused);
  const pending = (jobs ?? []).filter((j) => j.status === 'pending');
  const finished = (jobs ?? []).filter((j) => ['completed', 'cancelled', 'error', 'interrupted'].includes(j.status));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Cola de renderizado"
        subtitle="Se procesa un video a la vez en este navegador. Mantén la pestaña abierta: si la cierras, el trabajo en curso quedará como «Interrumpido»."
        actions={
          <>
            <Button onClick={() => void q.setPaused(!paused)}>{paused ? <><Play size={15} /> Reanudar</> : <><Pause size={15} /> Pausar después del actual</>}</Button>
            {!q.running && pending.length > 0 && !paused && <Button variant="primary" onClick={() => q.start()}><Play size={15} /> Iniciar</Button>}
            {finished.length > 0 && <Button variant="ghost" onClick={() => void q.clearFinished()}>Limpiar finalizados</Button>}
          </>
        }
      />
      {paused && <Card className="mb-3 border-warn/40 p-3 text-sm text-warn">La cola está en pausa: no se iniciarán trabajos nuevos.</Card>}
      {jobs && jobs.length === 0 ? (
        <EmptyState icon={<ListVideo />} title="La cola está vacía" text="Envía proyectos desde «Mis proyectos» o «Producción masiva»." />
      ) : (
        <div className="space-y-2">
          {(jobs ?? []).map((j) => {
            const active = q.active?.jobId === j.id ? q.active : null;
            const pIdx = pending.findIndex((x) => x.id === j.id);
            return (
              <Card key={j.id} className="p-3" data-testid="queue-row">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <button className="truncate text-left font-semibold hover:text-accent" onClick={() => navigate('editor', j.projectId)}>{j.projectName}</button>
                    <p className="text-[11px] text-faint">Añadido {formatDate(j.createdAt)}{j.engine ? ` · ${j.engine}` : ''}</p>
                  </div>
                  <Badge tone={STATUS_TONE[j.status]}>{STATUS_LABEL[j.status]}</Badge>
                  <div className="flex gap-1">
                    {j.status === 'pending' && (
                      <>
                        <Button size="icon" variant="ghost" aria-label="Subir" disabled={pIdx <= 0} onClick={() => void q.move(j.id, -1)}><ArrowUp size={14} /></Button>
                        <Button size="icon" variant="ghost" aria-label="Bajar" disabled={pIdx === pending.length - 1} onClick={() => void q.move(j.id, 1)}><ArrowDown size={14} /></Button>
                      </>
                    )}
                    {active && <Button size="sm" variant="danger" onClick={() => void q.cancel(j.id)}><X size={14} /> Cancelar</Button>}
                    {['error', 'cancelled', 'interrupted'].includes(j.status) && <Button size="icon" variant="ghost" aria-label="Reintentar" onClick={() => void q.retry(j.id)}><RotateCcw size={14} /></Button>}
                    {!active && j.status !== 'preparing' && <Button size="icon" variant="ghost" aria-label="Quitar" onClick={() => void q.remove(j.id)}><Trash2 size={14} /></Button>}
                  </div>
                </div>
                {active && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-muted">
                      <span>{STAGE_LABEL[active.progress.stage]} · {active.progress.frame}/{active.progress.totalFrames} fotogramas</span>
                      <span>{Math.round(active.progress.progress * 100)}% · {active.progress.renderFps > 0 ? `quedan ~${formatClock((active.progress.totalFrames - active.progress.frame) / active.progress.renderFps)}` : '…'}</span>
                    </div>
                    <Progress value={active.progress.progress} />
                  </div>
                )}
                {!active && j.status !== 'pending' && j.status !== 'completed' && j.progress > 0 && j.progress < 1 && <Progress value={j.progress} className="mt-2 opacity-50" />}
                {j.error && <p className="mt-2 text-xs text-danger">{j.error}</p>}
                {j.status === 'completed' && <Button size="sm" variant="ghost" className="mt-1" onClick={() => navigate('exports')}>Ver en Exportaciones</Button>}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
