import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, Radio, Trash2 } from 'lucide-react';
import { Button, Card, ColorInput, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { db } from '@/storage/db';
import { BUILTIN_FONTS } from '@/core/fonts';
import { uid } from '@/utils/id';
import type { Channel } from '@/types/project';

function blank(): Channel {
  return { id: uid('ch'), name: '', platform: 'youtube', language: 'es', templateId: null, accentColor: '#b8f34c', fontFamily: null, logoMediaId: null, musicId: null, width: 1080, height: 1920, fps: 30, cta: '', hashtags: '', descriptionTemplate: '', createdAt: Date.now() };
}

export default function ChannelsPage() {
  const channels = useLiveQuery(() => db.channels.orderBy('name').toArray(), []) ?? [];
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const music = useLiveQuery(() => db.media.where('kind').equals('audio').toArray(), []) ?? [];
  const [edit, setEdit] = useState<Channel | null>(null);
  const [del, setDel] = useState<Channel | null>(null);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Canales" subtitle="Perfiles con plantilla, fuente, música, CTA y hashtags por defecto. No se conecta a ninguna red social." actions={<Button variant="primary" onClick={() => setEdit(blank())}><Plus size={15} /> Nuevo canal</Button>} />
      {channels.length === 0 ? (
        <EmptyState icon={<Radio />} title="Sin canales" text="Crea un canal para aplicar automáticamente su estilo a los proyectos nuevos." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {channels.map((c) => (
            <Card key={c.id} className="flex items-center gap-3 p-4">
              <span className="h-10 w-10 shrink-0 rounded-xl" style={{ background: c.accentColor }} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.name}</p>
                <p className="truncate text-xs text-muted">{c.platform} · {c.language} · {c.width}×{c.height}@{c.fps} · {templates.find((t) => t.id === c.templateId)?.name ?? 'plantilla predeterminada'}</p>
              </div>
              <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(c)}><Pencil size={14} /></Button>
              <Button size="icon" variant="ghost" aria-label="Eliminar" onClick={() => setDel(c)}><Trash2 size={14} /></Button>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && channels.some((c) => c.id === edit.id) ? 'Editar canal' : 'Nuevo canal'} wide footer={<Button variant="primary" disabled={!edit?.name.trim()} onClick={async () => { if (edit) await db.channels.put(edit); setEdit(null); }}>Guardar</Button>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Plataforma">
              <Select value={edit.platform} onChange={(e) => setEdit({ ...edit, platform: e.target.value as Channel['platform'] })}>
                <option value="youtube">YouTube Shorts</option><option value="tiktok">TikTok</option><option value="instagram">Instagram Reels</option><option value="facebook">Facebook Reels</option><option value="all">Todas</option>
              </Select>
            </Field>
            <Field label="Idioma"><Input value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })} /></Field>
            <Field label="Plantilla">
              <Select value={edit.templateId ?? ''} onChange={(e) => setEdit({ ...edit, templateId: e.target.value || null })}>
                <option value="">Predeterminada</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="Fuente del título">
              <Select value={edit.fontFamily ?? ''} onChange={(e) => setEdit({ ...edit, fontFamily: e.target.value || null })}>
                <option value="">Según plantilla</option>
                {BUILTIN_FONTS.map((f) => <option key={f.family} value={f.family}>{f.family}</option>)}
              </Select>
            </Field>
            <Field label="Música predeterminada">
              <Select value={edit.musicId ?? ''} onChange={(e) => setEdit({ ...edit, musicId: e.target.value || null })}>
                <option value="">Ninguna</option>
                {music.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Resolución">
              <Select value={`${edit.width}x${edit.height}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); setEdit({ ...edit, width: w, height: h }); }}>
                {['720x1280', '1080x1920', '1440x2560', '2160x3840', '1080x1080', '1080x1350'].map((r) => <option key={r}>{r}</option>)}
              </Select>
            </Field>
            <Field label="FPS">
              <Select value={edit.fps} onChange={(e) => setEdit({ ...edit, fps: Number(e.target.value) })}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</Select>
            </Field>
            <ColorInput label="Color del canal" value={edit.accentColor} onChange={(v) => setEdit({ ...edit, accentColor: v })} />
            <Field label="CTA final (texto del cierre)"><Input value={edit.cta} onChange={(e) => setEdit({ ...edit, cta: e.target.value })} placeholder="¡Suscríbete para más!" /></Field>
            <Field label="Hashtags" className="sm:col-span-2"><Input value={edit.hashtags} onChange={(e) => setEdit({ ...edit, hashtags: e.target.value })} placeholder="#shorts #top5" /></Field>
            <Field label="Plantilla de descripción" className="sm:col-span-2" hint="Puedes usar {title} y {names}."><Textarea rows={3} value={edit.descriptionTemplate} onChange={(e) => setEdit({ ...edit, descriptionTemplate: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
      <Modal open={!!del} onClose={() => setDel(null)} title="Eliminar canal" footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancelar</Button><Button variant="danger" onClick={async () => { if (del) await db.channels.delete(del.id); setDel(null); }}>Eliminar</Button></>}>
        <p className="text-sm text-muted">¿Eliminar «{del?.name}»? Los proyectos existentes no se modifican.</p>
      </Modal>
    </div>
  );
}
