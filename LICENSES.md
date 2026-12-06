# Licencias de terceros

Ranking Studio incluye o carga los siguientes componentes. Las versiones son las instaladas en `package-lock.json`.

| Componente | Versión | Licencia | Uso |
| --- | --- | --- | --- |
| mediabunny | 1.66.5 | MPL-2.0 | Lectura/escritura de contenedores, WebCodecs. |
| @mediabunny/aac-encoder | 1.66.5 | MPL-2.0 (incluye un build WASM del codificador AAC de FFmpeg, LGPL-2.1+; licencias en `node_modules/@mediabunny/aac-encoder/licenses/ffmpeg`) | AAC cuando el navegador no lo codifica. |
| @ffmpeg/ffmpeg, @ffmpeg/util | 0.12.15, 0.12.2 | MIT | Envoltorio de FFmpeg WASM. |
| @ffmpeg/core, @ffmpeg/core-mt | 0.12.10 | **GPL-2.0-or-later** (FFmpeg compilado con libx264) | Conversión opcional de formatos. Se sirve en `/engines/ffmpeg/` y solo se descarga bajo demanda. |
| @zip.js/zip.js | 2.25.1 | BSD-3-Clause | ZIP de importación/exportación. |
| dexie, dexie-react-hooks | 4.4.7, 4.4.0 | Apache-2.0 | IndexedDB. |
| react, react-dom | 19.3.1 | MIT | Interfaz. |
| zustand | 5.1.0 | MIT | Estado. |
| zod | 4.6.7 | MIT | Validación de esquemas. |
| @dnd-kit/* | 6.3.1 / 10.0.0 / 3.2.2 | MIT | Arrastrar y soltar. |
| lucide-react | 1.88.0 | ISC | Iconos. |
| papaparse | 5.7.1 | MIT | CSV. |
| clsx, tailwind-merge | 2.1.1, 3.7.3 | MIT | Utilidades CSS. |
| Tailwind CSS, Vite, vite-plugin-pwa (Workbox) | dev | MIT | Compilación. |

## Fuentes (SIL Open Font License 1.1)

Incluidas mediante `@fontsource/*` 5.3.0: Anton, Archivo Black, Montserrat, Poppins, Bebas Neue, Barlow Condensed, Inter. Licencias en `node_modules/@fontsource/<fuente>/LICENSE`.

Noto Color Emoji (Google) mediante `@fontsource/noto-color-emoji` 5.3.4, OFL 1.1; solo se descarga si el proyecto activa «Emojis incluidos».

## Efectos de sonido

Los efectos incluidos (pop, click, ding, whoosh, impact, reveal, drumroll) se **sintetizan en el navegador** con código propio (`src/audio/sfx.ts`); no se distribuyen grabaciones de terceros.

## Nota sobre GPL (FFmpeg core)

Los núcleos `@ffmpeg/core` y `@ffmpeg/core-mt` están bajo GPL-2.0-or-later. Al desplegar la app se distribuyen esos binarios WASM; quien despliegue debe cumplir las obligaciones de la GPL para esos archivos (por ejemplo, ofrecer el código fuente correspondiente, disponible en el repositorio público de ffmpeg.wasm). La app funciona sin ellos: si se eliminan de `public/engines/ffmpeg`, solo deja de estar disponible la conversión opcional.

## Contenido del usuario

La app no verifica derechos de autor. El usuario es responsable de usar contenido propio o con permiso; la biblioteca permite registrar autor, fuente, licencia y permisos de cada medio.
