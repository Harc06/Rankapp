# Progreso

## 2026-12-06

### Hecho y verificado
- Motor de exportación WebCodecs + Mediabunny (hilo principal y worker): MP4 H.264 + AAC 1080×1920@30 validado con `ffprobe`; orden 5→1, título, números y nombres acumulativos verificados en fotogramas; audio por segmento verificado por frecuencia.
- Interfaz completa (todas las secciones de la navegación) y diseño móvil.
- Producción masiva, cola persistente, exportaciones, copias de seguridad, proyectos portables, API pública.
- MediaRecorder ahora valida de verdad el archivo grabado (antes se marcaba como válido sin analizarlo) y prefiere H.264 en MP4.
- FFmpeg WASM: el núcleo multihilo falla al ejecutar en Chromium 158 («function signature mismatch»); se añadió reintento automático con el núcleo de un hilo (verificado: WebM → MP4 correcto).
- Corregido: resolución de rutas ambigua en manifiestos (un nombre de archivo presente en varias carpetas ya no se asigna a la primera coincidencia).
- Corregido: aviso «sin conexión» de la PWA que tapaba controles en móvil (ahora se oculta solo).
- Corregido: el panel de clips del editor de escritorio aplastaba el campo de nombre.

### Resultados de pruebas
- `npm test`: 26 pruebas unitarias superadas (línea de tiempo, texto, producción masiva).
- `npm run test:e2e`: 8 pruebas superadas en Chromium 158 (escritorio y emulación Pixel 7): exportación MP4 real desde la UI, persistencia, cancelación, manifiesto, móvil, MediaRecorder y conversión FFmpeg.
- `npm run build`: correcta; `tsc` sin errores.

### Despliegue
- Desplegada en https://rankapp.netlify.app (proyecto Netlify `rankapp`). Verificado en producción: cabeceras COOP/COEP/CORP y CSP, motores WASM servidos como `application/wasm`, y las 8 pruebas E2E superadas contra la URL pública (incluida la exportación MP4 real, MediaRecorder y la conversión FFmpeg).
- Corregido: el manifiesto PWA se servía como `application/octet-stream`.

### Fase 3 (hecho y verificado en Chromium 158 sin GPU)
- Variantes de formato desde la cola (prueba E2E: 1:1 y 16:9 validados con `ffprobe`).
- Fuente de emojis incluida opcional (prueba E2E: se cargan los subconjuntos y la exportación es válida).
- IA local: desactivada por defecto; al activarla informa del estado real (`downloadable` en este Chromium). Generación no probada.
- Bundle principal 1148 kB → 536 kB.
- Reparto de tiempos en las notas de cada exportación WebCodecs. Medición (5 clips, fundido cruzado, 14,5 s):

| Resolución | Antes | Después |
| --- | --- | --- |
| 1080×1920 | total 8,2 s (composición 6,8 s) | total 7,1 s (composición 5,8 s) |
| 2160×3840 | total 25,3 s (composición 22,6 s) | total 21,3 s (composición 19,0 s) |

- Perfilado por ablación: el vídeo (`drawImage`) suponía ~85 % del coste de composición; encabezado, números y nombres apenas cuentan.
- `npm test`: 26 superadas. E2E: 11 superadas.
- El usuario indicó que la app funcionó en su dispositivo (sin detalles de modelo/navegador).

### Fase 4
- Informe del usuario (captura de un móvil con Chrome): al subir un clip con nombre de archivo largo, el formulario se salía de la pantalla. Reproducido (1946 px de ancho en un viewport de 390 px) y corregido de forma global; verificado en todas las páginas a 320 y 390 px y con una prueba E2E.
- Prueba completa de exportación en Diagnóstico (E2E: archivo válido, no deja proyectos y el informe Markdown se copia).
- Animaciones y plantillas nuevas (pruebas unitarias: terminan en reposo, glitch determinista, las 14 plantillas validan con el esquema).
- `npm test`: 31 superadas. E2E: 14 superadas.

### Pendiente
Ejecutar la prueba completa en dispositivos físicos y pegar los informes en COMPATIBILITY.md; WebGPU según esos informes.
