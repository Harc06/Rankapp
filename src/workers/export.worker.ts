/// <reference lib="webworker" />
/**
 * Worker de exportación: ejecuta decodificación, composición (OffscreenCanvas), codificación y
 * multiplexado fuera del hilo principal para mantener la interfaz fluida.
 */
import { runWebCodecsExport, serializeError, type ExportRequest } from '@/engines/webcodecs/exportCore';
import { fontsSupportedInContext } from '@/core/fonts';

type InMsg = { type: 'probe' } | { type: 'start'; req: ExportRequest } | { type: 'cancel' };

let controller: AbortController | null = null;
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  if (msg.type === 'probe') {
    let offscreen2d = false;
    try {
      offscreen2d = typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(8, 8).getContext('2d');
    } catch {
      offscreen2d = false;
    }
    scope.postMessage({
      type: 'probe',
      offscreen2d,
      fonts: fontsSupportedInContext(),
      videoEncoder: typeof VideoEncoder !== 'undefined',
      videoDecoder: typeof VideoDecoder !== 'undefined',
      audioEncoder: typeof AudioEncoder !== 'undefined',
    });
    return;
  }
  if (msg.type === 'cancel') {
    controller?.abort();
    return;
  }
  if (msg.type === 'start') {
    controller = new AbortController();
    try {
      const result = await runWebCodecsExport(msg.req, (p) => scope.postMessage({ type: 'progress', progress: p }), controller.signal);
      scope.postMessage({ type: 'result', result });
    } catch (e) {
      scope.postMessage({ type: 'error', error: serializeError(e) });
    } finally {
      controller = null;
    }
  }
};
