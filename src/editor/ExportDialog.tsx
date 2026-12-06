import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Download, Film, Loader2, Share2, Save, XCircle, AlertTriangle, Smartphone } from 'lucide-react';
import { Badge, Button, Modal, Progress } from '@/components/ui';
import { useQueue } from '@/queue/queue';
import { db } from '@/storage/db';
import { STAGE_LABEL } from '@/components/exportLabels';
import { ENGINE_LABEL, getCapabilities } from '@/compatibility/capabilities';
import { CODEC_LABEL } from '@/engines/codecMeta';
import { downloadExport, saveExportAs, shareExport } from '@/services/exports';
import { formatBytes, formatDuration } from '@/utils/format';
import { toast } from '@/state/toast';
import { navigate } from '@/state/router';

export function ExportDialog({ jobId, onClose }: { jobId: string | null; onClose: () => void }) {
  const active = useQueue((s) => s.active);
  const failure = useQueue((s) => s.lastFailure);
  const job = useLiveQuery(() => (jobId ? db.queue.get(jobId) : undefined), [jobId]);
  const rec = useLiveQuery(() => (job?.exportId ? db.exports.get(job.exportId) : undefined), [job?.exportId]);
  const [ios, setIos] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    void getCapabilities().then((c) => {
      setIos(c.isIOS);
      setCanShare(c.webShareFiles);
    });
  }, []);
  if (!jobId) return null;
  const mine = active?.jobId === jobId ? active : null;
  const p = mine?.progress;
  const elapsed = p ? p.elapsedMs / 1000 : 0;
  const eta = p && p.progress > 0.03 ? (elapsed / p.progress) * (1 - p.progress) : null;
  const done = job?.status === 'completed';
  const failed = job?.status === 'error';
  const cancelled = job?.status === 'cancelled';
  const pending = job?.status === 'pending';
  const fail = failure?.jobId === jobId ? failure : null;

  return (
    <Modal open onClose={onClose} title={done ? 'Video generado' : failed ? 'No se pudo generar el video' : 'Generando video'}>
      <div className="space-y-4" data-testid="export-dialog">
        {mine && (
          <div className="flex gap-3">
            <div className="h-24 w-14 shrink-0 overflow-hidden rounded-lg bg-panel-3">{mine.thumbnail && <img src={mine.thumbnail} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 text-sm">
              <div className="truncate font-bold">{mine.projectName}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge tone="accent">{ENGINE_LABEL[p!.engine]}</Badge>
                <Badge>
                  {mine.width}×{mine.height}
                </Badge>
                <Badge>{mine.fps} FPS</Badge>
              </div>
            </div>
          </div>
        )}
        {pending && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 size={15} className="animate-spin" /> En cola, esperando a que termine el trabajo actual…
          </p>
        )}
        {p && !done && (
          <div>
            <div className="mb-2 flex items-end justify-between">
              <span className="text-sm font-semibold">{STAGE_LABEL[p.stage]}</span>
              <span className="text-2xl font-bold text-accent tabular-nums" data-testid="export-percent">
                {Math.round(p.progress * 100)}%
              </span>
            </div>
            <Progress value={p.progress} />
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <Info label="Fotogramas" value={`${p.frame} / ${p.totalFrames}`} />
              <Info label="Tiempo transcurrido" value={formatDuration(elapsed)} />
              <Info label="Tiempo restante (estimado)" value={eta != null ? `≈ ${formatDuration(eta)}` : '—'} />
              <Info label="Velocidad" value={p.renderFps ? `${p.renderFps.toFixed(1)} fps (${(p.renderFps / (mine?.fps || 30)).toFixed(2)}× tiempo real)` : '—'} />
              {p.bytesWritten > 0 && <Info label="Tamaño generado" value={formatBytes(p.bytesWritten)} />}
            </dl>
            {ios && (
              <p className="mt-3 flex gap-2 rounded-lg border border-warn/30 bg-warn/5 p-2.5 text-[11px] text-warn">
                <Smartphone size={14} className="shrink-0" />
                Mantén Safari abierto y la pantalla encendida. Bloquear el iPhone/iPad o cambiar de app puede suspender el proceso.
              </p>
            )}
          </div>
        )}
        {done && rec && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-accent">
              <CheckCircle2 size={20} /> <span className="font-bold">¡Listo! {rec.filename}</span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <Info label="Resolución" value={`${rec.width}×${rec.height} · ${rec.fps} FPS`} />
              <Info label="Duración" value={formatDuration(rec.duration)} />
              <Info label="Tamaño" value={formatBytes(rec.size)} />
              <Info label="Códecs" value={`${CODEC_LABEL[rec.videoCodec] ?? rec.videoCodec}${rec.audioCodec ? ' + ' + (CODEC_LABEL[rec.audioCodec] ?? rec.audioCodec) : ''}`} />
              <Info label="Motor" value={ENGINE_LABEL[rec.engine] ?? rec.engine} />
              <Info label="Procesado en" value={formatDuration(rec.elapsedMs / 1000)} />
            </dl>
            {rec.notes.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-panel-2 p-2.5 text-[11px] text-muted">
                {rec.notes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            )}
            {rec.storage === 'none' && <p className="text-[11px] text-warn">El archivo solo está en memoria: descárgalo antes de cerrar la página.</p>}
          </div>
        )}
        {(failed || fail) && !done && (
          <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm">
            <div className="flex items-center gap-2 font-bold text-danger">
              <XCircle size={16} /> {job?.error ?? fail?.message}
            </div>
            {fail?.suggestions?.length ? (
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {fail.suggestions.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            ) : null}
            <p className="mt-2 text-xs text-muted">La configuración del proyecto se conservó. Puedes reintentar desde la cola.</p>
          </div>
        )}
        {cancelled && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <AlertTriangle size={15} /> Exportación cancelada.
          </p>
        )}
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {!done && !failed && !cancelled && (
          <Button variant="danger" onClick={() => void useQueue.getState().cancel(jobId)} data-testid="export-cancel">
            Cancelar
          </Button>
        )}
        {done && rec && (
          <>
            {canShare && (
              <Button variant="outline" onClick={async () => {
                const r = await shareExport(rec);
                if (r === 'unsupported') toast.warn('Compartir no disponible', 'Usa Descargar.');
              }}>
                <Share2 size={15} /> {ios ? 'Guardar / Compartir' : 'Compartir'}
              </Button>
            )}
            {'showSaveFilePicker' in window && (
              <Button variant="outline" onClick={() => void saveExportAs(rec).catch(() => {})}>
                <Save size={15} /> Guardar como…
              </Button>
            )}
            <Button variant="primary" data-testid="export-download" onClick={async () => (await downloadExport(rec)) || toast.error('El archivo ya no está disponible')}>
              <Download size={15} /> Descargar MP4
            </Button>
          </>
        )}
        {(done || failed || cancelled) && (
          <Button variant="ghost" onClick={() => navigate(done ? 'exports' : 'queue')}>
            <Film size={15} /> {done ? 'Ver exportaciones' : 'Ir a la cola'}
          </Button>
        )}
      </div>
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-faint">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
