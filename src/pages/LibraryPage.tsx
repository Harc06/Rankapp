import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Film, ImageIcon, Music, Search, Star, Trash2, Type, Upload, Wand2 } from 'lucide-react';
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Progress, Segmented, Textarea } from '@/components/ui';
import { db, type MediaAsset, type MediaKind } from '@/storage/db';
import { deleteMedia, importFiles, importFile } from '@/services/media';
import { getMediaBlob } from '@/storage/files';
import { formatBytes, formatDuration } from '@/utils/format';
import { orientationOf } from '@/media/probe';
import { toast } from '@/state/toast';

const KIND_ICON: Record<MediaKind, React.ReactNode> = { video: <Film size={14} />, image: <ImageIcon size={14} />, audio: <Music size={14} />, font: <Type size={14} /> };

export default function LibraryPage() {
  const media = useLiveQuery(() => db.media.orderBy('createdAt').reverse().toArray(), []);
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const [kind, setKind] = useState<'all' | MediaKind>('all');
  const [q, setQ] = useState('');
  const [fav, setFav] = useState(false);
  const [sel, setSel] = useState<MediaAsset | null>(null);
  const [del, setDel] = useState<MediaAsset | null>(null);
  const [busy, setBusy] = useState<{ label: string; value: number } | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  const usage = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of projects) {
      const ids = [...p.clips.map((c) => c.mediaId), p.audio.musicId, p.intro.mediaId, p.outro.mediaId];
      for (const id of ids) if (id) m.set(id, [...(m.get(id) ?? []), p.name]);
    }
    return m;
  }, [projects]);

  const list = (media ?? []).filter((m) => (kind === 'all' || m.kind === kind) && (!fav || m.favorite) && (!q || `${m.name} ${m.tags.join(' ')} ${m.category}`.toLowerCase().includes(q.toLowerCase())));

  const convert = async (m: MediaAsset) => {
    const blob = await getMediaBlob(m.id, m.storage);
    if (!blob) return toast.error('El archivo original no está disponible en este dispositivo.');
    const ctrl = new AbortController();
    setBusy({ label: `Cargando FFmpeg WASM y convirtiendo ${m.name}…`, value: 0 });
    try {
      const { convertToMp4 } = await import('@/engines/ffmpeg/ffmpegEngine');
      const out = await convertToMp4(blob, m.name, { crf: 20, preset: 'veryfast', onProgress: (v) => setBusy({ label: `Convirtiendo ${m.name}…`, value: v }), signal: ctrl.signal });
      const name = m.name.replace(/\.[^.]+$/, '') + ' (convertido).mp4';
      const r = await importFile(new File([out], name, { type: 'video/mp4' }), { dedupe: false });
      await db.media.update(r.asset.id, { tags: [...m.tags, 'convertido'], author: m.author, license: m.license, sourceUrl: m.sourceUrl });
      toast.success('Conversión completada', `${name} (${formatBytes(out.size)}). El original se conserva.`);
    } catch (e) {
      toast.error('No se pudo convertir', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Biblioteca"
        subtitle="Videos, imágenes, música y fuentes guardados localmente. Nada se sube a ningún servidor."
        actions={
          <>
            <Button variant="primary" onClick={() => ref.current?.click()}><Upload size={15} /> Importar</Button>
            <input ref={ref} type="file" hidden multiple accept="video/*,image/*,audio/*,.ttf,.otf,.woff,.woff2" onChange={async (e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (!files.length) return;
              setBusy({ label: 'Importando…', value: 0 });
              const r = await importFiles(files, { dedupe: true, onProgress: (d, t, n) => setBusy({ label: `Analizando ${n}`, value: d / t }) });
              setBusy(null);
              r.errors.forEach((x) => toast.warn('Importación', x));
              toast.success(`${r.imported.length} archivos importados`);
            }} />
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'all', label: 'Todo' }, { value: 'video', label: 'Videos' }, { value: 'image', label: 'Imágenes' }, { value: 'audio', label: 'Audio' }, { value: 'font', label: 'Fuentes' }]} />
        <div className="relative min-w-48 flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, etiqueta o categoría" className="pl-9" />
        </div>
        <Button variant={fav ? 'primary' : 'secondary'} size="icon" aria-label="Solo favoritos" onClick={() => setFav(!fav)}><Star size={15} /></Button>
      </div>
      {busy && <Card className="mb-4 p-3"><p className="mb-1 text-xs text-muted">{busy.label}</p><Progress value={busy.value} /></Card>}
      {media && list.length === 0 ? (
        <EmptyState icon={<Film />} title="Biblioteca vacía" text="Los clips que importes en tus proyectos aparecerán aquí." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {list.map((m) => {
            const unsupported = m.kind === 'video' && m.meta && !m.meta.canDecodeVideo;
            return (
              <button key={m.id} onClick={() => setSel(m)} className="overflow-hidden rounded-xl border border-line bg-panel text-left hover:border-accent/60">
                <div className="relative aspect-video bg-panel-2">
                  {m.thumbnail ? <img src={m.thumbnail} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-faint">{KIND_ICON[m.kind]}</div>}
                  {m.favorite && <Star size={13} className="absolute right-1.5 top-1.5 fill-accent text-accent" />}
                  {unsupported && <AlertTriangle size={14} className="absolute left-1.5 top-1.5 text-warn" />}
                  {m.meta?.duration ? <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px]">{formatDuration(m.meta.duration)}</span> : null}
                </div>
                <div className="p-2">
                  <p className="truncate text-xs font-semibold">{m.name}</p>
                  <p className="flex items-center gap-1 text-[10px] text-muted">{KIND_ICON[m.kind]} {formatBytes(m.size)}{usage.get(m.id) ? ` · en ${usage.get(m.id)!.length} proy.` : ''}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ''} wide footer={sel && (
        <>
          <Button variant="danger" onClick={() => setDel(sel)}><Trash2 size={14} /> Eliminar</Button>
          <div className="flex-1" />
          <Button variant="primary" onClick={async () => { await db.media.put(sel); setSel(null); toast.success('Guardado'); }}>Guardar</Button>
        </>
      )}>
        {sel && (
          <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
            <div>
              {sel.thumbnail && <img src={sel.thumbnail} alt="" className="mb-2 w-full rounded-lg" />}
              {sel.meta && (
                <dl className="space-y-0.5 text-xs text-muted">
                  <div>Duración: {formatDuration(sel.meta.duration)}</div>
                  {sel.meta.hasVideo && <div>Resolución: {sel.meta.width}×{sel.meta.height} ({orientationOf(sel.meta)})</div>}
                  {sel.meta.fps && <div>FPS: {sel.meta.fps.toFixed(2)}</div>}
                  {sel.meta.rotation ? <div>Rotación: {sel.meta.rotation}°</div> : null}
                  <div>Video: {sel.meta.videoCodec ?? '—'} · Audio: {sel.meta.audioCodec ?? 'sin audio'}</div>
                  <div>Almacenado en: {sel.storage === 'opfs' ? 'OPFS' : sel.storage === 'idb' ? 'IndexedDB' : 'solo esta sesión'}</div>
                </dl>
              )}
              {sel.kind === 'video' && sel.meta && !sel.meta.canDecodeVideo && (
                <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-2 text-xs">
                  <p className="mb-2">Este navegador no puede decodificar este video con WebCodecs. Puedes convertirlo a MP4 H.264 con FFmpeg WASM (descarga ~31 MB la primera vez; lento en móviles).</p>
                  <Button size="sm" onClick={() => void convert(sel)} disabled={!!busy}><Wand2 size={13} /> Convertir a MP4</Button>
                </div>
              )}
              {sel.kind === 'video' && sel.meta?.canDecodeVideo && (
                <Button size="sm" variant="ghost" className="mt-2" onClick={() => void convert(sel)} disabled={!!busy}><Wand2 size={13} /> Convertir a MP4 (FFmpeg)</Button>
              )}
              {usage.get(sel.id) && <p className="mt-3 text-xs text-muted">Usado en: {usage.get(sel.id)!.join(', ')}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre"><Input value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} /></Field>
              <Field label="Categoría"><Input value={sel.category} onChange={(e) => setSel({ ...sel, category: e.target.value })} /></Field>
              <Field label="Etiquetas (separadas por comas)" className="sm:col-span-2"><Input value={sel.tags.join(', ')} onChange={(e) => setSel({ ...sel, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} /></Field>
              <Field label="Autor"><Input value={sel.author} onChange={(e) => setSel({ ...sel, author: e.target.value })} /></Field>
              <Field label="Licencia"><Input value={sel.license} onChange={(e) => setSel({ ...sel, license: e.target.value })} placeholder="CC BY 4.0, propia…" /></Field>
              <Field label="Fuente (URL)"><Input value={sel.sourceUrl} onChange={(e) => setSel({ ...sel, sourceUrl: e.target.value })} /></Field>
              <Field label="Origen"><Input value={sel.origin} onChange={(e) => setSel({ ...sel, origin: e.target.value })} /></Field>
              <Field label="Permisos" className="sm:col-span-2"><Input value={sel.permissions} onChange={(e) => setSel({ ...sel, permissions: e.target.value })} /></Field>
              <Field label="Notas" className="sm:col-span-2"><Textarea rows={2} value={sel.notes} onChange={(e) => setSel({ ...sel, notes: e.target.value })} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sel.favorite} onChange={(e) => setSel({ ...sel, favorite: e.target.checked })} /> Favorito</label>
              <p className="text-xs text-muted sm:col-span-2">Ranking Studio no verifica derechos de autor: eres responsable de usar contenido propio o con permiso.</p>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title="Eliminar medio" footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancelar</Button><Button variant="danger" onClick={async () => { if (del) await deleteMedia(del.id); setDel(null); setSel(null); }}>Eliminar</Button></>}>
        <p className="text-sm text-muted">¿Eliminar «{del?.name}» del almacenamiento local?{del && usage.get(del.id) ? ` Se usa en ${usage.get(del.id)!.length} proyecto(s), que quedarán con el medio sin vincular.` : ''} El archivo original de tu dispositivo no se toca.</p>
      </Modal>
    </div>
  );
}


