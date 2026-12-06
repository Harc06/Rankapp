/**
 * Importación ZIP incremental con zip.js: lee el índice central y extrae entrada por entrada
 * (no descomprime todo en memoria). Valida rutas, tamaños y cantidad para evitar ZIP maliciosos.
 */
import { detectKind } from '@/media/probe';

export const ZIP_LIMITS = {
  maxEntries: 2000,
  maxEntryBytes: 8 * 1024 ** 3,
  maxTotalBytes: 32 * 1024 ** 3,
  /** Relación máxima tamaño descomprimido / comprimido (bomba ZIP). */
  maxRatio: 200,
};

export function safeZipPath(name: string): string | null {
  const norm = name.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) return null;
  const parts = norm.split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) return null;
  if (parts.some((p) => p.startsWith('__MACOSX') || p.startsWith('.'))) return null;
  return parts.join('/');
}

export async function extractZipMedia(zipFile: Blob, onCount?: (n: number) => void, opts: { includeJson?: boolean } = {}): Promise<File[]> {
  const { ZipReader, BlobReader, BlobWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(zipFile), { useWebWorkers: false });
  const out: File[] = [];
  try {
    const entries = await reader.getEntries();
    if (entries.length > ZIP_LIMITS.maxEntries) throw new Error(`El ZIP contiene demasiados archivos (${entries.length}).`);
    let total = 0;
    for (const e of entries) {
      if (e.directory) continue;
      const path = safeZipPath(e.filename);
      if (!path) continue;
      const base = path.split('/').pop()!;
      const isManifest = opts.includeJson && /\.(json|csv)$/i.test(base);
      if (!isManifest && !detectKind({ name: base, type: '' })) continue;
      if (e.uncompressedSize > ZIP_LIMITS.maxEntryBytes) throw new Error(`${base} es demasiado grande.`);
      if (e.compressedSize > 0 && e.uncompressedSize / e.compressedSize > ZIP_LIMITS.maxRatio && e.uncompressedSize > 50 * 1024 ** 2)
        throw new Error(`${base} tiene una relación de compresión sospechosa.`);
      total += e.uncompressedSize;
      if (total > ZIP_LIMITS.maxTotalBytes) throw new Error('El contenido del ZIP supera el límite de seguridad.');
      if (!('getData' in e) || typeof e.getData !== 'function') continue;
      const blob = await e.getData(new BlobWriter());
      const f = new File([blob], base, { type: guessType(base), lastModified: e.lastModDate?.getTime() ?? Date.now() });
      Object.defineProperty(f, 'relativePath', { value: path });
      out.push(f);
      onCount?.(out.length);
    }
  } finally {
    await reader.close();
  }
  return out;
}

function guessType(name: string): string {
  const ext = name.split('.').pop()!.toLowerCase();
  const map: Record<string, string> = {
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', json: 'application/json', csv: 'text/csv',
  };
  return map[ext] ?? '';
}
