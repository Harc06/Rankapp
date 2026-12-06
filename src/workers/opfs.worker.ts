/// <reference lib="webworker" />
/**
 * Escritura en OPFS mediante FileSystemSyncAccessHandle (disponible en workers, incluido Safari),
 * para navegadores sin createWritable(). Copia por bloques: nunca carga el archivo completo en memoria.
 */
const scope = self as unknown as DedicatedWorkerGlobalScope;

interface SyncHandle {
  write(d: Uint8Array, o: { at: number }): number;
  truncate(n: number): void;
  flush(): void;
  close(): void;
}

scope.onmessage = async (ev: MessageEvent<{ id: number; folder: string; name: string; blob: Blob }>) => {
  const { id, folder, name, blob } = ev.data;
  let handle: SyncHandle | null = null;
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(folder, { create: true });
    const fh = await dir.getFileHandle(name, { create: true });
    handle = await (fh as unknown as { createSyncAccessHandle(): Promise<SyncHandle> }).createSyncAccessHandle();
    handle.truncate(0);
    const reader = blob.stream().getReader();
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      at += handle.write(value, { at });
    }
    handle.flush();
    scope.postMessage({ id, ok: true });
  } catch (e) {
    scope.postMessage({ id, ok: false, error: (e as Error).message });
  } finally {
    handle?.close();
  }
};
