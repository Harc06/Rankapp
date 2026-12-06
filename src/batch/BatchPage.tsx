import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ClipboardPaste, Download, FileJson, FolderOpen, Layers, ListPlus, Package, Play, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Progress, Segmented, Select, Textarea } from '@/components/ui';
import { db } from '@/storage/db';
import { useSettings } from '@/services/settings';
import { useQueue } from '@/queue/queue';
import { navigate } from '@/state/router';
import { toast } from '@/state/toast';
import { extractZipMedia } from './zipImport';
import {
  applyPastedNames,
  csvTemplate,
  draftsFromChunks,
  draftsFromFolders,
  draftsFromManifest,
  fileKey,
  parseCsv,
  parseManifestJson,
  validateDrafts,
  type BatchDraft,
} from './batch';
import { materializeDrafts } from './materialize';
import { downloadBlob } from '@/services/exports';

type Mode = 'folders' | 'chunks' | 'manifest';

const RES: Record<string, [number, number] | null> = { '': null, '720x1280': [720, 1280], '1080x1920': [1080, 1920], '1440x2560': [1440, 2560], '2160x3840': [2160, 3840] };

export default function BatchPage() {
  const meaning = useSettings((s) => s.settings.fileNumberMeaning);
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const channels = useLiveQuery(() => db.channels.toArray(), []) ?? [];
  const [mode, setMode] = useState<Mode>('folders');
  const [files, setFiles] = useState<Map<string, File>>(new Map());
  const [drafts, setDrafts] = useState<BatchDraft[]>([]);
  const [chunk, setChunk] = useState(5);
  const [manifestText, setManifestText] = useState<{ name: string; text: string } | null>(null);
  const [busy, setBusy] = useState<{ label: string; value: number } | null>(null);
  const [global, setGlobal] = useState<{ templateId: string; channelId: string; res: string; fps: string; musicKey: string }>({ templateId: '', channelId: '', res: '', fps: '', musicKey: '' });
  const [paste, setPaste] = useState<string | null>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const manRef = useRef<HTMLInputElement>(null);

  const keys = useMemo(() => [...files.keys()], [files]);
  const audioKeys = keys.filter((k) => /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(k));
  const maxPos = Math.max(0, ...drafts.map((d) => d.clips.length));
  const valid = drafts.filter((d) => !d.errors.some((e) => e.startsWith('[estructura]')));

  const rebuild = (m: Mode, fs: Map<string, File>, man = manifestText, size = chunk) => {
    const ks = [...fs.keys()];
    try {
      if (m === 'folders') setDrafts(draftsFromFolders(ks, meaning));
      else if (m === 'chunks') setDrafts(draftsFromChunks(ks, size, meaning));
      else if (man) {
        const parsed = /\.csv$/i.test(man.name) ? parseCsv(man.text) : parseManifestJson(man.text);
        setDrafts(draftsFromManifest(parsed, ks, { templates, channels }));
      } else setDrafts([]);
    } catch (e) {
      toast.error('No se pudo interpretar el manifiesto', (e as Error).message);
      setDrafts([]);
    }
  };

  const addFiles = async (list: File[]) => {
    const next = new Map(files);
    let manifest = manifestText;
    for (const f of list) {
      if (/\.(json|csv)$/i.test(f.name)) {
        manifest = { name: f.name, text: await f.text() };
        continue;
      }
      next.set(fileKey(f), f);
    }
    setFiles(next);
    if (manifest !== manifestText) {
      setManifestText(manifest);
      setMode('manifest');
      rebuild('manifest', next, manifest);
    } else rebuild(mode, next);
  };

  const onZip = async (f: File) => {
    setBusy({ label: 'Leyendo ZIP…', value: 0 });
    try {
      const out = await extractZipMedia(f, (n) => setBusy({ label: `Extrayendo ${n} archivos…`, value: 0 }), { includeJson: true });
      await addFiles(out);
    } catch (e) {
      toast.error('ZIP no válido', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const edit = (i: number, patch: Partial<BatchDraft>) => setDrafts((ds) => validateDrafts(ds.map((d, k) => (k === i ? { ...d, ...patch } : d))));
  const editName = (i: number, pos: number, name: string) => setDrafts((ds) => ds.map((d, k) => (k === i ? { ...d, clips: d.clips.map((c) => (c.position === pos ? { ...c, name } : c)) } : d)));

  const create = async (enqueue: boolean) => {
    if (!valid.length) return;
    setBusy({ label: 'Creando proyectos…', value: 0 });
    try {
      const res = RES[global.res];
      const r = await materializeDrafts(
        valid,
        files,
        { templateId: global.templateId || null, channelId: global.channelId || null, fps: global.fps ? Number(global.fps) : null, width: res?.[0] ?? null, height: res?.[1] ?? null, musicKey: global.musicKey || null },
        (d, t, label) => setBusy({ label: `Importando y creando ${d}/${t} ${label}`, value: t ? d / t : 0 }),
      );
      r.errors.forEach((e) => toast.warn('Producción masiva', e));
      if (enqueue && r.projects.length) {
        await useQueue.getState().enqueue(r.projects.filter((p) => p.status === 'ready').map((p) => p.id));
        toast.success(`${r.projects.length} proyectos creados y enviados a la cola`);
        navigate('queue');
      } else {
        toast.success(`${r.projects.length} proyectos creados`);
        navigate('projects');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Producción masiva"
        subtitle="Crea muchos rankings de una vez desde carpetas, ZIP, grupos de archivos o un manifiesto JSON/CSV. Todo se procesa en este dispositivo."
        actions={
          <Button onClick={() => void downloadBlob(new Blob([csvTemplate()], { type: 'text/csv' }), 'plantilla-produccion-masiva.csv')}>
            <Download size={15} /> Plantilla CSV
          </Button>
        }
      />
      <Card className="mb-5 space-y-4 p-4">
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            rebuild(m, files);
          }}
          options={[
            { value: 'folders', label: 'Una carpeta = un ranking' },
            { value: 'chunks', label: 'Agrupar archivos' },
            { value: 'manifest', label: 'Manifiesto JSON / CSV' },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => folderRef.current?.click()}>
            <FolderOpen size={15} /> Seleccionar carpeta
          </Button>
          <Button onClick={() => filesRef.current?.click()}>
            <ListPlus size={15} /> Seleccionar archivos
          </Button>
          <Button onClick={() => zipRef.current?.click()}>
            <Package size={15} /> Importar ZIP
          </Button>
          <Button onClick={() => manRef.current?.click()}>
            <FileJson size={15} /> Cargar manifiesto
          </Button>
          {files.size > 0 && (
            <Button variant="ghost" onClick={() => { setFiles(new Map()); setDrafts([]); setManifestText(null); }}>
              <Trash2 size={15} /> Vaciar
            </Button>
          )}
          <input ref={folderRef} type="file" hidden multiple {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <input ref={filesRef} type="file" hidden multiple accept="video/*,image/*,audio/*,.json,.csv" data-testid="batch-files" onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <input ref={zipRef} type="file" hidden accept=".zip,application/zip" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onZip(f); e.target.value = ''; }} />
          <input ref={manRef} type="file" hidden accept=".json,.csv,application/json,text/csv" data-testid="batch-manifest" onChange={(e) => { const f = e.target.files?.[0]; if (f) void addFiles([f]); e.target.value = ''; }} />
        </div>
        <p className="text-xs text-muted">
          {files.size} archivos cargados{manifestText ? ` · manifiesto: ${manifestText.name}` : ''}.{' '}
          {mode === 'folders' && 'Cada subcarpeta con 2–20 clips crea un ranking; un audio dentro de la carpeta se usa como música.'}
          {mode === 'chunks' && 'Los archivos se ordenan de forma natural y se agrupan en rankings del tamaño indicado.'}
          {mode === 'manifest' && 'El manifiesto define títulos, posiciones, archivos y nombres. Las rutas se buscan entre los archivos cargados.'}
        </p>
        {mode === 'chunks' && (
          <Field label="Clips por ranking" className="max-w-40">
            <Input type="number" min={2} max={20} value={chunk} onChange={(e) => { const v = Number(e.target.value); setChunk(v); rebuild('chunks', files, manifestText, v); }} />
          </Field>
        )}
        {busy && (
          <div>
            <p className="mb-1 text-xs text-muted">{busy.label}</p>
            <Progress value={busy.value} />
          </div>
        )}
      </Card>

      {drafts.length === 0 ? (
        <EmptyState icon={<Layers />} title="Sin rankings detectados" text="Carga una carpeta con subcarpetas, un grupo de archivos, un ZIP o un manifiesto para empezar." />
      ) : (
        <>
          <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Plantilla para todos">
              <Select value={global.templateId} onChange={(e) => setGlobal({ ...global, templateId: e.target.value })}>
                <option value="">Según cada fila</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="Canal para todos">
              <Select value={global.channelId} onChange={(e) => setGlobal({ ...global, channelId: e.target.value })}>
                <option value="">Según cada fila</option>
                {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Resolución">
              <Select value={global.res} onChange={(e) => setGlobal({ ...global, res: e.target.value })}>
                {Object.keys(RES).map((r) => <option key={r} value={r}>{r || 'Según plantilla'}</option>)}
              </Select>
            </Field>
            <Field label="FPS">
              <Select value={global.fps} onChange={(e) => setGlobal({ ...global, fps: e.target.value })}>
                <option value="">Según plantilla</option>
                {[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}
              </Select>
            </Field>
            <Field label="Música para todos">
              <Select value={global.musicKey} onChange={(e) => setGlobal({ ...global, musicKey: e.target.value })}>
                <option value="">Según cada ranking</option>
                {audioKeys.map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
            </Field>
          </Card>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              {drafts.length} rankings · <span className="text-accent">{valid.length} válidos</span>
              {drafts.length - valid.length > 0 && <span className="text-warn"> · {drafts.length - valid.length} con errores (se omitirán)</span>}
            </p>
            <Button variant="ghost" onClick={() => setPaste('')}>
              <ClipboardPaste size={15} /> Pegar desde hoja de cálculo
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[900px] text-sm" data-testid="batch-table">
              <thead className="bg-panel-2 text-left text-xs text-muted">
                <tr>
                  <th className="p-2">Proyecto</th>
                  <th className="p-2">Título</th>
                  <th className="p-2">Plantilla</th>
                  {Array.from({ length: maxPos }, (_, i) => (
                    <th key={i} className="p-2">#{i + 1}</th>
                  ))}
                  <th className="p-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d, i) => (
                  <tr key={d.key} className="border-t border-line align-top">
                    <td className="p-1.5"><Input value={d.name} onChange={(e) => edit(i, { name: e.target.value })} className="h-8 min-w-36" /></td>
                    <td className="p-1.5"><Input value={d.title} onChange={(e) => edit(i, { title: e.target.value })} className="h-8 min-w-56 font-semibold" /></td>
                    <td className="p-1.5">
                      <Select value={d.templateId ?? ''} onChange={(e) => edit(i, { templateId: e.target.value || null })} className="h-8 min-w-32">
                        <option value="">Predeterminada</option>
                        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </Select>
                    </td>
                    {Array.from({ length: maxPos }, (_, k) => {
                      const c = d.clips.find((x) => x.position === k + 1);
                      return (
                        <td key={k} className="p-1.5">
                          {c ? (
                            <div className="min-w-32">
                              <Input value={c.name} placeholder="Nombre" onChange={(e) => editName(i, c.position, e.target.value)} className="h-8" />
                              <p className={`mt-0.5 truncate text-[10px] ${c.file ? 'text-faint' : 'text-danger'}`} title={c.file ?? ''}>{c.file?.split('/').pop() ?? 'sin archivo'}</p>
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                    <td className="p-1.5">
                      {d.errors.length ? (
                        <div className="space-y-0.5">
                          {d.errors.map((e, k) => (
                            <p key={k} className={`flex gap-1 text-[11px] ${e.startsWith('[estructura]') ? 'text-danger' : 'text-warn'}`}><AlertTriangle size={11} className="mt-0.5 shrink-0" />{e.replace('[estructura] ', '')}</p>
                          ))}
                        </div>
                      ) : (
                        <Badge tone="accent">Listo</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 bg-bg/90 py-3 backdrop-blur pb-nav lg:pb-3">
            <Button disabled={!valid.length || !!busy} onClick={() => void create(false)}>
              Crear {valid.length} proyectos
            </Button>
            <Button variant="primary" disabled={!valid.length || !!busy} onClick={() => void create(true)} data-testid="batch-enqueue">
              <Play size={15} /> Crear y enviar a la cola
            </Button>
          </div>
        </>
      )}

      <Modal
        open={paste !== null}
        onClose={() => setPaste(null)}
        title="Pegar desde Excel / Google Sheets"
        footer={
          <Button variant="primary" onClick={() => {
            const r = applyPastedNames(drafts, paste ?? '');
            setDrafts(r.drafts);
            toast.success(`Se actualizaron ${r.applied} filas`);
            setPaste(null);
          }}>Aplicar</Button>
        }
      >
        <p className="mb-2 text-sm text-muted">Una fila por ranking, en el mismo orden que la tabla. Columnas: <b>título</b>, <b>nombre #1</b>, <b>nombre #2</b>… (copiadas desde la hoja de cálculo, separadas por tabulador).</p>
        <Textarea rows={10} value={paste ?? ''} onChange={(e) => setPaste(e.target.value)} placeholder={'TOP 5 GATOS\tEl ganador\tSegundo\tTercero\tCuarto\tQuinto'} />
      </Modal>
    </div>
  );
}
