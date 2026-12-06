# CLAUDE.md — guía para agentes que trabajen en este repositorio

## Principios no negociables
- Todo el procesamiento multimedia ocurre en el navegador. No añadir servidores de render, subidas automáticas, telemetría ni APIs de pago.
- Nada simulado: barras de progreso basadas en fotogramas reales, estadísticas solo de eventos registrados, capacidades detectadas en tiempo de ejecución. Si algo no funciona en un navegador, decirlo en la UI.
- Nunca renombrar WebM a MP4. Si el motor produce WebM, se etiqueta como WebM y se ofrece conversión explícita.
- La vista previa y la exportación deben usar `getCompositionStateAtTime` (src/timeline/timeline.ts) + `Compositor` (src/composition/compositor.ts). No duplicar lógica de composición.
- No afirmar pruebas en dispositivos que no se han usado. COMPATIBILITY.md separa lo probado de lo esperado.
- Interfaz en español.

## Comandos
- `npm run dev` / `npm run build` / `npm run preview`
- `npx tsc -p tsconfig.app.json --noEmit` (app + pruebas unitarias), `npx tsc -p tsconfig.node.json --noEmit` (configs + E2E)
- `npm test` (Vitest), `npm run fixtures` (requiere ffmpeg), `npm run test:e2e` (requiere `npm run build` antes; usa `vite preview` en :4173)

## Detalles técnicos útiles
- TypeScript 7: sin `baseUrl`; las rutas de `paths` son relativas (`./src/*`).
- `scripts/copy-engines.mjs` copia FFmpeg (st/mt) y el worker AAC a `public/engines/` (ignorado por git) en `predev`/`prebuild`.
- WebCodecs solo existe en contextos seguros (https o localhost).
- Chromium de pruebas: codifica H.264/VP9/AV1, no HEVC; no codifica AAC → se usa `@mediabunny/aac-encoder` (WASM).
- `VideoSample.toCanvasImageSource()` debe usarse inmediatamente y cerrar las muestras (`close()`).
- Las exportaciones se escriben en OPFS en streaming cuando es posible (worker con SyncAccessHandle).
- Esquema de datos versionado (`PROJECT_SCHEMA_VERSION`); al cambiarlo, añadir migración en Dexie y en `parseProject`.

## Git
- Rama de trabajo indicada por la sesión; mensajes de commit en español.
