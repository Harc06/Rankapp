# Ranking Studio Web

Aplicación web (PWA) para producir **videos verticales de ranking** (YouTube Shorts, Instagram/Facebook Reels, TikTok) **íntegramente en el navegador**: los clips se decodifican, componen y codifican en el dispositivo del usuario. No hay servidor de renderizado, no se suben archivos, no hay APIs de pago, ni marcas de agua, ni telemetría.

```
┌──────────────────────────────┐
│  TOP 5 FUNNIEST CAT MOMENTS  │  ← título fijo durante todo el video
├──────────────────────────────┤
│ 1. This cat deserves an Oscar│  ← nombres que se revelan y permanecen
│ 2. Gato vs pepino            │
│ 3.                           │  ← números siempre visibles (1 arriba … N abajo)
│ 4.                           │
│ 5. Gato asustado             │     los clips se reproducen 5 → 4 → 3 → 2 → 1
└──────────────────────────────┘
```

## Inicio rápido

```bash
npm install
npm run dev          # http://localhost:5173 (copia los motores WASM a public/engines)
npm run build        # compilación de producción en dist/
npm run preview      # sirve dist/ con las cabeceras COOP/COEP
```

Requisitos: Node 22+. Para generar los clips sintéticos de prueba hace falta `ffmpeg` del sistema (solo en desarrollo).

## Funcionalidades

- **Creación rápida** (pensada para móvil): título → clips → nombres → orden → plantilla → vista previa → GENERAR VIDEO.
- **Editor avanzado** de 4 paneles en escritorio (clips, vista previa, inspector, línea de tiempo) y diseño específico para móvil.
- **Motor determinista** `getCompositionStateAtTime(project, timeline, t)`: la vista previa y la exportación usan exactamente la misma función.
- Revelación acumulativa / individual / al final / todos; retrasos en segundos, porcentaje o antes del final; por clip.
- Transiciones (corte, fundido, flash, zoom, deslizamiento, desenfoque, fundido cruzado), intro/outro, recortes, velocidad, encuadre (cover/contain/desenfocado/color), rotación.
- Texto con *resaltado*, colores por palabra, coloreado automático de «TOP N» y palabra clave, emojis (segmentación por grafemas), 7 fuentes OFL incluidas e importación de fuentes propias.
- Audio: volumen por clip, normalización, limitador, música en bucle con fundidos, *ducking*, efectos de sonido sintetizados localmente, grabación de narración.
- **Exportación**: MP4 H.264 + AAC por defecto (WebCodecs + Mediabunny, en Web Worker cuando es posible, escritura en streaming a OPFS), validación del archivo resultante, alternativa MediaRecorder (WebM honesto si el navegador no graba MP4) y conversión opcional con FFmpeg WASM.
- 14 plantillas incluidas, plantillas propias (JSON versionado), canales, generador de metadatos de publicación basado en reglas (sin IA simulada).
- **Producción masiva**: carpetas, grupos de archivos, ZIP, manifiesto JSON v1, CSV, tabla editable y pegado desde Excel/Sheets.
- **Cola persistente** (IndexedDB): pendiente → preparando → procesando → codificando → finalizando → completado / cancelado / interrumpido / error. Al reabrir, lo que estaba en curso se marca como interrumpido.
- Exportaciones guardadas localmente, descarga individual, «Guardar como», compartir, ZIP de resultados sin recomprimir.
- Proyectos portables (JSON ligero / ZIP completo con medios) y copias de seguridad.
- **Varios formatos** a la vez desde Proyectos (9:16, 1:1, 4:5, 16:9, 720p, 1440p, 4K, 60 fps).
- Fuente de emojis incluida opcional (Noto Color Emoji) e IA local opcional del navegador (desactivada por defecto).
- Prueba completa de exportación en Diagnóstico con informe copiable (para documentar dispositivos reales).
- Diagnóstico de capacidades real y prueba de rendimiento opcional.
- API JavaScript `window.RankingStudio` (ver la sección *Ayuda y API* dentro de la app).

## Arquitectura

| Carpeta | Contenido |
| --- | --- |
| `src/types` | Esquemas Zod del proyecto, plantillas y canales (versión 1). |
| `src/timeline` | Línea de tiempo y estado de composición deterministas. |
| `src/graphics`, `src/composition` | Texto, animaciones, maquetación y compositor Canvas 2D (válido en worker). |
| `src/audio` | Lectura de audio en streaming, mezclador por bloques, efectos sintetizados. |
| `src/engines` | Selección de motor; WebCodecs + Mediabunny, MediaRecorder, FFmpeg WASM. |
| `src/workers` | Worker de exportación y worker OPFS. |
| `src/storage` | Dexie (IndexedDB) y OPFS. |
| `src/services`, `src/queue`, `src/batch` | Lógica de aplicación, cola y producción masiva. |
| `src/editor`, `src/pages`, `src/app` | Interfaz React. |
| `src/api` | API pública. |
| `harness/` | Arnés de desarrollo del motor (solo `npm run dev`). |

## Pruebas

```bash
npm run fixtures     # genera 5 clips sintéticos + música en tests/fixtures/media (requiere ffmpeg)
npm test             # Vitest: línea de tiempo, texto, producción masiva
npm run build && npm run test:e2e   # Playwright con Chromium: exportación MP4 real desde la interfaz
```

La prueba E2E principal importa 5 clips (MP4, MOV, WebM VP9/Opus, uno rotado y otro sin audio), escribe los nombres, pulsa *GENERAR VIDEO*, descarga el archivo y lo analiza con `ffprobe` (H.264, AAC, 1080×1920, 30 fps, duración) y comprueba el orden 5 → 1 midiendo el color de cada segmento.

## Despliegue

Publicada en **https://rankapp.netlify.app** (Netlify, compilación en Netlify desde el código fuente). La suite E2E puede ejecutarse contra el despliegue con `PW_BASE_URL=https://rankapp.netlify.app npm run test:e2e`.

Sitio estático. `netlify.toml` incluye el comando de compilación, la redirección SPA y las cabeceras `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`, `Cross-Origin-Resource-Policy` y una CSP (con `wasm-unsafe-eval` para los módulos WebAssembly). Cualquier hosting estático sirve si aplica cabeceras equivalentes. Sin `crossOriginIsolated`, FFmpeg funciona en modo de un hilo y el resto de la app sigue funcionando.

Nota de tamaño: `dist/` ocupa ~69 MB porque incluye los núcleos de FFmpeg WASM (un hilo y multihilo, ~31 MB cada uno). Se descargan solo cuando el usuario pide una conversión y no forman parte de la precarga del Service Worker.

Ver también: [PLAN.md](PLAN.md), [PROGRESS.md](PROGRESS.md), [COMPATIBILITY.md](COMPATIBILITY.md), [LICENSES.md](LICENSES.md), [CLAUDE.md](CLAUDE.md).
