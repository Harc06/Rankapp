import { useRef, useState, type ReactNode } from 'react';
import { FolderOpen, FileArchive, Upload, Loader2 } from 'lucide-react';
import { Button, cn } from '@/components/ui';
import { importFiles, type ImportedMedia } from '@/services/media';
import { requestPersistence } from '@/storage/files';
import { extractZipMedia } from '@/batch/zipImport';
import { toast } from '@/state/toast';

let askedPersist = false;

/** Recorre entradas de arrastrar y soltar (incluye carpetas cuando el navegador lo permite). */
async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? []);
  const entries = items.map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return Array.from(dt.files);
  const out: File[] = [];
  const walk = async (e: FileSystemEntry, path: string): Promise<void> => {
    if (e.isFile) {
      const f = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      Object.defineProperty(f, 'relativePath', { value: path + f.name });
      out.push(f);
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c, `${path}${e.name}/`);
      }
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}

export interface ClipImporterProps {
  onImported: (items: ImportedMedia[], rawFiles: File[]) => void;
  accept?: string;
  compact?: boolean;
  children?: ReactNode;
  allowZip?: boolean;
  allowFolder?: boolean;
}

export function ClipImporter({ onImported, accept = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.mpg,.mpeg', compact, allowZip = true, allowFolder = true }: ClipImporterProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const handle = async (files: File[]) => {
    if (!files.length) return;
    if (!askedPersist) {
      askedPersist = true;
      void requestPersistence();
    }
    setBusy(`Analizando 0/${files.length}…`);
    try {
      let list = files;
      const zips = files.filter((f) => /\.zip$/i.test(f.name));
      if (zips.length) {
        list = files.filter((f) => !/\.zip$/i.test(f.name));
        for (const z of zips) {
          setBusy(`Descomprimiendo ${z.name}…`);
          list.push(...(await extractZipMedia(z, (n) => setBusy(`Descomprimiendo ${z.name}: ${n} archivos`))));
        }
      }
      const { imported, errors } = await importFiles(list, { onProgress: (d, t, n) => setBusy(`Analizando ${d}/${t} ${n}`) });
      errors.forEach((e) => toast.error('No se pudo importar', e));
      const warn = imported.flatMap((i) => i.warnings);
      if (warn.length) toast.warn('Revisa los clips', warn.slice(0, 2).join(' '));
      onImported(imported, list);
    } catch (e) {
      toast.error('Error de importación', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setOver(false);
        await handle(await filesFromDataTransfer(e.dataTransfer));
      }}
      className={cn('rounded-xl border border-dashed transition-colors', over ? 'border-accent bg-accent/5' : 'border-line-2', compact ? 'p-3' : 'p-5')}
    >
      <input ref={fileRef} type="file" multiple accept={accept} className="hidden" data-testid="file-input" onChange={(e) => void handle(Array.from(e.target.files ?? [])).finally(() => (e.target.value = ''))} />
      <input
        ref={dirRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => void handle(Array.from(e.target.files ?? [])).finally(() => (e.target.value = ''))}
      />
      <input ref={zipRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => void handle(Array.from(e.target.files ?? [])).finally(() => (e.target.value = ''))} />
      {busy ? (
        <div className="flex items-center justify-center gap-2 py-3 text-sm text-muted">
          <Loader2 size={16} className="animate-spin text-accent" /> {busy}
        </div>
      ) : (
        <div className={cn('flex flex-col items-center gap-3 text-center', compact && 'sm:flex-row sm:justify-between sm:text-left')}>
          {!compact && (
            <div>
              <Upload className="mx-auto mb-2 text-accent" size={26} />
              <p className="text-sm font-bold">Selecciona o arrastra tus clips</p>
              <p className="mt-0.5 text-xs text-muted">MP4, MOV, WebM, M4V… Se analizan localmente; nada se sube a internet.</p>
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" size={compact ? 'sm' : 'md'} onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Seleccionar videos
            </Button>
            {allowFolder && 'webkitdirectory' in document.createElement('input') && (
              <Button variant="outline" size={compact ? 'sm' : 'md'} onClick={() => dirRef.current?.click()}>
                <FolderOpen size={15} /> Carpeta
              </Button>
            )}
            {allowZip && (
              <Button variant="outline" size={compact ? 'sm' : 'md'} onClick={() => zipRef.current?.click()}>
                <FileArchive size={15} /> ZIP
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
