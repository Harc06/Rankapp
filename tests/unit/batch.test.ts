import { describe, expect, it } from 'vitest';
import { applyPastedNames, assignPositions, csvTemplate, draftsFromChunks, draftsFromFolders, draftsFromManifest, nameFromFile, parseCsv, parseManifestJson, resolveFileKey } from '@/batch/batch';
import { safeZipPath } from '@/batch/zipImport';

const lookup = { templates: [{ id: 'viral-classic', name: 'Viral clásico' }], channels: [] };

describe('producción masiva', () => {
  it('asigna posiciones por número de archivo', () => {
    const r = assignPositions(['b/03.mp4', 'b/01.mp4', 'b/02.mp4'], 'position');
    expect(Object.fromEntries(r.map((x) => [x.file, x.position]))).toEqual({ 'b/01.mp4': 1, 'b/02.mp4': 2, 'b/03.mp4': 3 });
    const pb = assignPositions(['01.mp4', '02.mp4', '03.mp4'], 'playback');
    expect(pb.find((x) => x.file === '01.mp4')!.position).toBe(3);
  });

  it('sin numeración usa orden natural como orden de reproducción', () => {
    const r = assignPositions(['clip10.mp4', 'clip2.mp4', 'gato.mp4'], 'position');
    expect(r.map((x) => x.position)).toEqual([3, 2, 1]);
  });

  it('una carpeta = un ranking, audio como música', () => {
    const d = draftsFromFolders(['root/gatos/01.mp4', 'root/gatos/02.mp4', 'root/gatos/musica.mp3', 'root/perros/1.mp4', 'root/perros/2.mov', 'root/solo/1.mp4'], 'position');
    expect(d.map((x) => x.name)).toEqual(['gatos', 'perros']);
    expect(d[0].music).toBe('root/gatos/musica.mp3');
    expect(d[0].errors).toEqual([]);
  });

  it('agrupa archivos planos en bloques', () => {
    const files = Array.from({ length: 11 }, (_, i) => `${String(i + 1).padStart(2, '0')}.mp4`);
    const d = draftsFromChunks(files, 5, 'position');
    expect(d).toHaveLength(3);
    expect(d[2].errors.some((e) => e.includes('2 clips'))).toBe(true);
  });

  it('valida el manifiesto JSON v1', () => {
    expect(() => parseManifestJson('{')).toThrow(/JSON no válido/);
    expect(() => parseManifestJson(JSON.stringify({ version: 2, projects: [] }))).toThrow(/Manifiesto no válido/);
    const m = parseManifestJson(JSON.stringify({ version: 1, projects: [{ title: 'TOP 2', template: 'viral-classic', clips: [{ position: 1, file: 'a.mp4', name: 'A' }, { position: 2, file: 'b.mp4' }] }] }));
    const d = draftsFromManifest(m, ['x/a.mp4', 'x/b.mp4'], lookup);
    expect(d[0].clips.map((c) => c.file)).toEqual(['x/a.mp4', 'x/b.mp4']);
    expect(d[0].templateId).toBe('viral-classic');
    expect(d[0].errors).toEqual([]);
  });

  it('detecta posiciones duplicadas y archivos inexistentes', () => {
    const m = parseManifestJson(JSON.stringify({ version: 1, projects: [{ title: 'X', clips: [{ position: 1, file: 'a.mp4' }, { position: 1, file: 'zzz.mp4' }] }] }));
    const d = draftsFromManifest(m, ['a.mp4'], lookup);
    expect(d[0].errors.join(' ')).toMatch(/repetidas/);
    expect(d[0].errors.join(' ')).toMatch(/no encontrado: zzz.mp4/);
  });

  it('interpreta la plantilla CSV incluida', () => {
    const m = parseCsv(csvTemplate());
    expect(m.projects).toHaveLength(1);
    expect(m.projects[0].clips).toHaveLength(5);
    expect(m.projects[0].fps).toBe(30);
    expect(m.projects[0].resolution).toBe('1080x1920');
    expect(m.projects[0].clips.find((c) => c.position === 1)!.name).toContain('😂');
  });

  it('CSV con punto y coma y errores claros', () => {
    const m = parseCsv('title;position;file;name\nTOP 2;1;a.mp4;Uno\nTOP 2;2;b.mp4;Dos\n');
    expect(m.projects[0].clips).toHaveLength(2);
    expect(() => parseCsv('title,file\nX,a.mp4')).toThrow(/position/);
  });

  it('resuelve rutas de archivo', () => {
    const keys = ['Root/gatos/01.mp4', 'Root/perros/01.mp4', 'Root/gatos/x.mp4'];
    expect(resolveFileKey('gatos/01.mp4', keys)).toBe('Root/gatos/01.mp4');
    expect(resolveFileKey('01.mp4', keys)).toBeNull(); // ambiguo
    expect(resolveFileKey('X.MP4', keys)).toBe('Root/gatos/x.mp4');
  });

  it('pega nombres desde una hoja de cálculo', () => {
    const d = draftsFromChunks(['1.mp4', '2.mp4'], 2, 'position');
    const r = applyPastedNames(d, 'TOP 2 PEGADO\tPrimero\tSegundo');
    expect(r.drafts[0].title).toBe('TOP 2 PEGADO');
    expect(r.drafts[0].clips.find((c) => c.position === 1)!.name).toBe('Primero');
  });

  it('nombres legibles desde archivos', () => {
    expect(nameFromFile('03 - Gato saltando.mp4')).toBe('Gato saltando');
    expect(nameFromFile('01_perro_feliz.mov')).toBe('perro feliz');
  });

  it('rechaza rutas peligrosas en ZIP', () => {
    expect(safeZipPath('../etc/passwd')).toBeNull();
    expect(safeZipPath('/abs/file.mp4')).toBeNull();
    expect(safeZipPath('C:/x.mp4')).toBeNull();
    expect(safeZipPath('__MACOSX/a.mp4')).toBeNull();
    expect(safeZipPath('a/./b.mp4')).toBe('a/b.mp4');
  });
});
