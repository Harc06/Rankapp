import { Card, PageHeader } from '@/components/ui';
import { csvTemplate } from '@/batch/batch';

const MANIFEST_EXAMPLE = `{
  "version": 1,
  "projects": [
    {
      "name": "Gatos 001",
      "title": "TOP 5 FUNNIEST CAT MOMENTS",
      "template": "viral-classic",
      "resolution": "1080x1920",
      "fps": 30,
      "music": "musica.mp3",
      "outputFilename": "gatos-001",
      "clips": [
        { "position": 5, "file": "gatos/05.mp4", "name": "Gato asustado" },
        { "position": 4, "file": "gatos/04.mp4", "name": "Salto fallido" },
        { "position": 3, "file": "gatos/03.mp4", "name": "El ladrón de comida" },
        { "position": 2, "file": "gatos/02.mp4", "name": "Gato vs pepino" },
        { "position": 1, "file": "gatos/01.mp4", "name": "This cat deserves an *Oscar*! 😂" }
      ]
    }
  ]
}`;

const API_EXAMPLE = `const api = window.RankingStudio;
const p = await api.createProject({ title: 'TOP 5 GATOS', count: 5 });
await api.attachFiles(p.id, [...fileInput.files]);   // 01.mp4 … 05.mp4
await api.updateProject(p.id, { clips: (await api.getProject(p.id)).clips.map((c) => ({ ...c, name: 'Gato ' + c.position })) });
const { blob, validationOk } = await api.exportProject(p.id, { onProgress: (x) => console.log(x) });
// o en cola: await api.enqueue([p.id]); api.onQueueChange(console.log);`;

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Ayuda y documentación" subtitle="Cómo funciona Ranking Studio y cómo automatizarlo." />
      <Doc title="Cómo funciona el ranking">
        <ul className="list-disc space-y-1 pl-5">
          <li>El título y la columna de números (1 arriba … N abajo) están siempre visibles.</li>
          <li>Los clips se reproducen de la posición más baja a la 1 (por ejemplo 5 → 4 → 3 → 2 → 1). Puedes invertirlo en el editor.</li>
          <li>Con la revelación acumulativa, el nombre de cada posición aparece cuando empieza su clip y permanece hasta el final.</li>
          <li>La vista previa y la exportación usan la misma función determinista: lo que ves es lo que se exporta.</li>
          <li>Escribe <code>*palabra*</code> en un título o nombre para resaltarla con el color de palabra clave.</li>
        </ul>
      </Doc>
      <Doc title="Privacidad y procesamiento">
        <p>Todos los videos se decodifican, componen y codifican en tu navegador (WebCodecs + Mediabunny; MediaRecorder como alternativa; FFmpeg WASM solo para conversiones opcionales). No hay servidor de renderizado, no se suben archivos y no hay telemetría. Los datos se guardan en IndexedDB y OPFS de este navegador.</p>
      </Doc>
      <Doc title="Nombres de archivo">
        <p>Al importar, los archivos se ordenan de forma natural (01, 02 … 10). Si todos empiezan por un número único, por defecto ese número es la posición del ranking (01.mp4 = puesto 1). Puedes cambiarlo en Configuración para que el número indique el orden de reproducción.</p>
      </Doc>
      <Doc title="Manifiesto JSON (v1) para producción masiva">
        <p className="mb-2">Carga el manifiesto junto a los archivos (o dentro de un ZIP). Las rutas se buscan por ruta completa, por final de ruta o por nombre de archivo.</p>
        <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3 text-[11px]">{MANIFEST_EXAMPLE}</pre>
        <p className="mt-2 text-xs">Campos opcionales por proyecto: subtitle, channel, language, platform, order (descending/ascending), revealMode (cumulative/individual/atEnd/all), musicVolume, publish. Por clip: trimStart, trimEnd, volume, muted.</p>
      </Doc>
      <Doc title="CSV">
        <p className="mb-2">Una fila por clip. Columnas obligatorias: title, position, file. Separador coma, punto y coma o tabulador.</p>
        <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3 text-[11px]">{csvTemplate()}</pre>
      </Doc>
      <Doc title="API JavaScript (window.RankingStudio)">
        <p className="mb-2">Disponible en la consola del navegador cuando la app está abierta. Funciones: version, capabilities(), listProjects(), getProject(id), createProject(opts), updateProject(id, patch), attachFiles(id, files), applyManifest(manifest, files, opts), listTemplates(), enqueue(ids), exportProject(id, opts), queueStatus(), listExports(), getExportBlob(id), compositionState(id, t), onQueueChange(cb).</p>
        <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3 text-[11px]">{API_EXAMPLE}</pre>
      </Doc>
      <Doc title="iPhone y iPad">
        <ul className="list-disc space-y-1 pl-5">
          <li>Usa Safari actualizado (iOS 16.4 o superior para WebCodecs).</li>
          <li>Mantén la pantalla encendida y la app en primer plano durante la exportación: iOS suspende las pestañas en segundo plano.</li>
          <li>Empieza con 1080×1920 a 30 fps; 4K puede no estar disponible o agotar la memoria.</li>
          <li>Para guardar el video en Fotos, usa «Compartir» → «Guardar video».</li>
        </ul>
      </Doc>
    </div>
  );
}

function Doc({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 text-sm leading-relaxed text-muted">
      <h2 className="mb-2 text-base font-bold text-text">{title}</h2>
      {children}
    </Card>
  );
}
