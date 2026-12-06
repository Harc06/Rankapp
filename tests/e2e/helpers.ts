import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MEDIA = path.resolve('tests/fixtures/media');
export const OUT = path.resolve('tests/output');
export const CLIPS = ['01.mp4', '02.mp4', '03.mov', '04.mp4', '05.webm'].map((f) => path.join(MEDIA, f));

export function ensureFixtures() {
  if (!CLIPS.every((f) => fs.existsSync(f))) throw new Error('Faltan los clips sintéticos: ejecuta `npm run fixtures` (requiere ffmpeg del sistema).');
  fs.mkdirSync(OUT, { recursive: true });
}

export interface Probe {
  streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; profile?: string; sample_rate?: string; channels?: number; nb_frames?: string }[];
  format: { format_name: string; duration: string; size: string };
}

export function ffprobe(file: string): Probe {
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
}

/** Color medio (RGB) de una región del fotograma en el instante t. */
export function regionColor(file: string, t: number, x: number, y: number, w: number, h: number): [number, number, number] {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [buf[0], buf[1], buf[2]];
}

export function saveFrame(file: string, t: number, out: string) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', out]);
}
