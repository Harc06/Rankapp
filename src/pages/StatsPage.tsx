import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Trash2 } from 'lucide-react';
import { Button, Card, EmptyState, PageHeader, SectionTitle, Stat } from '@/components/ui';
import { db } from '@/storage/db';
import { formatBytes, formatDuration } from '@/utils/format';
import { ENGINE_LABEL } from '@/compatibility/capabilities';

/** Estadísticas calculadas SOLO a partir de eventos reales registrados localmente. Sin telemetría. */
export default function StatsPage() {
  const data = useLiveQuery(async () => {
    const [events, templates, channels] = await Promise.all([db.stats.toArray(), db.templates.toArray(), db.channels.toArray()]);
    return { events, templates, channels };
  }, []);
  if (!data) return null;
  const { events, templates, channels } = data;
  const ok = events.filter((e) => e.type === 'export-success');
  const failed = events.filter((e) => e.type === 'export-failed').length;
  const cancelled = events.filter((e) => e.type === 'export-cancelled').length;
  const created = events.filter((e) => e.type === 'project-created').length;
  const totalDur = ok.reduce((s, e) => s + (e.duration ?? 0), 0);
  const totalTime = ok.reduce((s, e) => s + (e.elapsedMs ?? 0), 0);
  const totalSize = ok.reduce((s, e) => s + (e.size ?? 0), 0);
  const speed = totalTime > 0 ? totalDur / (totalTime / 1000) : 0;

  const count = <K extends 'templateId' | 'channelId' | 'engine'>(k: K) => {
    const m = new Map<string, number>();
    for (const e of ok) {
      const v = e[k];
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const resolutions = new Map<string, number>();
  for (const e of ok) if (e.width && e.height) resolutions.set(`${e.width}×${e.height}@${e.fps}`, (resolutions.get(`${e.width}×${e.height}@${e.fps}`) ?? 0) + 1);

  const days = new Map<string, number>();
  const now = Date.now();
  for (let i = 13; i >= 0; i--) days.set(new Date(now - i * 864e5).toISOString().slice(0, 10), 0);
  for (const e of ok) {
    const d = new Date(e.at).toISOString().slice(0, 10);
    if (days.has(d)) days.set(d, days.get(d)! + 1);
  }
  const maxDay = Math.max(1, ...days.values());

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Estadísticas"
        subtitle="Datos reales de este navegador. No se envía ninguna telemetría."
        actions={events.length ? <Button variant="ghost" onClick={() => { if (confirm('¿Borrar todas las estadísticas locales?')) void db.stats.clear(); }}><Trash2 size={15} /> Reiniciar</Button> : null}
      />
      {events.length === 0 ? (
        <EmptyState icon={<BarChart3 />} title="Aún no hay datos" text="Las estadísticas aparecerán cuando crees proyectos y exportes videos." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Videos exportados" value={ok.length} hint={`${failed} con error · ${cancelled} cancelados`} />
            <Stat label="Proyectos creados" value={created} />
            <Stat label="Duración total generada" value={formatDuration(totalDur)} hint={formatBytes(totalSize)} />
            <Stat label="Velocidad media" value={speed ? `${speed.toFixed(2)}×` : '—'} hint="segundos de video por segundo de proceso" />
          </div>
          <Card className="mb-5 p-4">
            <SectionTitle>Exportaciones · últimos 14 días</SectionTitle>
            <div className="flex h-32 items-end gap-1.5">
              {[...days.entries()].map(([d, n]) => (
                <div key={d} className="flex flex-1 flex-col items-center gap-1" title={`${d}: ${n}`}>
                  <span className="text-[10px] text-muted">{n || ''}</span>
                  <div className="w-full rounded-t bg-accent" style={{ height: `${(n / maxDay) * 100}%`, minHeight: n ? 3 : 1, opacity: n ? 1 : 0.15 }} />
                  <span className="text-[9px] text-faint">{d.slice(8)}</span>
                </div>
              ))}
            </div>
          </Card>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Ranking title="Plantillas" rows={count('templateId').map(([k, v]) => [templates.find((t) => t.id === k)?.name ?? k, v])} />
            <Ranking title="Canales" rows={count('channelId').map(([k, v]) => [channels.find((c) => c.id === k)?.name ?? k, v])} />
            <Ranking title="Motores" rows={count('engine').map(([k, v]) => [ENGINE_LABEL[k] ?? k, v])} />
            <Ranking title="Formatos" rows={[...resolutions.entries()].sort((a, b) => b[1] - a[1])} />
          </div>
        </>
      )}
    </div>
  );
}

function Ranking({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card className="p-4">
      <SectionTitle>{title}</SectionTitle>
      {rows.length === 0 ? <p className="text-xs text-muted">Sin datos</p> : (
        <div className="space-y-2">
          {rows.slice(0, 6).map(([k, v]) => (
            <div key={k}>
              <div className="flex justify-between text-xs"><span className="truncate">{k}</span><span className="text-muted">{v}</span></div>
              <div className="mt-0.5 h-1.5 rounded-full bg-panel-3"><div className="h-full rounded-full bg-accent" style={{ width: `${(v / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
