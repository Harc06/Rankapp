import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './app/App';
import { seedTemplates } from './services/templates';
import { useSettings } from './services/settings';
import { recoverQueue } from './queue/queue';
import { loadStoredFonts } from './services/media';
import { loadFontFiles, BUILTIN_FONT_FILES } from './core/fonts';
import { installPublicApi } from './api/publicApi';

async function boot() {
  try {
    await useSettings.getState().load();
    await seedTemplates();
    await recoverQueue();
  } catch (e) {
    console.error('[boot] No se pudo abrir la base de datos local', e);
  }
  // Las fuentes del lienzo se cargan en segundo plano; la exportación espera a que estén listas.
  void loadFontFiles(BUILTIN_FONT_FILES).catch((e) => console.warn('[fonts]', e));
  void loadStoredFonts().catch(() => {});
  installPublicApi();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
