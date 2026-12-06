import { useEffect, useState } from 'react';
import { Button } from './ui';

/** Registro del Service Worker con aviso de actualización (nunca recarga sin permiso: podría cortar una exportación). */
export function PwaPrompt() {
  const [update, setUpdate] = useState<null | (() => Promise<void>)>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return;
      const updateSW = registerSW({
        onNeedRefresh: () => setUpdate(() => () => updateSW(true)),
        onOfflineReady: () => setOfflineReady(true),
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(() => setOfflineReady(false), 6000);
    return () => clearTimeout(t);
  }, [offlineReady]);
  if (!update && !offlineReady) return null;
  return (
    <div className="animate-in fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-4 z-50 max-w-xs rounded-xl border border-line bg-panel-2 p-3 text-sm shadow-2xl lg:bottom-4">
      {update ? (
        <>
          <p className="font-bold">Nueva versión disponible</p>
          <p className="mt-1 text-xs text-muted">Actualiza cuando no haya exportaciones en curso.</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="primary" onClick={() => void update()}>
              Actualizar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setUpdate(null)}>
              Más tarde
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="font-bold">Lista para usar sin conexión</p>
          <p className="mt-1 text-xs text-muted">La interfaz y el motor principal quedaron guardados en este dispositivo.</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOfflineReady(false)}>
            Entendido
          </Button>
        </>
      )}
    </div>
  );
}
