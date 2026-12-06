// Copia los motores WASM pesados al directorio public/ para servirlos desde el MISMO origen.
// Se ejecuta automáticamente antes de `dev` y `build`. No es necesario para el usuario final.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'engines');

const copies = [
  ['@ffmpeg/core/dist/esm/ffmpeg-core.js', 'ffmpeg/st/ffmpeg-core.js'],
  ['@ffmpeg/core/dist/esm/ffmpeg-core.wasm', 'ffmpeg/st/ffmpeg-core.wasm'],
  ['@ffmpeg/core-mt/dist/esm/ffmpeg-core.js', 'ffmpeg/mt/ffmpeg-core.js'],
  ['@ffmpeg/core-mt/dist/esm/ffmpeg-core.wasm', 'ffmpeg/mt/ffmpeg-core.wasm'],
  ['@ffmpeg/core-mt/dist/esm/ffmpeg-core.worker.js', 'ffmpeg/mt/ffmpeg-core.worker.js'],
  ['@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js', 'aac/mediabunny-aac-encoder.worker.js'],
];

for (const [from, to] of copies) {
  const src = join(nm, from);
  const dst = join(out, to);
  if (!existsSync(src)) {
    console.warn(`[copy-engines] No encontrado: ${from}`);
    continue;
  }
  mkdirSync(dirname(dst), { recursive: true });
  cpSync(src, dst);
}
console.log('[copy-engines] Motores copiados a public/engines');
