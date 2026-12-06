/**
 * Prueba de compatibilidad completa: crea un proyecto temporal con 3 imágenes generadas en este
 * navegador, lo exporta con el motor real (el mismo que usa la cola), valida el archivo y borra
 * después solo lo que ha creado la propia prueba. Nada sale del dispositivo.
 */
import { db } from '@/storage/db';
import { createProject, deleteProject } from '@/services/projects';
import { deleteMedia, importFiles } from '@/services/media';
import { assignMediaToProject } from '@/editor/clipAssign';
import { runExport, type EngineOutcome } from '@/engines';
import { removeOpfs } from '@/storage/files';
import { ENGINE_LABEL, PROFILE_LABEL, type Capabilities } from './capabilities';

export interface SelfTestResult {
  ok: boolean;
  engine: string | null;
  mimeType: string | null;
  width: number;
  height: number;
  fps: number;
  duration: number;
  expectedDuration: number;
  sizeBytes: number;
  elapsedMs: number;
  videoCodec: string | null;
  audioCodec: string | null;
  issues: string[];
  notes: string[];
  error: string | null;
}

const COLORS = ['#ff3b30', '#34c759', '#0a84ff'];

async function makeImage(i: number): Promise<File> {
  const w = 720;
  const h = 1280;
  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.fillStyle = COLORS[i];
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.font = '900 360px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(i + 1), w / 2, h / 2);
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob>((res, rej) => (canvas as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('toBlob falló'))), 'image/png'));
  return new File([blob], `rs-prueba-${i + 1}.png`, { type: 'image/png' });
}

export async function runFullSelfTest(
  opts: { width: number; height: number; fps: number; onProgress?: (step: string, p: number) => void; signal?: AbortSignal },
): Promise<SelfTestResult> {
  const step = opts.onProgress ?? (() => {});
  const created = { projectId: null as string | null, mediaIds: [] as string[], opfsName: null as string | null };
  const base: SelfTestResult = {
    ok: false, engine: null, mimeType: null, width: opts.width, height: opts.height, fps: opts.fps, duration: 0, expectedDuration: 0,
    sizeBytes: 0, elapsedMs: 0, videoCodec: null, audioCodec: null, issues: [], notes: [], error: null,
  };
  try {
    step('Generando imágenes de prueba', 0);
    const files = await Promise.all([0, 1, 2].map(makeImage));
    const imp = await importFiles(files, { dedupe: false });
    created.mediaIds = imp.imported.map((m) => m.asset.id);
    if (imp.imported.length !== 3) throw new Error(`No se pudieron importar las imágenes de prueba: ${imp.errors.join('; ')}`);

    const p0 = await createProject({ name: 'Prueba de compatibilidad (temporal)', title: 'PRUEBA TOP 3', count: 3, width: opts.width, height: opts.height, fps: opts.fps });
    created.projectId = p0.id;
    const assigned = assignMediaToProject(p0, imp.imported.map((m) => m.asset), 'position').project;
    const project = { ...assigned, clips: assigned.clips.map((c, i) => ({ ...c, name: `Elemento ${c.position} ${i === 0 ? '🔥' : ''}`.trim() })) };
    await db.projects.put(project);

    step('Exportando con el motor real', 0.05);
    const t0 = performance.now();
    const out: EngineOutcome = await runExport(project, {
      signal: opts.signal,
      outputName: `selftest-${p0.id}.tmp`,
      onProgress: (x) => step(`Exportando (${ENGINE_LABEL[x.engine as keyof typeof ENGINE_LABEL] ?? x.engine})`, 0.05 + 0.9 * x.progress),
    });
    created.opfsName = out.opfsName;
    const { buildTimeline } = await import('@/timeline/timeline');
    return {
      ...base,
      ok: out.validationOk,
      engine: out.engine,
      mimeType: out.mimeType,
      width: out.width,
      height: out.height,
      fps: out.fps,
      duration: out.duration,
      expectedDuration: buildTimeline(project).duration,
      sizeBytes: out.size,
      elapsedMs: performance.now() - t0,
      videoCodec: out.videoCodec,
      audioCodec: out.audioCodec,
      issues: out.validationIssues,
      notes: out.notes,
    };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  } finally {
    step('Limpiando datos de la prueba', 1);
    // Solo se borra lo que creó esta prueba (proyecto temporal, sus imágenes y el archivo de salida).
    if (created.projectId) await deleteProject(created.projectId).catch(() => {});
    for (const id of created.mediaIds) await deleteMedia(id).catch(() => {});
    if (created.opfsName) await removeOpfs('exports', created.opfsName).catch(() => {});
  }
}

const yes = (b: boolean) => (b ? 'sí' : 'no');

/** Informe en Markdown listo para pegar en COMPATIBILITY.md o en una incidencia. */
export function markdownReport(caps: Capabilities, test: SelfTestResult | null, bench: { label: string; codec: string; fps: number; realtimeFactor: number } | null, deviceNote: string): string {
  const codecs = (r: Record<string, boolean>) => Object.entries(r).filter(([, v]) => v).map(([k]) => k).join(', ') || 'ninguno';
  const lines = [
    `### ${deviceNote.trim() || 'Dispositivo sin especificar'} — ${caps.browser} (${caps.platform})`,
    '',
    `- Fecha: ${new Date().toISOString().slice(0, 10)}`,
    `- User agent: \`${caps.userAgent}\``,
    `- Perfil detectado: ${PROFILE_LABEL[caps.profile]} · motor recomendado: ${ENGINE_LABEL[caps.recommended]}`,
    `- WebCodecs: codificador de vídeo ${yes(caps.webcodecs.videoEncoder)}, de audio ${yes(caps.webcodecs.audioEncoder)} · aislamiento COOP/COEP ${yes(caps.crossOriginIsolated)} · OPFS ${yes(caps.opfs)}`,
    `- Codifica vídeo: ${codecs(caps.videoEncode)} · audio: ${codecs(caps.audioEncode)}`,
    `- WebGPU: ${caps.webgpuAdapter ?? (caps.webgpu ? 'API presente, sin adaptador' : 'no')} · núcleos: ${caps.cores ?? '?'} · memoria: ${caps.memoryGB ?? '?'} GB`,
  ];
  if (test) {
    lines.push(
      test.error
        ? `- **Prueba completa: ERROR** — ${test.error}`
        : `- **Prueba completa: ${test.ok ? 'VÁLIDA' : 'NO VÁLIDA'}** — ${test.engine} → ${test.mimeType}, ${test.width}×${test.height}@${test.fps}, ${test.duration.toFixed(2)} s (esperado ${test.expectedDuration.toFixed(2)} s), vídeo ${test.videoCodec}, audio ${test.audioCodec ?? 'ninguno'}, ${(test.sizeBytes / 1e6).toFixed(2)} MB en ${(test.elapsedMs / 1000).toFixed(1)} s`,
    );
    if (test.issues.length) lines.push(`- Incidencias: ${test.issues.join('; ')}`);
  } else lines.push('- Prueba completa: no ejecutada');
  if (bench) lines.push(`- Prueba de codificación ${bench.label}: ${bench.codec}, ${bench.fps.toFixed(1)} fps (${bench.realtimeFactor.toFixed(2)}× tiempo real)`);
  return lines.join('\n');
}
