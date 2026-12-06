/**
 * Detección de capacidades en tiempo de ejecución. Se basa en APIs y pruebas reales
 * (isConfigSupported, creación de contextos, validación WASM), nunca en el modelo del dispositivo.
 */
import type { VideoCodec } from 'mediabunny';

export type Profile = 'basic' | 'standard' | 'high' | 'pro';
export type RecommendedEngine = 'webcodecs-worker' | 'webcodecs-main' | 'mediarecorder' | 'none';

export interface ResolutionSupport {
  label: string;
  width: number;
  height: number;
  fps: number;
  codecs: VideoCodec[];
}

export interface Capabilities {
  checkedAt: number;
  browser: string;
  platform: string;
  userAgent: string;
  secureContext: boolean;
  webcodecs: { videoEncoder: boolean; videoDecoder: boolean; audioEncoder: boolean; audioDecoder: boolean };
  webgpu: boolean;
  webgpuAdapter: string | null;
  webgl: 'webgl2' | 'webgl' | null;
  offscreenCanvas: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  workers: boolean;
  worker: { offscreen2d: boolean; fonts: boolean; videoEncoder: boolean } | null;
  opfs: boolean;
  opfsSyncHandle: boolean;
  indexedDB: boolean;
  fileSystemAccess: { open: boolean; save: boolean; directory: boolean };
  directoryInput: boolean;
  mediaRecorder: { available: boolean; mp4: string | null; webm: string | null };
  canvasCaptureStream: boolean;
  webShareFiles: boolean;
  wakeLock: boolean;
  wasm: boolean;
  wasmSimd: boolean;
  wasmThreads: boolean;
  cores: number | null;
  memoryGB: number | null;
  storage: { usage: number | null; quota: number | null; persisted: boolean | null };
  videoEncode: Record<string, boolean>;
  videoDecode: Record<string, boolean>;
  audioEncode: Record<string, boolean>;
  audioDecode: Record<string, boolean>;
  resolutions: ResolutionSupport[];
  emojiInCanvas: boolean;
  isIOS: boolean;
  profile: Profile;
  recommended: RecommendedEngine;
  notes: string[];
}

function detectBrowser(ua: string): string {
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/CriOS/.test(ua)) return 'Chrome (iOS, motor WebKit)';
  if (/FxiOS/.test(ua)) return 'Firefox (iOS, motor WebKit)';
  if (/Chrome\//.test(ua)) return /Android/.test(ua) ? 'Chrome (Android)' : 'Chrome / Chromium';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Desconocido';
}

function detectPlatform(ua: string): string {
  if (/iPhone/.test(ua)) return 'iPhone (iOS)';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad (iPadOS)';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Desconocida';
}

// Módulo WASM mínimo que usa una instrucción SIMD (v128) para detectar soporte.
const SIMD_WASM = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
function wasmSharedMemory(): boolean {
  try {
    if (typeof SharedArrayBuffer === 'undefined') return false;
    const m = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true });
    return m.buffer instanceof SharedArrayBuffer;
  } catch {
    return false;
  }
}

function wasmValidate(bytes: Uint8Array<ArrayBuffer>): boolean {
  try {
    return typeof WebAssembly !== 'undefined' && WebAssembly.validate(bytes);
  } catch {
    return false;
  }
}

export function detectEmojiInCanvas(): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d');
    if (!x) return false;
    x.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    x.textBaseline = 'top';
    x.fillText('😂', 0, 0);
    const d = x.getImageData(0, 0, 32, 32).data;
    let colored = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (Math.abs(d[i] - d[i + 1]) > 25 || Math.abs(d[i + 1] - d[i + 2]) > 25)) colored++;
    return colored > 10;
  } catch {
    return false;
  }
}

function probeWorker(): Promise<Capabilities['worker']> {
  return new Promise((resolve) => {
    let w: Worker;
    try {
      w = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => {
      w.terminate();
      resolve(null);
    }, 4000);
    w.onmessage = (ev) => {
      clearTimeout(timer);
      w.terminate();
      const d = ev.data;
      resolve({ offscreen2d: !!d.offscreen2d, fonts: !!d.fonts, videoEncoder: !!d.videoEncoder });
    };
    w.onerror = () => {
      clearTimeout(timer);
      w.terminate();
      resolve(null);
    };
    w.postMessage({ type: 'probe' });
  });
}

const RES_TESTS: { label: string; width: number; height: number; fps: number }[] = [
  { label: '720×1280 · 30', width: 720, height: 1280, fps: 30 },
  { label: '1080×1920 · 30', width: 1080, height: 1920, fps: 30 },
  { label: '1080×1920 · 60', width: 1080, height: 1920, fps: 60 },
  { label: '1440×2560 · 30', width: 1440, height: 2560, fps: 30 },
  { label: '2160×3840 · 30', width: 2160, height: 3840, fps: 30 },
  { label: '2160×3840 · 60', width: 2160, height: 3840, fps: 60 },
];

let cached: Promise<Capabilities> | null = null;

export function getCapabilities(force = false): Promise<Capabilities> {
  if (!cached || force) cached = detect();
  return cached;
}

async function detect(): Promise<Capabilities> {
  const ua = navigator.userAgent;
  const notes: string[] = [];
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const webcodecs = {
    videoEncoder: typeof VideoEncoder !== 'undefined',
    videoDecoder: typeof VideoDecoder !== 'undefined',
    audioEncoder: typeof AudioEncoder !== 'undefined',
    audioDecoder: typeof AudioDecoder !== 'undefined',
  };
  let webgl: Capabilities['webgl'] = null;
  try {
    const c = document.createElement('canvas');
    webgl = c.getContext('webgl2') ? 'webgl2' : c.getContext('webgl') ? 'webgl' : null;
  } catch {
    webgl = null;
  }
  let webgpuAdapter: string | null = null;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ info?: { vendor?: string; architecture?: string } } | null> } }).gpu;
  if (gpu) {
    try {
      const ad = await gpu.requestAdapter();
      if (ad) webgpuAdapter = [ad.info?.vendor, ad.info?.architecture].filter(Boolean).join(' ') || 'disponible';
    } catch {
      webgpuAdapter = null;
    }
  }
  const opfs = !!navigator.storage?.getDirectory;
  const opfsSyncHandle = typeof FileSystemFileHandle !== 'undefined' && 'createSyncAccessHandle' in FileSystemFileHandle.prototype;
  const w = window as unknown as Record<string, unknown>;
  const input = document.createElement('input');
  const directoryInput = 'webkitdirectory' in input;
  const mr = typeof MediaRecorder !== 'undefined';
  const mp4Types = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  const webmTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mediaRecorder = {
    available: mr,
    mp4: mr ? (mp4Types.find((t) => MediaRecorder.isTypeSupported(t)) ?? null) : null,
    webm: mr ? (webmTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? null) : null,
  };
  let webShareFiles = false;
  try {
    webShareFiles = !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], 'a.mp4', { type: 'video/mp4' })] });
  } catch {
    webShareFiles = false;
  }
  const est = navigator.storage?.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => null) : null;

  const videoEncode: Record<string, boolean> = {};
  const videoDecode: Record<string, boolean> = {};
  const audioEncode: Record<string, boolean> = {};
  const audioDecode: Record<string, boolean> = {};
  const vcodecs: VideoCodec[] = ['avc', 'hevc', 'vp9', 'av1'];
  const { canDecodeAudio, canDecodeVideo, canEncodeAudio, canEncodeVideo } = await import('mediabunny');
  if (webcodecs.videoEncoder) for (const c of vcodecs) videoEncode[c] = await canEncodeVideo(c, { width: 1080, height: 1920, bitrate: 10e6, frameRate: 30 }).catch(() => false);
  if (webcodecs.videoDecoder) for (const c of vcodecs) videoDecode[c] = await canDecodeVideo(c).catch(() => false);
  if (webcodecs.audioEncoder) for (const c of ['aac', 'opus'] as const) audioEncode[c] = await canEncodeAudio(c, { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 }).catch(() => false);
  if (webcodecs.audioDecoder) for (const c of ['aac', 'opus', 'mp3'] as const) audioDecode[c] = await canDecodeAudio(c).catch(() => false);

  const resolutions: ResolutionSupport[] = [];
  if (webcodecs.videoEncoder) {
    for (const r of RES_TESTS) {
      const codecs: VideoCodec[] = [];
      for (const c of vcodecs) {
        const pixels = r.width * r.height;
        const br = Math.round(Math.min(60e6, (pixels / (1080 * 1920)) * 12e6 * (r.fps / 30)));
        if (await canEncodeVideo(c, { width: r.width, height: r.height, bitrate: br, frameRate: r.fps }).catch(() => false)) codecs.push(c);
      }
      resolutions.push({ ...r, codecs });
    }
  }

  const worker = typeof Worker !== 'undefined' ? await probeWorker() : null;
  const cores = navigator.hardwareConcurrency || null;
  const memoryGB = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null;

  const anyEncode = Object.values(videoEncode).some(Boolean);
  let recommended: RecommendedEngine = 'none';
  if (anyEncode && webcodecs.videoDecoder) recommended = worker?.offscreen2d && worker.fonts && worker.videoEncoder ? 'webcodecs-worker' : 'webcodecs-main';
  else if (mediaRecorder.available && 'captureStream' in HTMLCanvasElement.prototype) recommended = 'mediarecorder';

  const res = (label: string) => resolutions.find((r) => r.label === label)?.codecs.length ?? 0;
  let profile: Profile = 'basic';
  if (recommended.startsWith('webcodecs') && res('1080×1920 · 30') > 0) {
    profile = 'standard';
    if ((res('1080×1920 · 60') > 0 || res('1440×2560 · 30') > 0) && recommended === 'webcodecs-worker' && (cores ?? 4) >= 4) profile = 'high';
    if (profile === 'high' && res('2160×3840 · 30') > 0 && (cores ?? 0) >= 8) profile = 'pro';
  }

  if (isIOS) notes.push('En iPhone/iPad, bloquear la pantalla, cambiar de app o cerrar Safari puede suspender o detener el renderizado. El sistema puede liberar memoria bajo presión.');
  if (!crossOriginIsolated) notes.push('La página no está aislada (crossOriginIsolated = false): FFmpeg WASM funcionará solo en modo de un hilo.');
  if (recommended === 'mediarecorder') notes.push('Tu navegador no ofrece WebCodecs completo: se usará grabación en tiempo real (MediaRecorder), más lenta y con formato dependiente del navegador.');
  if (recommended === 'none') notes.push('Este navegador no dispone de ninguna API para codificar video. Actualiza el navegador o usa Chrome, Edge o Safari 16.4+.');

  return {
    checkedAt: Date.now(),
    browser: detectBrowser(ua),
    platform: detectPlatform(ua),
    userAgent: ua,
    secureContext: window.isSecureContext,
    webcodecs,
    webgpu: !!gpu,
    webgpuAdapter,
    webgl,
    offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
    sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    crossOriginIsolated: !!window.crossOriginIsolated,
    workers: typeof Worker !== 'undefined',
    worker,
    opfs,
    opfsSyncHandle,
    indexedDB: typeof indexedDB !== 'undefined',
    fileSystemAccess: { open: 'showOpenFilePicker' in w, save: 'showSaveFilePicker' in w, directory: 'showDirectoryPicker' in w },
    directoryInput,
    mediaRecorder,
    canvasCaptureStream: 'captureStream' in HTMLCanvasElement.prototype,
    webShareFiles,
    wakeLock: 'wakeLock' in navigator,
    wasm: typeof WebAssembly !== 'undefined',
    wasmSimd: wasmValidate(SIMD_WASM),
    wasmThreads: wasmSharedMemory(),
    cores,
    memoryGB,
    storage: { usage: est?.usage ?? null, quota: est?.quota ?? null, persisted },
    videoEncode,
    videoDecode,
    audioEncode,
    audioDecode,
    resolutions,
    emojiInCanvas: detectEmojiInCanvas(),
    isIOS,
    profile,
    recommended,
    notes,
  };
}

export const PROFILE_LABEL: Record<Profile, string> = {
  basic: 'Compatibilidad básica',
  standard: 'Estándar',
  high: 'Alto rendimiento',
  pro: 'Profesional',
};

export const ENGINE_LABEL: Record<string, string> = {
  'webcodecs-worker': 'WebCodecs + Mediabunny (Web Worker)',
  'webcodecs-main': 'WebCodecs + Mediabunny (hilo principal)',
  webcodecs: 'WebCodecs + Mediabunny',
  mediarecorder: 'MediaRecorder (tiempo real)',
  ffmpeg: 'FFmpeg WASM',
  none: 'Ninguno disponible',
};

/** Prueba de rendimiento real (solo bajo demanda): codifica un clip sintético y mide la velocidad. */
export async function runEncodeBenchmark(width: number, height: number, fps: number, seconds: number, onProgress?: (p: number) => void) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, canEncodeVideo } = await import('mediabunny');
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const codecs: VideoCodec[] = ['avc', 'vp9', 'av1', 'hevc'];
  let codec: VideoCodec | null = null;
  for (const c of codecs) if (await canEncodeVideo(c, { width, height, bitrate: 10e6, frameRate: fps }).catch(() => false)) { codec = c; break; }
  if (!codec) throw new Error(`No hay códec disponible para ${width}×${height}@${fps}`);
  const target = new BufferTarget();
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const src = new CanvasSource(canvas, { codec, bitrate: 10e6 });
  out.addVideoTrack(src, { frameRate: fps });
  await out.start();
  const total = Math.round(seconds * fps);
  const t0 = performance.now();
  for (let i = 0; i < total; i++) {
    const h = (i * 7) % 360;
    ctx.fillStyle = `hsl(${h} 80% 45%)`;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(width * 0.2)}px sans-serif`;
    ctx.fillText(String(i), width * 0.1, height * 0.5);
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = `hsl(${(h + k * 9) % 360} 90% 60%)`;
      ctx.fillRect(((i * 13 + k * 97) % width), ((k * 151 + i * 5) % height), width * 0.08, width * 0.08);
    }
    await src.add(i / fps, 1 / fps);
    onProgress?.((i + 1) / total);
  }
  await out.finalize();
  const ms = performance.now() - t0;
  return { codec, frames: total, ms, fps: total / (ms / 1000), realtimeFactor: total / fps / (ms / 1000), bytes: target.buffer?.byteLength ?? 0 };
}
