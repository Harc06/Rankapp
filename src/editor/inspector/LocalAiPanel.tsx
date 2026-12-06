import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Progress } from '@/components/ui';
import { localAiStatus, suggestWithLocalAi, type LocalAiStatus, type SuggestionKind } from '@/services/localAi';
import type { Project } from '@/types/project';
import type { Updater } from './common';

const STATUS_TEXT: Record<LocalAiStatus, string> = {
  unsupported: 'Este navegador no ofrece IA integrada.',
  unavailable: 'La IA integrada no está disponible en este dispositivo.',
  downloadable: 'El navegador debe descargar su modelo local la primera vez (puede ocupar varios GB).',
  downloading: 'El navegador está descargando el modelo local…',
  available: 'Modelo local listo.',
};

/** Sugerencias opcionales con la IA integrada del navegador. Nada se aplica sin que el usuario lo elija. */
export function LocalAiPanel({ project, update }: { project: Project; update: Updater }) {
  const [status, setStatus] = useState<LocalAiStatus | null>(null);
  const [busy, setBusy] = useState<{ kind: SuggestionKind; download: number | null } | null>(null);
  const [out, setOut] = useState<{ kind: SuggestionKind; items: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void localAiStatus(project.language).then(setStatus), [project.language]);

  const run = async (kind: SuggestionKind) => {
    setBusy({ kind, download: null });
    setError(null);
    try {
      const items = await suggestWithLocalAi(project, kind, (f) => setBusy({ kind, download: f }));
      setOut({ kind, items });
      setStatus(await localAiStatus(project.language));
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(null);
    }
  };

  if (!status) return null;
  const usable = status === 'available' || status === 'downloadable' || status === 'downloading';
  return (
    <div className="space-y-2 rounded-xl border border-line bg-panel-2 p-3" data-testid="local-ai">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles size={14} className="text-accent" /> IA local del navegador (experimental)</p>
      <p className="text-[11px] text-muted" data-testid="local-ai-status">{STATUS_TEXT[status]} Se ejecuta en tu dispositivo; Ranking Studio no envía el texto a ningún servidor.</p>
      {usable && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!!busy} onClick={() => void run('titles')}>{status === 'available' ? 'Sugerir títulos' : 'Descargar modelo y sugerir títulos'}</Button>
          <Button size="sm" disabled={!!busy} onClick={() => void run('description')}>Sugerir descripción</Button>
        </div>
      )}
      {busy && (busy.download != null ? <><p className="text-[11px] text-muted">Descargando modelo… {Math.round(busy.download * 100)}%</p><Progress value={busy.download} /></> : <p className="text-[11px] text-muted">Generando…</p>)}
      {error && <p className="text-[11px] text-danger">{error}</p>}
      {out && (
        <div className="space-y-1">
          {out.items.map((t, i) => (
            <div key={i} className="rounded-lg bg-panel-3 p-2 text-xs">
              <p className="whitespace-pre-wrap">{t}</p>
              <div className="mt-1 flex gap-1">
                {out.kind === 'titles' ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => update((p) => ({ ...p, title: t }), 'title')}>Usar en el video</Button>
                    <Button size="sm" variant="ghost" onClick={() => update((p) => ({ ...p, publish: { ...p.publish, youtubeTitle: t } }))}>Usar para YouTube</Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => update((p) => ({ ...p, publish: { ...p.publish, description: t } }))}>Usar como descripción</Button>
                )}
              </div>
            </div>
          ))}
          <p className="text-[10px] text-faint">Revisa siempre el texto generado: puede contener errores.</p>
        </div>
      )}
    </div>
  );
}
