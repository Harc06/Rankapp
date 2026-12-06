/**
 * Almacenamiento de archivos pesados: OPFS cuando está disponible (streaming, sin cargar todo en memoria),
 * IndexedDB (Blob) como alternativa, o referencias de sesión cuando el usuario prefiere no copiar archivos.
 * Los archivos NUNCA salen del dispositivo.
 */
import { db, type BlobStorage } from './db';

const session = new Map<string, Blob>();

export function hasOpfs(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.storage && typeof navigator.storage.getDirectory === 'function';
}

async function dir(name: 'media' | 'exports'): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(name, { create: true });
}

let opfsWorker: Worker | null = null;
let reqId = 0;
const pending = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();

function getOpfsWorker(): Worker {
  if (!opfsWorker) {
    opfsWorker = new Worker(new URL('../workers/opfs.worker.ts', import.meta.url), { type: 'module' });
    opfsWorker.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; error?: string }>) => {
      const p = pending.get(ev.data.id);
      if (!p) return;
      pending.delete(ev.data.id);
      if (ev.data.ok) p.resolve();
      else p.reject(new Error(ev.data.error ?? 'Error de OPFS'));
    };
  }
  return opfsWorker;
}

/** Escribe un Blob en OPFS por streaming (createWritable o, en Safari, SyncAccessHandle dentro de un worker). */
export async function writeOpfs(folder: 'media' | 'exports', name: string, blob: Blob): Promise<void> {
  const d = await dir(folder);
  const fh = await d.getFileHandle(name, { create: true });
  const anyFh = fh as unknown as { createWritable?: () => Promise<FileSystemWritableFileStream> };
  if (typeof anyFh.createWritable === 'function') {
    const w = await anyFh.createWritable();
    try {
      await blob.stream().pipeTo(w as unknown as WritableStream<Uint8Array>);
    } catch (e) {
      try {
        await w.abort();
      } catch {
        /* ignorar */
      }
      throw e;
    }
    return;
  }
  const id = ++reqId;
  await new Promise<void>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getOpfsWorker().postMessage({ id, folder, name, blob });
  });
}

export async function readOpfs(folder: 'media' | 'exports', name: string): Promise<File | null> {
  try {
    const d = await dir(folder);
    const fh = await d.getFileHandle(name);
    return await fh.getFile();
  } catch {
    return null;
  }
}

export async function removeOpfs(folder: 'media' | 'exports', name: string) {
  try {
    const d = await dir(folder);
    await d.removeEntry(name);
  } catch {
    /* ignorar */
  }
}

export async function listOpfs(folder: 'media' | 'exports'): Promise<string[]> {
  try {
    const d = await dir(folder);
    const names: string[] = [];
    for await (const key of (d as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(key);
    return names;
  } catch {
    return [];
  }
}

/** Guarda el contenido de un medio. Devuelve el tipo de almacenamiento finalmente utilizado. */
export async function storeMediaBlob(id: string, blob: Blob, preferPersist: boolean): Promise<BlobStorage> {
  session.set(id, blob);
  if (!preferPersist) return 'session';
  if (hasOpfs()) {
    try {
      await writeOpfs('media', id, blob);
      return 'opfs';
    } catch (e) {
      console.warn('[files] OPFS no disponible, usando IndexedDB', e);
    }
  }
  try {
    await db.mediaBlobs.put({ id, blob });
    return 'idb';
  } catch (e) {
    console.warn('[files] IndexedDB no pudo guardar el archivo', e);
    return 'session';
  }
}

export async function getMediaBlob(id: string, storage?: BlobStorage): Promise<Blob | null> {
  const s = session.get(id);
  if (s) return s;
  let b: Blob | null = null;
  if (storage === 'opfs' || (!storage && hasOpfs())) b = await readOpfs('media', id);
  if (!b && storage !== 'opfs') b = (await db.mediaBlobs.get(id))?.blob ?? null;
  if (b) session.set(id, b);
  return b;
}

export function setSessionBlob(id: string, blob: Blob) {
  session.set(id, blob);
}

export function hasSessionBlob(id: string) {
  return session.has(id);
}

export async function deleteMediaBlob(id: string) {
  session.delete(id);
  await removeOpfs('media', id);
  await db.mediaBlobs.delete(id);
}

export async function storeExportBlob(id: string, blob: Blob): Promise<'opfs' | 'idb' | 'none'> {
  if (hasOpfs()) {
    try {
      await writeOpfs('exports', id, blob);
      return 'opfs';
    } catch {
      /* alternativa */
    }
  }
  try {
    await db.exportBlobs.put({ id, blob });
    return 'idb';
  } catch {
    return 'none';
  }
}

const exportSession = new Map<string, Blob>();
export function setExportSessionBlob(id: string, b: Blob) {
  exportSession.set(id, b);
}

export async function getExportBlob(id: string, storage: 'opfs' | 'idb' | 'none', opfsName: string | null): Promise<Blob | null> {
  const s = exportSession.get(id);
  if (s) return s;
  if (storage === 'opfs') return readOpfs('exports', opfsName ?? id);
  if (storage === 'idb') return (await db.exportBlobs.get(id))?.blob ?? null;
  return null;
}

export async function deleteExportBlob(id: string, opfsName: string | null) {
  exportSession.delete(id);
  await removeOpfs('exports', opfsName ?? id);
  await db.exportBlobs.delete(id);
}

export interface StorageEstimate {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

export async function estimateStorage(): Promise<StorageEstimate> {
  const s = navigator.storage;
  const est = s?.estimate ? await s.estimate().catch(() => null) : null;
  const persisted = s?.persisted ? await s.persisted().catch(() => null) : null;
  return { usage: est?.usage ?? null, quota: est?.quota ?? null, persisted };
}

/** Solicita almacenamiento persistente. El navegador puede rechazarlo. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Huella rápida para detectar duplicados sin leer el archivo completo. */
export async function fingerprint(file: Blob): Promise<string> {
  const chunk = 64 * 1024;
  const parts = [file.slice(0, chunk), file.slice(Math.max(0, file.size / 2 - chunk / 2), file.size / 2 + chunk / 2), file.slice(Math.max(0, file.size - chunk))];
  const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (crypto?.subtle) {
    const h = await crypto.subtle.digest('SHA-256', buf);
    return `${file.size}:${Array.from(new Uint8Array(h).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  let x = 2166136261;
  for (const b of buf) x = Math.imul(x ^ b, 16777619);
  return `${file.size}:${(x >>> 0).toString(16)}`;
}
