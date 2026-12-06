/**
 * Motor C: FFmpeg WebAssembly (alternativa). Se carga SOLO cuando se necesita (import dinámico) y
 * desde el mismo origen (/engines/ffmpeg/...). Usa la versión multihilo cuando la página está aislada
 * (crossOriginIsolated) y la de un solo hilo en caso contrario.
 *
 * Usos: convertir clips con códecs/contenedores que WebCodecs no puede decodificar (AVI, MPEG, MKV con
 * códecs no soportados, HEVC en navegadores sin soporte...) a MP4 H.264/AAC, y convertir WebM → MP4.
 * Los archivos de entrada se montan con WORKERFS para no copiarlos completos en la memoria de WASM.
 */
import type { FFmpeg } from '@ffmpeg/ffmpeg';

let instance: Promise<{ ffmpeg: FFmpeg; multithread: boolean }> | null = null;
/** Se activa si el núcleo multihilo falla en ejecución (p. ej. «function signature mismatch» observado en Chromium 158). */
let multithreadBroken = false;

export function ffmpegMultithreadAvailable(): boolean {
  return !multithreadBroken && typeof SharedArrayBuffer !== 'undefined' && !!(globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated;
}

export function loadFFmpeg(onLog?: (line: string) => void): Promise<{ ffmpeg: FFmpeg; multithread: boolean }> {
  if (!instance) {
    instance = (async () => {
      const { FFmpeg } = await import('@ffmpeg/ffmpeg');
      const ffmpeg = new FFmpeg();
      if (onLog) ffmpeg.on('log', ({ message }) => onLog(message));
      const mt = ffmpegMultithreadAvailable();
      const base = new URL(mt ? '/engines/ffmpeg/mt/' : '/engines/ffmpeg/st/', location.href).href;
      await ffmpeg.load({
        coreURL: base + 'ffmpeg-core.js',
        wasmURL: base + 'ffmpeg-core.wasm',
        ...(mt ? { workerURL: base + 'ffmpeg-core.worker.js' } : {}),
      });
      return { ffmpeg, multithread: mt };
    })();
    instance.catch(() => (instance = null));
  }
  return instance;
}

export function unloadFFmpeg() {
  if (!instance) return;
  void instance.then(({ ffmpeg }) => ffmpeg.terminate()).catch(() => {});
  instance = null;
}

let counter = 0;

export interface ConvertOptions {
  /** Calidad x264 (CRF): menor = mejor calidad. */
  crf?: number;
  preset?: 'ultrafast' | 'veryfast' | 'faster' | 'fast' | 'medium';
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
}

async function convertOnce(file: Blob, name: string, opts: ConvertOptions): Promise<Blob> {
  if (file.size > 2 * 1024 ** 3) throw new Error('El archivo supera 2 GB: FFmpeg WASM no puede procesarlo de forma fiable en el navegador.');
  const { ffmpeg } = await loadFFmpeg();
  const id = ++counter;
  const dir = `/in${id}`;
  const safe = `input${id}.${(name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin'}`;
  const out = `/out${id}.mp4`;
  const onProgress = ({ progress }: { progress: number }) => opts.onProgress?.(Math.max(0, Math.min(1, progress)));
  ffmpeg.on('progress', onProgress);
  const { FFFSType } = await import('@ffmpeg/ffmpeg');
  let mounted = false;
  try {
    await ffmpeg.createDir(dir);
    try {
      await ffmpeg.mount(FFFSType.WORKERFS, { files: [new File([file], safe)] }, dir);
      mounted = true;
    } catch {
      // Alternativa: copiar a MEMFS (usa más memoria).
      await ffmpeg.writeFile(`${dir}/${safe}`, new Uint8Array(await file.arrayBuffer()));
    }
    const code = await ffmpeg.exec(
      ['-i', `${dir}/${safe}`, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', opts.preset ?? 'veryfast', '-crf', String(opts.crf ?? 18), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out],
      undefined,
      { signal: opts.signal },
    );
    if (code !== 0) throw new Error(`FFmpeg terminó con código ${code}. El formato puede no estar soportado.`);
    const data = await ffmpeg.readFile(out);
    if (typeof data === 'string') throw new Error('Salida inesperada de FFmpeg.');
    return new Blob([data as Uint8Array<ArrayBuffer>], { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', onProgress);
    await ffmpeg.deleteFile(out).catch(() => {});
    if (mounted) await ffmpeg.unmount(dir).catch(() => {});
    else await ffmpeg.deleteFile(`${dir}/${safe}`).catch(() => {});
    await ffmpeg.deleteDir(dir).catch(() => {});
  }
}

/**
 * Convierte cualquier archivo que FFmpeg entienda a MP4 H.264 + AAC (faststart).
 * Si el núcleo multihilo falla durante la ejecución, se descarta y se reintenta una vez con el de un hilo.
 */
export async function convertToMp4(file: Blob, name: string, opts: ConvertOptions = {}): Promise<Blob> {
  const { multithread } = await loadFFmpeg();
  try {
    return await convertOnce(file, name, opts);
  } catch (e) {
    if (!multithread || opts.signal?.aborted || /código|supera 2 GB/.test((e as Error).message ?? '')) throw e;
    multithreadBroken = true;
    unloadFFmpeg();
    return convertOnce(file, name, opts);
  }
}
