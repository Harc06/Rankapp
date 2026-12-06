export function formatBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}

export function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return '—';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m ? `${m}:${r.toFixed(0).padStart(2, '0')}` : `${r.toFixed(1)} s`;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  const f = Math.floor((s % 1) * 10);
  return `${m}:${String(r).padStart(2, '0')}.${f}`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function slugify(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 80) || 'ranking'
  );
}

/** Nombre de archivo seguro (sin rutas ni caracteres reservados). */
export function sanitizeFilename(name: string, ext: string): string {
  const base = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const clean = base.replace(new RegExp(`\\.${ext}$`, 'i'), '') || 'ranking';
  return `${clean}.${ext}`;
}

/** Orden natural (01.mp4, 2.mp4, 10.mp4). */
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Extrae el primer número de un nombre de archivo (01.mp4 → 1). */
export function leadingNumber(name: string): number | null {
  const m = /(\d+)/.exec(name.replace(/\.[^.]+$/, ''));
  return m ? parseInt(m[1], 10) : null;
}
