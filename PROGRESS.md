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

### Pendiente
Ver PLAN.md, fase 3. No se ha probado en dispositivos físicos.
