import { useEffect, useState } from 'react';
import { Check, Copy, Gauge, RefreshCw, X } from 'lucide-react';
import { Badge, Button, Card, PageHeader, Progress, SectionTitle, Select } from '@/components/ui';
import { ENGINE_LABEL, PROFILE_LABEL, getCapabilities, runEncodeBenchmark, type Capabilities } from '@/compatibility/capabilities';
import { CODEC_LABEL } from '@/engines/codecMeta';
import { formatBytes } from '@/utils/format';
import { toast } from '@/state/toast';

type Bench = Awaited<ReturnType<typeof runEncodeBenchmark>>;

export default function DiagnosticsPage() {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [bench, setBench] = useState<{ running: boolean; p: number; result: (Bench & { label: string }) | null; error: string | null }>({ running: false, p: 0, result: null, error: null });
  const [benchRes, setBenchRes] = useState('1080x1920x30');
  const [ff, setFf] = useState<{ state: 'idle' | 'loading' | 'ok' | 'error'; msg: string }>({ state: 'idle', msg: '' });
  useEffect(() => void getCapabilities().then(setCaps), []);

  if (!caps) return <p className="p-6 text-sm text-muted">Analizando las capacidades reales del navegador…</p>;

  const yes = (v: boolean) => (v ? <Check size={14} className="text-accent" /> : <X size={14} className="text-danger" />);
  const rows: [string, boolean, string?][] = [
    ['Contexto seguro (HTTPS)', caps.secureContext],
    ['WebCodecs VideoEncoder', caps.webcodecs.videoEncoder],
    ['WebCodecs VideoDecoder', caps.webcodecs.videoDecoder],
    ['WebCodecs AudioEncoder', caps.webcodecs.audioEncoder],
    ['WebCodecs AudioDecoder', caps.webcodecs.audioDecoder],
    ['OffscreenCanvas', caps.offscreenCanvas],
    ['Web Workers', caps.workers],
    ['Worker: Canvas 2D + fuentes + encoder', !!caps.worker && caps.worker.offscreen2d && caps.worker.fonts && caps.worker.videoEncoder],
    ['SharedArrayBuffer', caps.sharedArrayBuffer],
    ['crossOriginIsolated', caps.crossOriginIsolated],
    ['WebAssembly', caps.wasm],
    ['WASM SIMD', caps.wasmSimd],
    ['WASM hilos (memoria compartida)', caps.wasmThreads],
    ['WebGPU', caps.webgpu, caps.webgpuAdapter ?? undefined],
    ['WebGL', !!caps.webgl, caps.webgl ?? undefined],
    ['OPFS', caps.opfs],
    ['OPFS acceso síncrono (worker)', caps.opfsSyncHandle],
    ['IndexedDB', caps.indexedDB],
    ['File System Access: abrir', caps.fileSystemAccess.open],
    ['File System Access: guardar', caps.fileSystemAccess.save],
    ['Selección de carpetas', caps.directoryInput],
    ['MediaRecorder', caps.mediaRecorder.available, [caps.mediaRecorder.mp4, caps.mediaRecorder.webm].filter(Boolean).join(' · ') || undefined],
    ['canvas.captureStream', caps.canvasCaptureStream],
    ['Compartir archivos (Web Share)', caps.webShareFiles],
    ['Wake Lock', caps.wakeLock],
    ['Emojis a color en Canvas', caps.emojiInCanvas],
  ];

  const matrix = (title: string, m: Record<string, boolean>) => (
    <div>
      <p className="mb-1 text-xs font-semibold text-muted">{title}</p>
      <div className="flex flex-wrap gap-1">
        {Object.entries(m).map(([k, v]) => <Badge key={k} tone={v ? 'accent' : 'default'}>{v ? '✓' : '✕'} {CODEC_LABEL[k as keyof typeof CODEC_LABEL] ?? k}</Badge>)}
      </div>
    </div>
  );

  const runBench = async () => {
    const [w, h, fps] = benchRes.split('x').map(Number);
    setBench({ running: true, p: 0, result: null, error: null });
    try {
      const r = await runEncodeBenchmark(w, h, fps, 3, (p) => setBench((b) => ({ ...b, p })));
      setBench({ running: false, p: 1, result: { ...r, label: `${w}×${h}@${fps}` }, error: null });
    } catch (e) {
      setBench({ running: false, p: 0, result: null, error: (e as Error).message });
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="Diagnóstico"
        subtitle="Capacidades detectadas en tiempo real en este navegador. Ninguna prueba pesada se ejecuta sin tu permiso."
        actions={
          <>
            <Button onClick={() => void getCapabilities(true).then(setCaps)}><RefreshCw size={15} /> Volver a detectar</Button>
            <Button onClick={() => { void navigator.clipboard.writeText(JSON.stringify({ ...caps, benchmark: bench.result }, null, 2)).then(() => toast.success('Informe copiado')); }}><Copy size={15} /> Copiar informe</Button>
          </>
        }
      />
      <Card className="grid gap-4 p-5 sm:grid-cols-3">
        <div><p className="text-xs text-muted">Perfil</p><p className="text-lg font-bold text-accent">{PROFILE_LABEL[caps.profile]}</p></div>
        <div><p className="text-xs text-muted">Motor recomendado</p><p className="font-semibold">{ENGINE_LABEL[caps.recommended]}</p></div>
        <div><p className="text-xs text-muted">Navegador / sistema</p><p className="font-semibold">{caps.browser} · {caps.platform}</p></div>
        <div><p className="text-xs text-muted">Núcleos lógicos</p><p className="font-semibold">{caps.cores ?? 'no informado'}</p></div>
        <div><p className="text-xs text-muted">Memoria (aprox.)</p><p className="font-semibold">{caps.memoryGB ? `${caps.memoryGB} GB` : 'no informado'}</p></div>
        <div><p className="text-xs text-muted">Almacenamiento</p><p className="font-semibold">{formatBytes(caps.storage.usage)} / {formatBytes(caps.storage.quota)}</p></div>
        {caps.notes.length > 0 && <div className="space-y-1 sm:col-span-3">{caps.notes.map((n, i) => <p key={i} className="rounded-lg bg-panel-2 p-2 text-xs text-muted">{n}</p>)}</div>}
      </Card>

      <Card className="p-5">
        <SectionTitle>APIs del navegador</SectionTitle>
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {rows.map(([k, v, extra]) => (
            <div key={k} className="flex items-center justify-between gap-2 border-b border-line/60 py-1 text-sm">
              <span>{k}{extra && <span className="ml-1 text-[11px] text-faint">({extra})</span>}</span>
              {yes(v)}
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Códecs (consultados al navegador, 1080×1920)</SectionTitle>
        {matrix('Codificar video', caps.videoEncode)}
        {matrix('Decodificar video', caps.videoDecode)}
        {matrix('Codificar audio', caps.audioEncode)}
        {matrix('Decodificar audio', caps.audioDecode)}
        <p className="text-xs text-muted">Si AAC no se puede codificar de forma nativa, Ranking Studio usa un codificador AAC en WebAssembly incluido en la app.</p>
      </Card>

      <Card className="p-5">
        <SectionTitle>Resoluciones de exportación</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-3">
          {caps.resolutions.map((r) => (
            <div key={r.label} className="flex items-center justify-between rounded-lg bg-panel-2 px-3 py-2 text-sm">
              <span>{r.label}</span>
              {r.codecs.length ? <span className="text-xs text-accent">{r.codecs.map((c) => CODEC_LABEL[c] ?? c).join(', ')}</span> : <span className="text-xs text-danger">no soportada</span>}
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Prueba de rendimiento (opcional)</SectionTitle>
        <p className="text-sm text-muted">Codifica 3 segundos de video sintético para medir la velocidad real de este dispositivo. Usa CPU/GPU de forma intensiva durante unos segundos.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={benchRes} onChange={(e) => setBenchRes(e.target.value)} className="w-48">
            <option value="720x1280x30">720×1280 @ 30</option>
            <option value="1080x1920x30">1080×1920 @ 30</option>
            <option value="1080x1920x60">1080×1920 @ 60</option>
            <option value="2160x3840x30">2160×3840 @ 30</option>
          </Select>
          <Button variant="primary" onClick={() => void runBench()} disabled={bench.running}><Gauge size={15} /> Ejecutar prueba</Button>
        </div>
        {bench.running && <Progress value={bench.p} />}
        {bench.error && <p className="text-sm text-danger">{bench.error}</p>}
        {bench.result && (
          <p className="text-sm">
            {bench.result.label} con {CODEC_LABEL[bench.result.codec as keyof typeof CODEC_LABEL] ?? bench.result.codec}: <b>{bench.result.fps.toFixed(1)} fps</b> de codificación ({bench.result.realtimeFactor.toFixed(2)}× tiempo real). Solo mide la codificación; la exportación real también decodifica y compone.
          </p>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>FFmpeg WASM (opcional)</SectionTitle>
        <p className="text-sm text-muted">Se usa solo para convertir formatos que el navegador no decodifica y WebM → MP4. Descarga ~31 MB la primera vez. Modo {caps.crossOriginIsolated ? 'multihilo disponible' : 'un solo hilo (sin aislamiento de origen cruzado)'}.</p>
        <Button onClick={async () => {
          setFf({ state: 'loading', msg: '' });
          try {
            const { loadFFmpeg } = await import('@/engines/ffmpeg/ffmpegEngine');
            const r = await loadFFmpeg();
            setFf({ state: 'ok', msg: `Cargado correctamente (${r.multithread ? 'multihilo' : 'un hilo'}).` });
          } catch (e) {
            setFf({ state: 'error', msg: (e as Error).message });
          }
        }} disabled={ff.state === 'loading'}>Probar carga de FFmpeg</Button>
        {ff.state === 'loading' && <p className="text-sm text-muted">Cargando…</p>}
        {ff.msg && <p className={`text-sm ${ff.state === 'ok' ? 'text-accent' : 'text-danger'}`}>{ff.msg}</p>}
      </Card>
      <p className="text-center text-[11px] text-faint">{caps.userAgent}</p>
    </div>
  );
}
