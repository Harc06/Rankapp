import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// Cabeceras necesarias para crossOriginIsolated (SharedArrayBuffer / FFmpeg multihilo).
// Las mismas se configuran en netlify.toml para producción.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Ranking Studio',
        short_name: 'Ranking Studio',
        description: 'Producción de videos de rankings 100% en tu navegador',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0a0b0d',
        theme_color: '#0a0b0d',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Los motores WASM pesados (FFmpeg) NO se precachean: se guardan en caché la primera vez que se usan.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico,webmanifest}'],
        // La fuente de emoji (~3 MB en subconjuntos) solo se descarga si se usa; se cachea al usarla.
        globIgnores: ['engines/ffmpeg/**', 'assets/noto-color-emoji-*'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/engines/'),
            handler: 'CacheFirst',
            options: { cacheName: 'rs-engines', expiration: { maxEntries: 16 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/assets/noto-color-emoji-'),
            handler: 'CacheFirst',
            options: { cacheName: 'rs-emoji', expiration: { maxEntries: 16 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  worker: { format: 'es' },
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
});
