import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { CLIPS, MEDIA, OUT, ensureFixtures, ffprobe, regionColor, saveFrame } from './helpers';

test.beforeAll(ensureFixtures);

const NAMES: Record<number, string> = {
  1: 'This cat deserves an *Oscar*! 😂',
  2: 'Gato vs pepino',
  3: 'El ladrón de comida',
  4: 'Salto fallido',
  5: 'Gato asustado',
};

async function quickCreate(page: Page, title: string) {
  await page.goto('/#/quick');
  await page.getByTestId('quick-title').fill(title);
  await page.getByTestId('file-input').setInputFiles(CLIPS);
  for (let p = 1; p <= 5; p++) await expect(page.getByTestId(`clip-name-${p}`)).toBeVisible({ timeout: 30_000 });
  for (let p = 1; p <= 5; p++) await page.getByTestId(`clip-name-${p}`).fill(NAMES[p]);
  await expect(page.getByTestId('preview-canvas')).toBeVisible();
}

/** Color dominante aproximado → nombre del clip sintético. */
function classify([r, g, b]: [number, number, number]): string {
  const max = Math.max(r, g, b);
  if (max < 60) return 'dark';
  if (r > 180 && g > 90 && g < 200 && b < 90) return 'orange';
  if (r > 150 && b > 150 && g < 100) return 'magenta';
  if (g > 150 && b > 150 && r < 100) return 'cyan';
  if (g > 100 && r < 100 && b < 100) return 'green';
  if (b > 120 && r < 100 && g < 100) return 'blue';
  return `rgb(${r},${g},${b})`;
}

test('creación rápida → exportación MP4 real con orden 5→1', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await quickCreate(page, 'TOP 5 FUNNIEST *CAT* MOMENTS');
  await page.getByTestId('quick-generate').click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
  const download = page.waitForEvent('download', { timeout: 200_000 });
  await expect(page.getByTestId('export-download')).toBeVisible({ timeout: 200_000 });
  await page.getByTestId('export-download').click();
  const d = await download;
  const file = path.join(OUT, 'e2e-quick.mp4');
  await d.saveAs(file);
  expect(d.suggestedFilename()).toMatch(/\.mp4$/);

  const info = ffprobe(file);
  const v = info.streams.find((s) => s.codec_type === 'video')!;
  const a = info.streams.find((s) => s.codec_type === 'audio')!;
  expect(info.format.format_name).toContain('mp4');
  expect(v.codec_name).toBe('h264');
  expect(v.width).toBe(1080);
  expect(v.height).toBe(1920);
  expect(v.r_frame_rate).toBe('30/1');
  expect(a.codec_name).toBe('aac');
  const dur = Number(info.format.duration);
  // 05.webm 3.008 + 04 3 + 03 2.5 + 02 3 + 01 3 = 14.508 s (corte directo por defecto).
  expect(dur).toBeGreaterThan(14.2);
  expect(dur).toBeLessThan(14.9);

  // Orden de reproducción: posición 5 primero, 1 al final. Se mide el color del área de video.
  const mids = [1.5, 4.5, 7.25, 10, 13];
  const seen = mids.map((t, i) => {
    saveFrame(file, t, path.join(OUT, `e2e-frame-${i + 1}.png`));
    return classify(regionColor(file, t, 900, 1780, 120, 100));
  });
  expect(seen).toEqual(['orange', 'cyan', 'magenta', 'green', 'blue']);
  expect(errors).toEqual([]);
});

test('el proyecto persiste tras recargar y aparece en Mis proyectos', async ({ page }) => {
  await quickCreate(page, 'TOP 5 PERSISTENCIA');
  await page.waitForTimeout(1500); // autoguardado (debounce 700 ms)
  await page.goto('/#/projects');
  await page.reload();
  await expect(page.getByText('TOP 5 PERSISTENCIA').first()).toBeVisible();
});

test('cancelar una exportación la marca como cancelada', async ({ page }) => {
  await quickCreate(page, 'TOP 5 CANCELAR');
  await page.getByTestId('quick-generate').click();
  await expect(page.getByTestId('export-cancel')).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByTestId('export-cancel').click();
  await page.goto('/#/queue');
  await expect(page.getByTestId('queue-row').filter({ hasText: 'TOP 5 CANCELAR' }).getByText('Cancelado')).toBeVisible({ timeout: 30_000 });
});

test('producción masiva desde manifiesto JSON', async ({ page }) => {
  const manifest = {
    version: 1,
    projects: [
      { name: 'Lote A', title: 'TOP 3 LOTE A', clips: [{ position: 1, file: '01.mp4', name: 'Uno' }, { position: 2, file: '02.mp4', name: 'Dos' }, { position: 3, file: '03.mov', name: 'Tres' }] },
      { name: 'Lote B', title: 'TOP 2 LOTE B', clips: [{ position: 1, file: '04.mp4', name: 'Cuatro' }, { position: 2, file: '05.webm', name: 'Cinco' }] },
      { name: 'Lote roto', title: 'TOP 2 ROTO', clips: [{ position: 1, file: 'no-existe.mp4', name: 'X' }, { position: 2, file: '01.mp4', name: 'Y' }] },
    ],
  };
  const mf = path.join(OUT, 'manifest.json');
  fs.writeFileSync(mf, JSON.stringify(manifest));
  await page.goto('/#/batch');
  await page.getByTestId('batch-files').setInputFiles([...CLIPS, mf]);
  const table = page.getByTestId('batch-table');
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByText('Archivo no encontrado: no-existe.mp4')).toBeVisible();
  await page.getByRole('button', { name: /^Crear 2 proyectos$/ }).click();
  await page.waitForURL(/#\/projects/);
  await expect(page.getByText('TOP 3 LOTE A')).toBeVisible();
  await expect(page.getByText('TOP 2 LOTE B')).toBeVisible();
});

test('flujo móvil: creación rápida visible y usable @mobile', async ({ page }) => {
  await quickCreate(page, 'TOP 5 MÓVIL');
  await expect(page.getByTestId('quick-generate')).toBeEnabled();
  const box = await page.getByTestId('quick-generate').boundingBox();
  expect(box!.width).toBeGreaterThan(200);
});

test('motor MediaRecorder vía API pública produce un archivo validado', async ({ page }) => {
  await page.goto('/#/home');
  await page.waitForFunction(() => !!(window as unknown as { RankingStudio?: unknown }).RankingStudio);
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'apifiles'; document.body.appendChild(i); });
  await page.setInputFiles('#apifiles', CLIPS);
  const r = await page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = (window as any).RankingStudio;
    const pr = await api.createProject({ title: 'TOP 5 MR', count: 5 });
    await api.attachFiles(pr.id, [...(document.getElementById('apifiles') as HTMLInputElement).files!]);
    const cur = (await api.getProject(pr.id))!;
    await api.updateProject(pr.id, { export: { ...cur.export, engine: 'mediarecorder' } });
    const res = await api.exportProject(pr.id);
    return { mime: res.mimeType, size: res.blob?.size ?? 0, valid: res.validationOk, duration: res.duration };
  });
  expect(r.size).toBeGreaterThan(10_000);
  expect(r.valid).toBe(true);
  expect(r.mime).toMatch(/^video\/(mp4|webm)/);
  expect(r.duration).toBeGreaterThan(13.5);
});

test('conversión WebM → MP4 con FFmpeg WASM desde la biblioteca', async ({ page }) => {
  await page.goto('/#/library');
  await page.locator('input[type=file]').first().setInputFiles(path.join(MEDIA, '05.webm'));
  await expect(page.locator('button', { hasText: '05.webm' }).first()).toBeVisible();
  await page.waitForTimeout(800);
  await page.locator('button', { hasText: '05.webm' }).first().click();
  await page.getByRole('button', { name: /Convertir a MP4/ }).click();
  await expect(page.getByText('Conversión completada')).toBeVisible({ timeout: 180_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('button', { hasText: '05 (convertido).mp4' }).first()).toBeVisible();
});

test('variantes: un proyecto en 1:1 y 16:9 desde la cola', async ({ page }) => {
  await page.goto('/#/home');
  await page.waitForFunction(() => !!(window as unknown as { RankingStudio?: unknown }).RankingStudio);
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'apifiles'; document.body.appendChild(i); });
  await page.setInputFiles('#apifiles', CLIPS);
  type Rec = { id: string; filename: string; width: number; height: number; ok: boolean };
  const recs: Rec[] = await page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = (window as any).RankingStudio;
    const pr = await api.createProject({ name: 'Variantes', title: 'TOP 5 *VARIANTES*', count: 5 });
    await api.attachFiles(pr.id, [...(document.getElementById('apifiles') as HTMLInputElement).files!]);
    const cur = await api.getProject(pr.id);
    await api.updateProject(pr.id, { clips: cur.clips.map((c: { position: number }) => ({ ...c, name: `Puesto ${c.position} 🔥` })) });
    const ids: string[] = await api.enqueue([pr.id], { variants: [{ label: '1x1', width: 1080, height: 1080, fps: 30 }, { label: '16x9', width: 1920, height: 1080, fps: 30 }] });
    for (;;) {
      const st = (await api.queueStatus()).filter((j: { id: string }) => ids.includes(j.id));
      if (st.every((j: { status: string }) => ['completed', 'error', 'cancelled'].includes(j.status))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const all = await api.listExports();
    return all.filter((r: { projectId: string }) => r.projectId === pr.id).map((r: { id: string; filename: string; width: number; height: number; validationOk: boolean }) => ({ id: r.id, filename: r.filename, width: r.width, height: r.height, ok: r.validationOk }));
  });
  expect(recs).toHaveLength(2);
  const sq = recs.find((r) => r.filename.includes('-1x1'))!;
  const wide = recs.find((r) => r.filename.includes('-16x9'))!;
  expect([sq.width, sq.height, sq.ok]).toEqual([1080, 1080, true]);
  expect([wide.width, wide.height, wide.ok]).toEqual([1920, 1080, true]);
  for (const r of [sq, wide]) {
    const b64: string = await page.evaluate(async (id) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const blob: Blob = await (window as any).RankingStudio.getExportBlob(id);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    }, r.id);
    const file = path.join(OUT, r.filename);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const v = ffprobe(file).streams.find((s) => s.codec_type === 'video')!;
    expect([v.width, v.height]).toEqual([r.width, r.height]);
    saveFrame(file, 13, path.join(OUT, `variant-${r.width}x${r.height}.png`));
  }
});

test('emojis incluidos: se cargan los subconjuntos de Noto Color Emoji y la exportación es válida', async ({ page, context }) => {
  const fontReqs: string[] = [];
  context.on('request', (r) => { if (r.url().includes('noto-color-emoji')) fontReqs.push(r.url()); });
  await page.goto('/#/home');
  await page.waitForFunction(() => !!(window as unknown as { RankingStudio?: unknown }).RankingStudio);
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'apifiles'; document.body.appendChild(i); });
  await page.setInputFiles('#apifiles', CLIPS.slice(0, 2));
  const r = await page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = (window as any).RankingStudio;
    const pr = await api.createProject({ title: 'TOP 2 EMOJI 🐱', count: 2 });
    await api.attachFiles(pr.id, [...(document.getElementById('apifiles') as HTMLInputElement).files!]);
    const cur = await api.getProject(pr.id);
    await api.updateProject(pr.id, { style: { ...cur.style, emojiFont: 'bundled' }, clips: cur.clips.map((c: { position: number }) => ({ ...c, name: c.position === 1 ? 'Ganador 🏆🔥' : 'Segundo 😂' })) });
    const res = await api.exportProject(pr.id);
    return { valid: res.validationOk, size: res.blob?.size ?? 0 };
  });
  expect(r.valid).toBe(true);
  expect(r.size).toBeGreaterThan(10_000);
  expect(fontReqs.length).toBeGreaterThan(0);
  expect(fontReqs.length).toBeLessThan(11); // solo los subconjuntos necesarios
});

test('IA local: desactivada por defecto y, al activarla, informa del estado real del navegador', async ({ page }) => {
  await page.goto('/#/home');
  await page.waitForFunction(() => !!(window as unknown as { RankingStudio?: unknown }).RankingStudio);
  const id: string = await page.evaluate(async () => (await (window as unknown as { RankingStudio: { createProject(o: unknown): Promise<{ id: string }> } }).RankingStudio.createProject({ title: 'TOP 5 IA' })).id);
  await page.goto(`/#/editor/${id}`);
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByTestId('local-ai')).toHaveCount(0);
  await page.goto('/#/settings');
  await page.getByRole('switch', { name: /IA local del navegador/ }).click();
  await page.goto(`/#/editor/${id}`);
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  const status = page.getByTestId('local-ai-status');
  await expect(status).toBeVisible();
  const hasApi = await page.evaluate(() => typeof (globalThis as { LanguageModel?: unknown }).LanguageModel !== 'undefined');
  if (!hasApi) await expect(status).toContainText('no ofrece IA integrada');
  else await expect(status).not.toContainText('no ofrece IA integrada');
});

test('móvil: un nombre de archivo largo no desborda la pantalla @mobile', async ({ page }, info) => {
  const long = path.join(OUT, 'v14044g50000dc30hgfog65uoh6e6g2g-nombre-muy-largo-sin-espacios.mov');
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(path.join(MEDIA, '03.mov'), long);
  await page.goto('/#/quick');
  await page.getByTestId('file-input').setInputFiles([long]);
  await expect(page.getByTestId('clip-name-1')).toBeVisible({ timeout: 30_000 });
  const overflow = async () =>
    page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      return [...document.querySelectorAll('body *')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          if (!(r.width > 0 && r.right > W + 1)) return false;
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            const ox = getComputedStyle(a).overflowX;
            if ((ox === 'auto' || ox === 'scroll') && a.clientWidth <= W) return false;
          }
          return true;
        })
        .map((e) => `${e.tagName}.${String(e.className).slice(0, 50)}`)
        .slice(0, 5);
    });
  expect(await overflow(), `ancho ${info.project.name}`).toEqual([]);
  const id = await page.evaluate(async () => (await (window as any).RankingStudio.listProjects())[0].id);
  await page.goto(`/#/editor/${id}`);
  await expect(page.getByTestId('play-toggle')).toBeVisible();
  expect(await overflow()).toEqual([]);
});

test('diagnóstico: la prueba completa exporta, valida y limpia lo que crea', async ({ page }) => {
  await page.goto('/#/diagnostics');
  await page.getByTestId('selftest-res').selectOption('720x1280x30');
  await page.getByTestId('selftest-device').fill('Chromium de pruebas');
  const before = await page.evaluate(async () => ({ p: (await (window as any).RankingStudio.listProjects()).length }));
  await page.getByTestId('selftest-run').click();
  const res = page.getByTestId('selftest-result');
  await expect(res).toBeVisible({ timeout: 120_000 });
  await expect(res).toContainText('Archivo válido');
  await expect(res).toContainText('720×1280');
  const after = await page.evaluate(async () => ({ p: (await (window as any).RankingStudio.listProjects()).length }));
  expect(after.p).toBe(before.p);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByTestId('selftest-copy').click();
  const md: string = await page.evaluate(() => navigator.clipboard.readText());
  expect(md).toContain('### Chromium de pruebas');
  expect(md).toContain('Prueba completa: VÁLIDA');
});
