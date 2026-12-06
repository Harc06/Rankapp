/**
 * Importación de medios a la biblioteca local: validación, análisis real, miniaturas, huella para
 * duplicados y almacenamiento (OPFS / IndexedDB / solo sesión). Los archivos originales no se modifican.
 */
import { db, type MediaAsset, type MediaKind } from '@/storage/db';
import { fingerprint, setSessionBlob, storeMediaBlob, deleteMediaBlob } from '@/storage/files';
import { detectKind, probeMedia } from '@/media/probe';
import { uid } from '@/utils/id';
import { useSettings } from './settings';
import { loadFontData } from '@/core/fonts';

export const MAX_FILE_BYTES = 8 * 1024 ** 3; // límite de seguridad por archivo (8 GB)

export interface ImportedMedia {
  asset: MediaAsset;
  warnings: string[];
  usable: boolean;
  duplicateOf: string | null;
}

export interface ImportOptions {
  persist?: boolean;
  onProgress?: (done: number, total: number, name: string) => void;
  /** Reutiliza un medio existente si la huella coincide. */
  dedupe?: boolean;
}

function fileRelativePath(f: File): string {
  return (f as File & { webkitRelativePath?: string; relativePath?: string }).relativePath || f.webkitRelativePath || '';
}

export async function importFile(file: File, opts: ImportOptions = {}): Promise<ImportedMedia> {
  const kind = detectKind(file);
  if (!kind) throw new Error(`Tipo de archivo no admitido: ${file.name}`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} supera el límite de seguridad de 8 GB.`);
  if (file.size === 0) throw new Error(`${file.name} está vacío.`);
  const fp = await fingerprint(file);
  if (opts.dedupe !== false) {
    const dup = await db.media.where('fingerprint').equals(fp).first();
    if (dup) {
      setSessionBlob(dup.id, file);
      return { asset: dup, warnings: [], usable: dup.meta ? dup.meta.canDecodeVideo || dup.meta.canDecodeAudio || kind === 'font' : true, duplicateOf: dup.id };
    }
  }
  const id = uid('med');
  let warnings: string[] = [];
  let meta: MediaAsset['meta'] = null;
  let thumbnail: string | null = null;
  let usable = true;
  let fontFamily: string | undefined;
  if (kind === 'font') {
    fontFamily = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    try {
      await loadFontData(fontFamily, 400, await file.arrayBuffer());
    } catch {
      throw new Error(`${file.name} no es una fuente compatible con este navegador.`);
    }
  } else {
    const pr = await probeMedia(file, kind);
    meta = pr.meta;
    thumbnail = pr.thumbnail;
    warnings = pr.warnings;
    usable = pr.usable;
  }
  const persist = opts.persist ?? useSettings.getState().settings.keepMediaLocal;
  const storage = await storeMediaBlob(id, file, persist);
  if (persist && storage === 'session') warnings.push('No se pudo guardar una copia local: el archivo deberá seleccionarse de nuevo tras recargar la página.');
  const asset: MediaAsset = {
    id,
    kind,
    name: file.name,
    relativePath: fileRelativePath(file),
    size: file.size,
    mimeType: file.type || meta?.mimeType || '',
    lastModified: file.lastModified,
    createdAt: Date.now(),
    storage,
    meta,
    thumbnail,
    favorite: false,
    tags: [],
    category: '',
    fingerprint: fp,
    author: '',
    sourceUrl: '',
    origin: '',
    license: '',
    permissions: '',
    notes: '',
    usedIn: [],
    ...(fontFamily ? { fontFamily, fontWeight: 400 } : {}),
  };
  await db.media.put(asset);
  return { asset, warnings, usable, duplicateOf: null };
}

export async function importFiles(files: File[], opts: ImportOptions = {}): Promise<{ imported: ImportedMedia[]; errors: string[] }> {
  const imported: ImportedMedia[] = [];
  const errors: string[] = [];
  let i = 0;
  for (const f of files) {
    opts.onProgress?.(i, files.length, f.name);
    try {
      imported.push(await importFile(f, opts));
    } catch (e) {
      errors.push((e as Error).message);
    }
    i++;
  }
  opts.onProgress?.(files.length, files.length, '');
  return { imported, errors };
}

/** Reemplaza el contenido de un medio existente (reasociación tras perder acceso al archivo). */
export async function relinkMedia(id: string, file: File): Promise<void> {
  const row = await db.media.get(id);
  if (!row) throw new Error('Medio no encontrado.');
  const persist = useSettings.getState().settings.keepMediaLocal;
  const storage = await storeMediaBlob(id, file, persist);
  await db.media.update(id, { storage, size: file.size, lastModified: file.lastModified, fingerprint: await fingerprint(file) });
}

export async function deleteMedia(id: string) {
  await deleteMediaBlob(id);
  await db.media.delete(id);
}

export async function mediaKindCounts(): Promise<Record<MediaKind, number>> {
  const all = await db.media.toArray();
  const out: Record<MediaKind, number> = { video: 0, audio: 0, image: 0, font: 0 };
  for (const m of all) out[m.kind]++;
  return out;
}

/** Recarga las fuentes personalizadas guardadas para que estén disponibles en la vista previa. */
export async function loadStoredFonts() {
  const { getMediaBlob } = await import('@/storage/files');
  for (const f of await db.media.where('kind').equals('font').toArray()) {
    const b = await getMediaBlob(f.id, f.storage);
    if (b && f.fontFamily) await loadFontData(f.fontFamily, f.fontWeight ?? 400, await b.arrayBuffer()).catch(() => {});
  }
}
