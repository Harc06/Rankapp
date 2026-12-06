import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Download, Import, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Input, Modal, PageHeader, Textarea } from '@/components/ui';
import { TemplateSwatch } from '@/editor/TemplatePicker';
import { db } from '@/storage/db';
import { duplicateTemplate, exportTemplatesJson, importTemplatesJson } from '@/services/templates';
import { createProject } from '@/services/projects';
import { downloadBlob } from '@/services/exports';
import { useSettings } from '@/services/settings';
import { navigate } from '@/state/router';
import { toast } from '@/state/toast';
import type { Template } from '@/types/project';

export default function TemplatesPage() {
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const { settings, update } = useSettings();
  const [edit, setEdit] = useState<Template | null>(null);
  const [del, setDel] = useState<Template | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sorted = [...templates].sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(b.builtin) - Number(a.builtin) || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Plantillas"
        subtitle="Estilos reutilizables (JSON versionado). Para crear una nueva, diseña un proyecto y usa «Guardar como plantilla» en el editor."
        actions={
          <>
            <Button onClick={() => fileRef.current?.click()}><Import size={15} /> Importar</Button>
            <Button onClick={() => void downloadBlob(new Blob([exportTemplatesJson(templates.filter((t) => !t.builtin))], { type: 'application/json' }), 'plantillas-ranking-studio.json')} disabled={!templates.some((t) => !t.builtin)}>
              <Download size={15} /> Exportar mías
            </Button>
            <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const n = await importTemplatesJson(await f.text());
                toast.success(`${n} plantillas importadas`);
              } catch (err) {
                toast.error('No se pudieron importar', (err as Error).message);
              }
            }} />
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {sorted.map((t) => (
          <Card key={t.id} className="flex flex-col p-3">
            <TemplateSwatch t={t} className="mb-3" />
            <div className="mb-1 flex items-start justify-between gap-2">
              <p className="font-semibold leading-tight">{t.name}</p>
              <button aria-label="Favorita" onClick={() => db.templates.update(t.id, { favorite: !t.favorite })}>
                <Star size={16} className={t.favorite ? 'fill-accent text-accent' : 'text-faint'} />
              </button>
            </div>
            <p className="mb-2 line-clamp-2 flex-1 text-xs text-muted">{t.description}</p>
            <div className="mb-2 flex flex-wrap gap-1">
              {t.builtin && <Badge>Incluida</Badge>}
              {settings.defaultTemplateId === t.id && <Badge tone="accent">Predeterminada</Badge>}
            </div>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="primary" onClick={async () => { const p = await createProject({ templateId: t.id }); navigate('editor', p.id); }}><Plus size={13} /> Usar</Button>
              <Button size="icon" variant="ghost" aria-label="Duplicar" onClick={async () => { await duplicateTemplate(t); toast.success('Plantilla duplicada'); }}><Copy size={14} /></Button>
              {!t.builtin && <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(t)}><Pencil size={14} /></Button>}
              {!t.builtin && <Button size="icon" variant="ghost" aria-label="Eliminar" onClick={() => setDel(t)}><Trash2 size={14} /></Button>}
              {settings.defaultTemplateId !== t.id && <Button size="sm" variant="ghost" onClick={() => void update({ defaultTemplateId: t.id })}>Predeterminar</Button>}
            </div>
          </Card>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar plantilla" footer={<Button variant="primary" onClick={async () => { if (edit) await db.templates.put({ ...edit, updatedAt: Date.now() }); setEdit(null); }}>Guardar</Button>}>
        {edit && (
          <div className="space-y-3">
            <Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <Textarea rows={3} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Descripción" />
            <p className="text-xs text-muted">Para cambiar el estilo visual, aplica la plantilla a un proyecto, modifícalo en el editor y guárdalo como plantilla con el mismo nombre.</p>
          </div>
        )}
      </Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title="Eliminar plantilla" footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancelar</Button><Button variant="danger" onClick={async () => {
        if (del) {
          await db.templates.delete(del.id);
          if (settings.defaultTemplateId === del.id) await update({ defaultTemplateId: 'viral-classic' });
        }
        setDel(null);
      }}>Eliminar</Button></>}>
        <p className="text-sm text-muted">¿Eliminar «{del?.name}»? Los proyectos que ya la usan conservan su estilo.</p>
      </Modal>
    </div>
  );
}
