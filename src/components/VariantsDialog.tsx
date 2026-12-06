import { useState } from 'react';
import { Button, Modal } from './ui';
import { VARIANT_PRESETS } from '@/services/variants';
import { useQueue } from '@/queue/queue';
import { toast } from '@/state/toast';

/** Encola uno o varios proyectos en varios formatos a la vez (un trabajo por formato). */
export function VariantsDialog({ projectIds, onClose }: { projectIds: string[] | null; onClose: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set(['9x16', '1x1']));
  const n = projectIds?.length ?? 0;
  const toggle = (l: string) => setSel((s) => {
    const x = new Set(s);
    if (x.has(l)) x.delete(l);
    else x.add(l);
    return x;
  });
  return (
    <Modal
      open={!!projectIds}
      onClose={onClose}
      title="Exportar en varios formatos"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!sel.size} data-testid="variants-enqueue" onClick={async () => {
            const variants = VARIANT_PRESETS.filter((v) => sel.has(v.label)).map(({ name: _n, ...v }) => v);
            await useQueue.getState().enqueue(projectIds ?? [], { variants });
            toast.success(`${n * variants.length} trabajos añadidos a la cola`);
            onClose();
          }}>Añadir {n * sel.size} trabajos a la cola</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Se genera un video por formato, con el formato como sufijo del nombre de archivo. El proyecto no se modifica. La maquetación se adapta a cada proporción; revisa la vista previa si cambias de 9:16 a 1:1 o 16:9.</p>
      <div className="space-y-1.5">
        {VARIANT_PRESETS.map((v) => (
          <label key={v.label} className="flex cursor-pointer items-center gap-3 rounded-lg bg-panel-2 px-3 py-2 text-sm">
            <input type="checkbox" checked={sel.has(v.label)} onChange={() => toggle(v.label)} data-testid={`variant-${v.label}`} />
            <span className="flex-1">{v.name}</span>
            <span className="text-xs text-faint">-{v.label}</span>
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">Los formatos que este navegador no pueda codificar fallarán con un mensaje claro en la cola; consulta Diagnóstico → Resoluciones.</p>
    </Modal>
  );
}
