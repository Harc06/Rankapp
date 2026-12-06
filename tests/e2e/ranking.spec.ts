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
