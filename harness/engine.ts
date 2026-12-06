// Arnés de desarrollo: ejecuta el motor WebCodecs real con los clips sintéticos (no forma parte del build).
import { builtinTemplates } from '@/templates/builtin';
import { makeClip, makeProject } from '@/core/defaults';
import { probeMedia } from '@/media/probe';
import { runWebCodecsExport, type ExportRequest } from '@/engines/webcodecs/exportCore';
import { BUILTIN_FONT_FILES } from '@/core/fonts';
import type { Project } from '@/types/project';

const log = (m: string) => {
  document.getElementById('log')!.textContent += m + '\n';
};

const NAMES = ['The ultimate cat fail', 'The angry cat', 'Unexpected reaction', 'This cat deserves an *Oscar*! 😂', 'The funniest jump'];
const FILES = ['01.mp4', '02.mp4', '03.mov', '04.mp4', '05.webm'];

async function build(params: URLSearchParams): Promise<{ project: Project; files: Record<string, Blob> }> {
  const tpl = builtinTemplates()[0];
  const files: Record<string, Blob> = {};
  const clips = [];
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`/tests/fixtures/media/${FILES[i]}`);
    const blob = await res.blob();
    const id = `m${i + 1}`;
    files[id] = blob;
    const pr = await probeMedia(blob, 'video');
    log(`${FILES[i]}: ${JSON.stringify({ d: pr.meta.duration, w: pr.meta.width, h: pr.meta.height, rot: pr.meta.rotation, fps: pr.meta.fps, v: pr.meta.videoCodec, a: pr.meta.audioCodec, usable: pr.usable, thumb: !!pr.thumbnail })}`);
    clips.push(makeClip(i + 1, { name: NAMES[i], mediaId: id, originalName: FILES[i], meta: pr.meta }));
  }
  const project = makeProject(tpl, { title: 'TOP 5 FUNNIEST CAT MOMENTS', clips });
  project.export.width = Number(params.get('w') ?? 1080);
  project.export.height = Number(params.get('h') ?? 1920);
  project.export.fps = Number(params.get('fps') ?? 30);
  project.timing.revealDelay = { kind: 'seconds', value: Number(params.get('reveal') ?? 1) };
  if (params.get('transition')) project.timing.transition = params.get('transition') as Project['timing']['transition'];
  if (params.get('music')) {
    files['music'] = await (await fetch('/tests/fixtures/media/music.mp3')).blob();
    project.audio.musicId = 'music';
  }
  if (params.get('sfx')) project.audio.sfx.nameReveal.sound = 'builtin:pop';
  return { project, files };
}

async function main() {
  const params = new URLSearchParams(location.search);
  const { project, files } = await build(params);
  const req: ExportRequest = { project, files, fontFiles: BUILTIN_FONT_FILES, customFonts: [], baseUrl: location.href, output: { kind: 'buffer' } };
  const useWorker = params.get('worker') === '1';
  let result;
  const t0 = performance.now();
  if (useWorker) {
    result = await new Promise<any>((resolve, reject) => {
      const w = new Worker(new URL('../src/workers/export.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev) => {
        if (ev.data.type === 'progress') return;
        if (ev.data.type === 'result') resolve(ev.data.result);
        else reject(new Error(JSON.stringify(ev.data.error)));
      };
      w.postMessage({ type: 'start', req });
    });
  } else {
    result = await runWebCodecsExport(req, () => {}, new AbortController().signal);
  }
  log(`OK en ${(performance.now() - t0).toFixed(0)} ms: ${JSON.stringify({ ...result, blob: undefined })}`);
  (window as any).__done = { meta: { ...result, blob: undefined } };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(result.blob as Blob);
  a.download = 'harness.mp4';
  a.id = 'dl';
  a.textContent = 'descargar';
  document.body.append(a);
}

main().catch((e) => {
  log('ERROR: ' + (e?.stack ?? e));
  (window as any).__done = { error: String(e?.message ?? e), code: e?.code };
});
