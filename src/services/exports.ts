import { db, type ExportRecord } from '@/storage/db';
import { deleteExportBlob, getExportBlob, setExportSessionBlob, storeExportBlob, readOpfs } from '@/storage/files';
import type { EngineOutcome } from '@/engines';
import type { Project } from '@/types/project';
import { sanitizeFilename, slugify } from '@/utils/format';
import { uid } from '@/utils/id';
import { useSettings } from './settings';

export function outputFilename(p: Project, ext: string) {
  return sanitizeFilename(p.outputFilename.trim() || slugify(p.name || p.title), ext);
}

export async function finalizeExport(project: Project, outcome: EngineOutcome, exportId: string): Promise<ExportRecord> {
  const keep = useSettings.getState().settings.keepExports;
  let storage: ExportRecord['storage'] = 'none';
  let opfsName: string | null = null;
  if (outcome.opfsName) {
    storage = 'opfs';
    opfsName = outcome.opfsName;
  } else if (outcome.blob) {
    setExportSessionBlob(exportId, outcome.blob);
    if (keep) storage = await storeExportBlob(exportId, outcome.blob);
  }
  const thumb = project.thumbnail ?? (await firstThumb(project));
  const rec: ExportRecord = {
    id: exportId,
    projectId: project.id,
    projectName: project.name,
    channelId: project.channelId,
    templateId: project.templateId,
    filename: outputFilename(project, outcome.extension),
    createdAt: Date.now(),
    size: outcome.size,
    width: outcome.width,
    height: outcome.height,
    fps: outcome.fps,
    duration: outcome.duration,
    videoCodec: outcome.videoCodec,
    audioCodec: outcome.audioCodec,
    mimeType: outcome.mimeType,
    engine: outcome.engine,
    elapsedMs: outcome.elapsedMs,
    storage,
    opfsName,
    thumbnail: thumb,
    notes: outcome.notes,
    validationOk: outcome.validationOk,
    downloaded: false,
  };
  await db.exports.put(rec);
  await db.stats.add({
    type: 'export-success',
    at: rec.createdAt,
    projectId: project.id,
    channelId: project.channelId,
    templateId: project.templateId,
    engine: outcome.engine,
    width: outcome.width,
    height: outcome.height,
    fps: outcome.fps,
    duration: outcome.duration,
    size: outcome.size,
    elapsedMs: outcome.elapsedMs,
  });
  await db.projects.update(project.id, { status: 'exported', updatedAt: Date.now() });
  return rec;
}

async function firstThumb(p: Project): Promise<string | null> {
  const first = [...p.clips].sort((a, b) => b.position - a.position)[0];
  if (!first?.mediaId) return null;
  return (await db.media.get(first.mediaId))?.thumbnail ?? null;
}

export async function exportBlob(rec: ExportRecord): Promise<Blob | null> {
  return getExportBlob(rec.id, rec.storage, rec.opfsName);
}

export function newExportId() {
  return uid('exp');
}

export function opfsExportName(id: string) {
  return `${id}.mp4`;
}

export async function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadExport(rec: ExportRecord): Promise<boolean> {
  const b = await exportBlob(rec);
  if (!b) return false;
  await downloadBlob(new Blob([b], { type: rec.mimeType }), rec.filename);
  await db.exports.update(rec.id, { downloaded: true });
  return true;
}

export async function shareExport(rec: ExportRecord): Promise<'shared' | 'unsupported' | 'cancelled' | 'missing'> {
  const b = await exportBlob(rec);
  if (!b) return 'missing';
  const file = new File([b], rec.filename, { type: rec.mimeType });
  if (!navigator.canShare?.({ files: [file] })) return 'unsupported';
  try {
    await navigator.share({ files: [file], title: rec.projectName });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

export async function saveExportAs(rec: ExportRecord): Promise<boolean> {
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
  if (!picker) return false;
  const b = await exportBlob(rec);
  if (!b) return false;
  const handle = await picker({ suggestedName: rec.filename, types: [{ description: 'Video', accept: { [rec.mimeType]: ['.' + rec.filename.split('.').pop()] } }] });
  const w = await (handle as unknown as { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
  await b.stream().pipeTo(w as unknown as WritableStream<Uint8Array>);
  await db.exports.update(rec.id, { downloaded: true });
  return true;
}

export async function deleteExport(rec: ExportRecord) {
  await deleteExportBlob(rec.id, rec.opfsName);
  await db.exports.delete(rec.id);
}

/** ZIP de resultados. Con selector de archivos se escribe en streaming; si no, en memoria (sin compresión). */
export async function exportResultsZip(records: ExportRecord[], onProgress?: (done: number, total: number) => void): Promise<'saved' | 'downloaded'> {
  const { ZipWriter, BlobWriter, BlobReader } = await import('@zip.js/zip.js');
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
  let writable: WritableStream<Uint8Array> | null = null;
  if (picker) {
    try {
      const h = await picker({ suggestedName: `ranking-studio-${new Date().toISOString().slice(0, 10)}.zip`, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }] });
      writable = (await (h as unknown as { createWritable(): Promise<WritableStream<Uint8Array>> }).createWritable()) as WritableStream<Uint8Array>;
    } catch {
      writable = null;
    }
  }
  const blobWriter = writable ? null : new BlobWriter('application/zip');
  const zip = new ZipWriter(writable ?? blobWriter!, { level: 0, useWebWorkers: false });
  const used = new Set<string>();
  let i = 0;
  const meta: unknown[] = [];
  for (const r of records) {
    const b = await exportBlob(r);
    if (!b) continue;
    let name = r.filename;
    for (let k = 2; used.has(name); k++) name = r.filename.replace(/(\.\w+)$/, `-${k}$1`);
    used.add(name);
    await zip.add(name, new BlobReader(b));
    const p = await db.projects.get(r.projectId);
    meta.push({ file: name, project: r.projectName, title: p?.title, publish: p?.publish, duration: r.duration, resolution: `${r.width}x${r.height}`, fps: r.fps });
    onProgress?.(++i, records.length);
  }
  await zip.add('metadata.json', new BlobReader(new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' })));
  await zip.close();
  if (blobWriter) {
    await downloadBlob(await blobWriter.getData(), `ranking-studio-${new Date().toISOString().slice(0, 10)}.zip`);
    return 'downloaded';
  }
  return 'saved';
}

export async function isExportAvailable(rec: ExportRecord): Promise<boolean> {
  if (rec.storage === 'opfs') return !!(await readOpfs('exports', rec.opfsName ?? rec.id));
  return !!(await exportBlob(rec));
}
