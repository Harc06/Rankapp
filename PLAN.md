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

## Fase 3 — Pendiente / siguientes pasos
1. Pruebas en dispositivos físicos (iPhone/iPad Safari, Android Chrome, Firefox, Safari macOS) y actualización de COMPATIBILITY.md con resultados reales.
2. Despliegue en Netlify (requiere autorización del propietario) y verificación de cabeceras en producción.
3. Dividir el paquete principal (~1,1 MB por Mediabunny) para acelerar la primera carga.
4. Composición acelerada con WebGPU/WebGL opcional (hoy Canvas 2D).
5. Fuente de emoji incluida opcional para un resultado idéntico entre plataformas.
6. IA local opcional (secundaria): sugerencias de títulos/nombres con un modelo en el navegador, desactivada por defecto.
7. Exportación simultánea en varias resoluciones y aspectos desde la cola.
