/** Screen Wake Lock: evita que la pantalla se apague durante una exportación (si el navegador lo permite). */
export interface WakeLockHandle {
  release(): Promise<void>;
}

export async function acquireWakeLock(): Promise<WakeLockHandle | null> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
  if (!wl) return null;
  let sentinel: { release(): Promise<void> } | null = null;
  const request = async () => {
    try {
      sentinel = await wl.request('screen');
    } catch {
      sentinel = null;
    }
  };
  await request();
  // El bloqueo se libera al ocultar la pestaña; se vuelve a solicitar al volver.
  const onVis = () => {
    if (document.visibilityState === 'visible') void request();
  };
  document.addEventListener('visibilitychange', onVis);
  return {
    release: async () => {
      document.removeEventListener('visibilitychange', onVis);
      await sentinel?.release().catch(() => {});
    },
  };
}
