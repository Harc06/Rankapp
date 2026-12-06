# Plan de implementación

## Fase 1 — Motor multimedia en el navegador ✅
- Esquemas Zod del proyecto (v1), valores por defecto, 10 plantillas.
- Línea de tiempo determinista y `getCompositionStateAtTime`.
- Texto (grafemas, emojis, resaltado, ajuste), animaciones, maquetación, compositor Canvas 2D.
- Audio: lectura en streaming, mezclador por bloques (normalización, ducking, música, efectos, limitador).
- Motor WebCodecs + Mediabunny (hilo principal y Web Worker), salida en streaming a OPFS, validación.
- Detección de capacidades, perfiles y selección de motor; MediaRecorder; FFmpeg WASM bajo demanda.
- Arnés de pruebas del motor y clips sintéticos.

## Fase 2 — Aplicación completa ✅
- Shell con navegación de escritorio y móvil, PWA (Service Worker, manifiesto, iconos).
- Creación rápida, crear ranking, editor de 4 paneles + móvil, vista previa con el mismo compositor.
- Inspector (título, números, nombres, video, audio, exportación, publicación).
- Proyectos, plantillas, biblioteca (metadatos/licencias, conversión FFmpeg), canales.
- Cola persistente, exportaciones (descarga/compartir/ZIP), estadísticas reales, configuración, copias de seguridad, diagnóstico.
- Producción masiva (carpetas, grupos, ZIP, manifiesto JSON v1, CSV, tabla editable, pegado TSV).
- Proyectos portables y API `window.RankingStudio`.
- Pruebas Vitest y Playwright E2E con exportaciones reales.

## Fase 3
1. Pruebas en dispositivos físicos: el usuario confirmó que la app funciona en su dispositivo (modelo y navegador no especificados). Falta una matriz por plataforma con resultados.
2. ✅ Despliegue en Netlify: https://rankapp.netlify.app
3. ✅ Paquete principal dividido: Mediabunny se carga bajo demanda (1148 kB → 536 kB; gzip 330 → 169 kB).
4. ✅ (parcial) Composición más rápida: se midió el reparto de tiempo y el coste estaba en `drawImage` del vídeo con `clip()` y suavizado bicúbico. Camino rápido con rectángulo de origen y calidad adaptativa: composición 6,8 → 5,8 s (1080p) y 22,6 → 19,0 s (4K) en el entorno de pruebas sin GPU. **No** se implementó un compositor WebGPU: en este entorno no hay adaptador WebGPU y no se puede verificar; queda pendiente para cuando se pueda probar en hardware real.
5. ✅ Fuente de emoji incluida opcional (Noto Color Emoji, subconjuntos bajo demanda).
6. ✅ IA local opcional (Prompt API del navegador), desactivada por defecto. Solo se verificó la detección de estado; la generación no se ha probado (el modelo no se descarga en el entorno de pruebas).
7. ✅ Exportación en varios formatos (9:16, 1:1, 4:5, 16:9, 720p, 1440p, 4K, 60 fps) desde Proyectos y la API.

## Fase 4
1. Pruebas en dispositivos físicos: ✅ herramienta lista — *Diagnóstico → Prueba completa de exportación* exporta un ranking temporal con el motor real, valida el archivo, limpia lo que crea y copia un informe Markdown. ⏳ Falta que se ejecute en cada dispositivo y se pegue el resultado en COMPATIBILITY.md.
2. Compositor WebGPU/WebGL: ⏳ sin cambios (no verificable sin GPU). Se usarán los informes de dispositivos (incluyen el adaptador WebGPU) para decidir.
3. ✅ 4 animaciones de nombres nuevas (caída con rebote, barrido, balanceo, glitch determinista) y 4 plantillas (Cine, Kawaii, Noticias, Glitch tecnológico): 14 en total.
4. ✅ Móvil: ningún componente se sale de la pantalla (nombres de archivo largos, pestañas del editor, selector de plantillas, controles de reproducción). Prueba E2E a 412 px y comprobación manual a 320 y 390 px.
5. ✅ Corregido: las imágenes usadas como clip tenían duración 0 y el proyecto no se podía exportar; ahora duran 3 s (recortables).
