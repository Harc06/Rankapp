import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, FileDown, Layers, FolderKanban, Import, MoreVertical, Package, Play, Search, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select } from '@/components/ui';
import { db } from '@/storage/db';
import { deleteProject, duplicateProject } from '@/services/projects';
import { exportProjectFull, exportProjectLight, importProjectFile } from '@/services/portable';
import { useQueue } from '@/queue/queue';
import { navigate } from '@/state/router';
import { toast } from '@/state/toast';
import { formatDate } from '@/utils/format';
import type { Project } from '@/types/project';
import { VariantsDialog } from '@/components/VariantsDialog';

const STATUS: Record<Project['status'], { label: string; tone: 'default' | 'accent' | 'warn' | 'danger' | 'info' }> = {
  draft: { label: 'Borrador', tone: 'default' },
  ready: { label: 'Listo', tone: 'info' },
  queued: { label: 'En cola', tone: 'info' },
  exported: { label: 'Exportado', tone: 'accent' },
  error: { label: 'Error', tone: 'danger' },
};

export default function ProjectsPage() {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []);
  const channels = useLiveQuery(() => db.channels.toArray(), []) ?? [];
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [variants, setVariants] = useState<string[] | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (projects ?? []).filter((p) => (!s || p.name.toLowerCase().includes(s) || p.title.toLowerCase().includes(s)) && (!status || p.status === status) && (!channel || p.channelId === channel));
  }, [projects, q, status, channel]);

  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Mis proyectos"
        subtitle="Guardados en este navegador (IndexedDB). Exporta un proyecto para moverlo a otro dispositivo."
        actions={
          <>
            <Button onClick={() => importRef.current?.click()}><Import size={15} /> Importar proyecto</Button>
            <input ref={importRef} type="file" hidden accept=".json,.zip,application/json,application/zip" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const r = await importProjectFile(f);
                toast.success('Proyecto importado', r.missing.length ? `Faltan ${r.missing.length} medios: vuelve a vincularlos en el editor.` : undefined);
                navigate('editor', r.project.id);
              } catch (err) {
                toast.error('No se pudo importar', (err as Error).message);
              }
            }} />
            <Button variant="primary" onClick={() => navigate('create')}>Nuevo ranking</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o título" className="pl-9" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">Todos los estados</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-40">
          <option value="">Todos los canales</option>
          {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      {selected.size > 0 && (
        <Card className="mb-3 flex flex-wrap items-center gap-2 p-2 pl-4">
          <span className="text-sm">{selected.size} seleccionados</span>
          <div className="flex-1" />
          <Button size="sm" variant="primary" onClick={async () => {
            await useQueue.getState().enqueue([...selected]);
            toast.success('Enviados a la cola');
            setSelected(new Set());
          }}><Play size={14} /> Enviar a la cola</Button>
          <Button size="sm" onClick={() => setVariants([...selected])}><Layers size={14} /> Varios formatos</Button>
          <Button size="sm" variant="danger" onClick={() => setConfirm([...selected])}><Trash2 size={14} /> Eliminar</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Cancelar</Button>
        </Card>
      )}
      {projects && list.length === 0 ? (
        <EmptyState icon={<FolderKanban />} title={projects.length ? 'Sin resultados' : 'No hay proyectos'} text={projects.length ? 'Prueba con otros filtros.' : 'Crea un ranking para verlo aquí.'} />
      ) : (
        <div className="space-y-2">
          {list.map((p) => (
            <Card key={p.id} className="flex items-center gap-3 p-2 pr-3">
              <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} className="ml-2 h-4 w-4 accent-[var(--color-accent)]" aria-label={`Seleccionar ${p.name}`} />
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => navigate('editor', p.id)}>
                <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-panel-2">{p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="truncate text-xs text-muted">{p.title} · TOP {p.clips.length} · {p.export.width}×{p.export.height} · {formatDate(p.updatedAt)}</p>
                </div>
              </button>
              <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
              <div className="relative">
                <Button size="icon" variant="ghost" aria-label="Más acciones" onClick={() => setMenu(menu === p.id ? null : p.id)}><MoreVertical size={16} /></Button>
                {menu === p.id && (
                  <div className="absolute right-0 top-10 z-20 w-56 rounded-xl border border-line bg-panel-2 p-1 shadow-xl" onMouseLeave={() => setMenu(null)}>
                    <MenuItem icon={<Play size={14} />} label="Enviar a la cola" onClick={async () => { await useQueue.getState().enqueue([p.id]); toast.success('Añadido a la cola'); }} />
                    <MenuItem icon={<Layers size={14} />} label="Exportar en varios formatos…" onClick={() => setVariants([p.id])} />
                    <MenuItem icon={<Copy size={14} />} label="Duplicar" onClick={async () => { await duplicateProject(p); toast.success('Proyecto duplicado'); }} />
                    <MenuItem icon={<FileDown size={14} />} label="Exportar ligero (.json)" onClick={() => void exportProjectLight(p)} />
                    <MenuItem icon={<Package size={14} />} label="Exportar completo con medios (.zip)" onClick={async () => { toast.info('Preparando ZIP…'); await exportProjectFull(p); }} />
                    <MenuItem icon={<Trash2 size={14} />} label="Eliminar" danger onClick={() => setConfirm([p.id])} />
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <VariantsDialog projectIds={variants} onClose={() => setVariants(null)} />
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Eliminar proyectos"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancelar</Button>
            <Button variant="danger" data-testid="confirm-delete" onClick={async () => {
              for (const id of confirm ?? []) await deleteProject(id);
              setSelected(new Set());
              setConfirm(null);
              toast.success('Eliminado');
            }}>Eliminar</Button>
          </>
        }
      >
        <p className="text-sm text-muted">Se eliminarán {confirm?.length} proyecto(s) de este navegador. Los medios de la biblioteca y los videos exportados se conservan. Esta acción no se puede deshacer.</p>
      </Modal>
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-panel-3 ${danger ? 'text-danger' : ''}`}>
      {icon}
      {label}
    </button>
  );
}
