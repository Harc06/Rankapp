# Compatibilidad

Este documento separa **lo que se ha probado de verdad** de **lo que se espera** según las APIs que usa la app. La app detecta capacidades en tiempo de ejecución (página *Diagnóstico*) y elige el motor en consecuencia, así que el comportamiento real de cada dispositivo se ve ahí.

## Probado (diciembre 2026)

Entorno: contenedor Linux, Chromium 158.0.8127.88 (el que trae Playwright 1.63.0), sin GPU, servido con `vite preview` y cabeceras COOP/COEP (`crossOriginIsolated = true`). También se emuló un Pixel 7 (viewport y táctil, mismo Chromium). La suite E2E completa se ejecutó además contra el despliegue público https://rankapp.netlify.app con el mismo navegador.

| Prueba | Resultado |
| --- | --- |
| Exportación WebCodecs + Mediabunny desde la interfaz (5 clips: MP4 H.264/AAC, MP4 apaisado mono, MOV cuadrado, MP4 rotado 90° sin audio, WebM VP9/Opus) | MP4 H.264 High + AAC-LC 48 kHz estéreo, 1080×1920, 30 fps, 14,5 s; ~8–12 s de proceso. Validado con `ffprobe`. |
| Orden de reproducción 5 → 1, título persistente, números fijos, revelación acumulativa, emojis, *resaltado* | Comprobado midiendo píxeles y revisando fotogramas. |
| Audio por segmento (análisis de frecuencia) | Cada segmento contiene el tono de su clip; el clip sin audio queda en silencio. |
| Exportación en Web Worker con fundido cruzado, música y efectos | MP4 válido. |
| AAC | Chromium de pruebas **no** codifica AAC con WebCodecs → se usa el codificador AAC WASM incluido. |
| MediaRecorder (motor de compatibilidad) | Graba en tiempo real (~14,7 s para 14,5 s). En este Chromium solo hay MP4 con H.264 + **Opus** (no AAC); se informa al usuario. |
| FFmpeg WASM | Carga correcta en modo multihilo, pero la **ejecución multihilo falló** («function signature mismatch»). La app reintenta automáticamente con el núcleo de un hilo, que convirtió WebM → MP4 correctamente. |
| Cancelar exportación, persistencia tras recargar, producción masiva por manifiesto | Correcto (pruebas E2E). |
| Diseño móvil (emulación Pixel 7) | Navegación inferior, creación rápida y botón GENERAR fijo verificados con capturas. |

Códecs detectados en ese Chromium: codifica H.264, VP9 y AV1; **no** HEVC. Decodifica H.264, VP9, AV1, AAC y Opus.

| Variantes 1:1 y 16:9 desde la cola | MP4 válidos con las dimensiones pedidas. |
| Fuente de emojis incluida | Subconjuntos de Noto Color Emoji cargados; exportación válida. |
| IA local (Prompt API) | La API existe; estado `downloadable`. **No** se probó la generación. |

Informe del usuario: la app funcionó en su dispositivo (modelo y navegador no especificados), por lo que no se añade a la tabla.

## Cómo añadir un dispositivo

En el dispositivo: *Más → Diagnóstico → Prueba completa de exportación*, escribir el modelo, ejecutar y pulsar «Copiar informe (Markdown)». Pegar el resultado en una sección «Informes de dispositivos» de este archivo. Solo se añaden informes generados así.

## No probado (esperado según las APIs)

No se ha probado en dispositivos físicos. Lo siguiente es lo esperado, no un resultado:

| Plataforma | Esperado |
| --- | --- |
| Chrome / Edge de escritorio recientes | Perfil alto o profesional; WebCodecs con aceleración por hardware cuando exista; AAC nativo en builds con códecs propietarios. |
| Chrome Android | WebCodecs disponible; rendimiento dependiente del dispositivo. |
| Safari macOS 16.4+ / iOS 16.4+ | WebCodecs de video disponible; la codificación de audio puede no estar disponible (se usa AAC WASM). La pestaña debe permanecer en primer plano. 4K puede fallar por memoria. |
| Firefox 130+ | WebCodecs disponible en escritorio; algunas funciones (OPFS síncrono en worker, selección de carpetas) pueden variar. |
| Navegadores sin WebCodecs | Se usa MediaRecorder (tiempo real). Si graba WebM, se etiqueta como WebM y se ofrece la conversión con FFmpeg. |

## Limitaciones conocidas

- Composición en Canvas 2D (no WebGPU/WebGL); la app detecta WebGPU pero no lo usa para renderizar.
- Por defecto los emojis usan la fuente del sistema; para un resultado idéntico entre dispositivos, activar «Emojis: Incluidos (Noto)» (descarga adicional).
- IA local: solo en navegadores con la Prompt API (Chrome reciente); requiere descargar el modelo del navegador.
- FFmpeg WASM: límite práctico de 2 GB por archivo; lento en móviles; ~31 MB de descarga la primera vez.
- Las zonas seguras de cada plataforma son aproximaciones editables.
- El trabajo de la cola solo avanza con la pestaña abierta; al cerrarla, el trabajo en curso queda «Interrumpido».
- IA local opcional: no implementada (los metadatos de publicación se generan con reglas, sin simular IA).
