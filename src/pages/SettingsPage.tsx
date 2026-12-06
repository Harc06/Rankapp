import { useEffect, useRef, useState } from 'react';
import { Archive, DatabaseBackup, HardDrive, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { Button, Card, Field, Input, Modal, PageHeader, Progress, SectionTitle, Segmented, Select, Switch } from '@/components/ui';
import { SAFE_ZONES, useSettings } from '@/services/settings';
import { createBackup, restoreBackup } from '@/services/portable';
import { estimateStorage, listOpfs, removeOpfs, requestPersistence, type StorageEstimate } from '@/storage/files';
import { db } from '@/storage/db';
import { formatBytes } from '@/utils/format';
import { toast } from '@/state/toast';
import { useLiveQuery } from 'dexie-react-hooks';
import { unloadFFmpeg } from '@/engines/ffmpeg/ffmpegEngine';

export default function SettingsPage() {
  const { settings: s, update, reset } = useSettings();
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const [storage, setStorage] = useState<StorageEstimate | null>(null);
  const [busy, setBusy] = useState<{ label: string; value: number } | null>(null);
  const [wipe, setWipe] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);
  const refresh = () => void estimateStorage().then(setStorage);
  useEffect(refresh, []);
  const d = s.defaultExport;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="Configuración" subtitle="Preferencias guardadas en este navegador." actions={<Button variant="ghost" onClick={() => void reset()}><RotateCcw size={15} /> Restablecer</Button>} />

      <Card className="space-y-4 p-5">
        <SectionTitle>Exportación predeterminada</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Resolución">
            <Select value={`${d.width}x${d.height}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); void update({ defaultExport: { ...d, width: w, height: h } }); }}>
              {['720x1280', '1080x1920', '1440x2560', '2160x3840'].map((r) => <option key={r}>{r}</option>)}
            </Select>
          </Field>
          <Field label="FPS"><Select value={d.fps} onChange={(e) => void update({ defaultExport: { ...d, fps: Number(e.target.value) } })}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</Select></Field>
          <Field label="Calidad">
            <Select value={d.quality} onChange={(e) => void update({ defaultExport: { ...d, quality: e.target.value as typeof d.quality } })}>
              <option value="fast">Rápida</option><option value="standard">Estándar</option><option value="high">Alta</option><option value="max">Máxima</option>
            </Select>
          </Field>
          <Field label="Códec de video">
            <Select value={d.videoCodec} onChange={(e) => void update({ defaultExport: { ...d, videoCodec: e.target.value as typeof d.videoCodec } })}>
              <option value="auto">Automático (H.264 preferido)</option><option value="avc">H.264</option><option value="hevc">H.265 / HEVC</option><option value="vp9">VP9</option><option value="av1">AV1</option>
            </Select>
          </Field>
          <Field label="Motor">
            <Select value={d.engine} onChange={(e) => void update({ defaultExport: { ...d, engine: e.target.value as typeof d.engine } })}>
              <option value="auto">Automático</option><option value="webcodecs">WebCodecs + Mediabunny</option><option value="mediarecorder">MediaRecorder (compatibilidad)</option>
            </Select>
          </Field>
          <Field label="Aceleración por hardware">
            <Select value={d.hardware} onChange={(e) => void update({ defaultExport: { ...d, hardware: e.target.value as typeof d.hardware } })}>
              <option value="no-preference">Sin preferencia</option><option value="prefer-hardware">Preferir hardware</option><option value="prefer-software">Preferir software</option>
            </Select>
          </Field>
          <Field label="Plantilla predeterminada" className="sm:col-span-3">
            <Select value={s.defaultTemplateId} onChange={(e) => void update({ defaultTemplateId: e.target.value })}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <SectionTitle>Editor e importación</SectionTitle>
        <Field label="Los números al inicio del nombre de archivo indican…">
          <Segmented value={s.fileNumberMeaning} onChange={(v) => void update({ fileNumberMeaning: v })} options={[{ value: 'position', label: 'La posición (01 = puesto 1)' }, { value: 'playback', label: 'El orden de reproducción' }]} />
        </Field>
        <Field label="Calidad de la vista previa" hint="Menor resolución = vista previa más fluida en equipos modestos. No afecta a la exportación.">
          <Segmented value={String(s.previewScale)} onChange={(v) => void update({ previewScale: Number(v) })} options={[{ value: '0.35', label: 'Baja' }, { value: '0.5', label: 'Media' }, { value: '0.75', label: 'Alta' }, { value: '1', label: 'Completa' }]} />
        </Field>
        <Field label="Zona segura de referencia">
          <Select value={s.safeZone} onChange={(e) => void update({ safeZone: e.target.value as typeof s.safeZone })}>
            {Object.entries(SAFE_ZONES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            <option value="custom">Personalizada</option>
          </Select>
        </Field>
        {s.safeZone === 'custom' && (
          <div className="grid grid-cols-4 gap-2">
            {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
              <Field key={k} label={{ top: 'Arriba', bottom: 'Abajo', left: 'Izquierda', right: 'Derecha' }[k] + ' %'}>
                <Input type="number" min={0} max={40} value={Math.round(s.customSafe[k] * 100)} onChange={(e) => void update({ customSafe: { ...s.customSafe, [k]: Number(e.target.value) / 100 } })} />
              </Field>
            ))}
          </div>
        )}
        <Switch checked={s.showGuides} onChange={(v) => void update({ showGuides: v })} label="Mostrar guías y zona segura en la vista previa" />
        <Switch checked={s.autosave} onChange={(v) => void update({ autosave: v })} label="Autoguardado" hint="Guarda los cambios del editor automáticamente." />
        <Switch checked={s.keepMediaLocal} onChange={(v) => void update({ keepMediaLocal: v })} label="Guardar una copia de los medios en el navegador" hint="Permite reabrir proyectos sin volver a seleccionar los archivos. Usa espacio de almacenamiento." />
        <Switch checked={s.localAi} onChange={(v) => void update({ localAi: v })} label="IA local del navegador (experimental)" hint="Muestra sugerencias de títulos y descripciones con el modelo integrado del navegador (p. ej. Chrome), ejecutado en tu dispositivo. Desactivada por defecto." />
        <Switch checked={s.keepExports} onChange={(v) => void update({ keepExports: v })} label="Conservar los videos exportados" hint="Si se desactiva, solo se guardan durante la sesión." />
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Almacenamiento</SectionTitle>
        {storage && (
          <>
            <div className="flex justify-between text-sm"><span>{formatBytes(storage.usage)} usados</span><span className="text-muted">{storage.quota ? `de ${formatBytes(storage.quota)}` : ''}</span></div>
            {storage.quota ? <Progress value={(storage.usage ?? 0) / storage.quota} /> : null}
            <p className="text-xs text-muted">Persistente: {storage.persisted ? 'sí (el navegador no lo borrará automáticamente)' : 'no (el navegador podría borrar datos si falta espacio)'}</p>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          {!storage?.persisted && <Button size="sm" onClick={async () => { const ok = await requestPersistence(); toast[ok ? 'success' : 'warn'](ok ? 'Almacenamiento persistente concedido' : 'El navegador no concedió almacenamiento persistente'); refresh(); }}><ShieldCheck size={14} /> Solicitar almacenamiento persistente</Button>}
          <Button size="sm" onClick={async () => {
            // Borra archivos OPFS de exportaciones que ya no tienen registro (p. ej. exportaciones canceladas).
            const known = new Set((await db.exports.toArray()).map((e) => e.opfsName ?? e.id));
            let n = 0;
            for (const name of await listOpfs('exports')) if (!known.has(name)) { await removeOpfs('exports', name); n++; }
            toast.success(`Limpieza completada: ${n} archivos temporales eliminados`);
            refresh();
          }}><HardDrive size={14} /> Limpiar temporales</Button>
          <Button size="sm" onClick={() => { unloadFFmpeg(); toast.info('FFmpeg descargado de memoria'); }}>Liberar FFmpeg de memoria</Button>
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Copia de seguridad</SectionTitle>
        <p className="text-sm text-muted">Exporta proyectos, plantillas propias, canales y ajustes a un ZIP. Restaurar añade o sobrescribe por identificador; no borra nada.</p>
        {busy && <><p className="text-xs text-muted">{busy.label}</p><Progress value={busy.value} /></>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={async () => { setBusy({ label: 'Creando copia…', value: 0 }); try { await createBackup(false); } finally { setBusy(null); } }}><DatabaseBackup size={15} /> Copia ligera (sin medios)</Button>
          <Button onClick={async () => { setBusy({ label: 'Creando copia con medios…', value: 0 }); try { await createBackup(true, (a, b) => setBusy({ label: `Medios ${a}/${b}`, value: a / b })); } finally { setBusy(null); } }}><Archive size={15} /> Copia completa (con medios)</Button>
          <Button onClick={() => restoreRef.current?.click()}>Restaurar copia</Button>
          <input ref={restoreRef} type="file" hidden accept=".zip,application/zip" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy({ label: 'Restaurando…', value: 0.5 });
            try {
              const r = await restoreBackup(f);
              toast.success('Copia restaurada', `${r.projects} proyectos, ${r.templates} plantillas, ${r.channels} canales, ${r.media} medios${r.mediaMissing ? ` (${r.mediaMissing} medios no incluidos)` : ''}.`);
              await useSettings.getState().load();
            } catch (err) {
              toast.error('No se pudo restaurar', (err as Error).message);
            } finally {
              setBusy(null);
            }
          }} />
        </div>
      </Card>

      <Card className="space-y-3 border-danger/30 p-5">
        <SectionTitle>Zona de peligro</SectionTitle>
        <Button variant="danger" onClick={() => setWipe(true)}><Trash2 size={15} /> Borrar todos los datos locales</Button>
      </Card>
      <Modal open={wipe} onClose={() => setWipe(false)} title="Borrar todos los datos" footer={<><Button variant="ghost" onClick={() => setWipe(false)}>Cancelar</Button><Button variant="danger" onClick={async () => {
        await db.delete();
        try {
          const root = await navigator.storage.getDirectory();
          for (const dir of ['media', 'exports']) await root.removeEntry(dir, { recursive: true }).catch(() => {});
        } catch { /* sin OPFS */ }
        location.reload();
      }}>Borrar todo</Button></>}>
        <p className="text-sm text-muted">Se eliminarán TODOS los proyectos, medios, plantillas propias, canales, exportaciones y ajustes guardados en este navegador. Tus archivos originales no se tocan. No se puede deshacer: crea antes una copia de seguridad si la necesitas.</p>
      </Modal>
    </div>
  );
}
