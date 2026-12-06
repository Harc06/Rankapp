import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, CheckCircle2, Clapperboard, Download, Save, Share2, Trash2, Wand2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Modal, PageHeader, Progress } from '@/components/ui';
import { db, type ExportRecord } from '@/storage/db';
import { deleteExport, downloadExport, exportBlob, exportResultsZip, isExportAvailable, saveExportAs, shareExport } from '@/services/exports';
import { storeExportBlob } from '@/storage/files';
import { formatBytes, formatDate, formatDuration } from '@/utils/format';
import { ENGINE_LABEL } from '@/compatibility/capabilities';
import { toast } from '@/state/toast';
import { uid } from '@/utils/id';

export default function ExportsPage() {
  const exports = useLiveQuery(() => db.exports.orderBy('createdAt').reverse().toArray(), []);
  const [avail, setAvail] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<{ label: string; value: number } | null>(null);
  const [del, setDel] = useState<ExportRecord[] | null>(null);
  const [preview, setPreview] = useState<{ rec: ExportRecord; url: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const out: Record<string, boolean> = {};
      for (const r of exports ?? []) out[r.id] = await isExportAvailable(r);
      if (alive) setAvail(out);
    })();
    return () => {
      alive = false;
    };
  }, [exports]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const zip = async (recs: ExportRecord[]) => {
    setBusy({ label: 'Creando ZIP (sin recomprimir)…', value: 0 });
    try {
      const r = await exportResultsZip(recs, (d, t) => setBusy({ label: `Añadiendo ${d}/${t}…`, value: d / t }));
      toast.success(r === 'saved' ? 'ZIP guardado' : 'ZIP descargado');
    } catch (e) {
      toast.error('No se pudo crear el ZIP', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const toMp4 = async (rec: ExportRecord) => {
    const blob = await exportBlob(rec);
    if (!blob) return;
    setBusy({ label: 'Convirtiendo WebM a MP4 con FFmpeg WASM…', value: 0 });
    try {
      const { convertToMp4 } = await import('@/engines/ffmpeg/ffmpegEngine');
      const out = await convertToMp4(blob, rec.filename, { crf: 18, preset: 'veryfast', onProgress: (v) => setBusy({ label: 'Convirtiendo WebM a MP4…', value: v }) });
      const id = uid('exp');
      const storage = await storeExportBlob(id, out);
      await db.exports.put({ ...rec, id, filename: rec.filename.replace(/\.webm$/i, '.mp4'), mimeType: 'video/mp4', size: out.size, storage, opfsName: storage === 'opfs' ? id : null, videoCodec: 'avc (FFmpeg)', audioCodec: rec.audioCodec ? 'aac (FFmpeg)' : null, engine: `${rec.engine}+ffmpeg`, createdAt: Date.now(), downloaded: false, notes: [...rec.notes, 'Convertido de WebM a MP4 con FFmpeg WASM.'] });
      toast.success('MP4 creado');
    } catch (e) {
      toast.error('No se pudo convertir', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const sel = (exports ?? []).filter((r) => selected.has(r.id));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Exportaciones"
        subtitle="Videos generados en este dispositivo. Se guardan localmente hasta que los descargues o elimines."
        actions={exports?.length ? <Button onClick={() => void zip(exports.filter((r) => avail[r.id]))} disabled={!!busy}><Archive size={15} /> Descargar todo (ZIP)</Button> : null}
      />
      {busy && <Card className="mb-4 p-3"><p className="mb-1 text-xs text-muted">{busy.label}</p><Progress value={busy.value} /></Card>}
      {sel.length > 0 && (
        <Card className="mb-3 flex flex-wrap items-center gap-2 p-2 pl-4">
          <span className="text-sm">{sel.length} seleccionados</span>
          <div className="flex-1" />
          <Button size="sm" onClick={() => void zip(sel)}><Archive size={14} /> ZIP</Button>
          <Button size="sm" onClick={async () => { for (const r of sel) await downloadExport(r); }}><Download size={14} /> Descargar uno a uno</Button>
          <Button size="sm" variant="danger" onClick={() => setDel(sel)}><Trash2 size={14} /> Eliminar</Button>
        </Card>
      )}
      {exports && exports.length === 0 ? (
        <EmptyState icon={<Clapperboard />} title="Sin exportaciones" text="Los videos que generes aparecerán aquí." />
      ) : (
        <div className="space-y-2">
          {(exports ?? []).map((r) => (
            <Card key={r.id} className="flex flex-wrap items-center gap-3 p-2 pr-3" data-testid="export-row">
              <input type="checkbox" className="ml-2 h-4 w-4" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Seleccionar ${r.filename}`} />
              <button className="h-16 w-10 shrink-0 overflow-hidden rounded-md bg-panel-2" onClick={async () => { const b = await exportBlob(r); if (b) setPreview({ rec: r, url: URL.createObjectURL(b) }); }} aria-label="Reproducir">
                {r.thumbnail && <img src={r.thumbnail} alt="" className="h-full w-full object-cover" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.filename}</p>
                <p className="text-xs text-muted">
                  {r.width}×{r.height} · {r.fps} fps · {formatDuration(r.duration)} · {formatBytes(r.size)} · {r.videoCodec}{r.audioCodec ? ` + ${r.audioCodec}` : ' (sin audio)'}
                </p>
                <p className="text-[11px] text-faint">{formatDate(r.createdAt)} · {ENGINE_LABEL[r.engine] ?? r.engine} · {(r.elapsedMs / 1000).toFixed(1)} s</p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {r.validationOk ? <Badge tone="accent"><CheckCircle2 size={11} /> Validado</Badge> : <Badge tone="warn">Sin validar</Badge>}
                {r.mimeType.includes('webm') && <Badge tone="warn">WebM</Badge>}
                {avail[r.id] === false && <Badge tone="danger">Archivo no disponible</Badge>}
                {r.downloaded && <Badge>Descargado</Badge>}
              </div>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" aria-label="Descargar" disabled={!avail[r.id]} onClick={() => void downloadExport(r)}><Download size={15} /></Button>
                <Button size="icon" variant="ghost" aria-label="Guardar como" disabled={!avail[r.id]} onClick={() => void saveExportAs(r)}><Save size={15} /></Button>
                <Button size="icon" variant="ghost" aria-label="Compartir" disabled={!avail[r.id]} onClick={async () => { const s = await shareExport(r); if (s === 'unsupported') toast.info('Este navegador no permite compartir archivos'); }}><Share2 size={15} /></Button>
                {r.mimeType.includes('webm') && <Button size="icon" variant="ghost" aria-label="Convertir a MP4" disabled={!avail[r.id] || !!busy} onClick={() => void toMp4(r)}><Wand2 size={15} /></Button>}
                <Button size="icon" variant="ghost" aria-label="Eliminar" onClick={() => setDel([r])}><Trash2 size={15} /></Button>
              </div>
              {r.notes.length > 0 && <p className="w-full pl-14 text-[11px] text-muted">{r.notes.join(' · ')}</p>}
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.rec.filename ?? ''}>
        {preview && <video src={preview.url} controls playsInline className="mx-auto max-h-[70dvh] rounded-lg" />}
      </Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title="Eliminar exportaciones" footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancelar</Button><Button variant="danger" onClick={async () => { for (const r of del ?? []) await deleteExport(r); setSelected(new Set()); setDel(null); }}>Eliminar</Button></>}>
        <p className="text-sm text-muted">Se eliminarán {del?.length} video(s) del almacenamiento del navegador. Las copias que ya descargaste no se ven afectadas.</p>
      </Modal>
    </div>
  );
}
