/**
 * IA local OPCIONAL con la API integrada del navegador (Prompt API / `LanguageModel`, p. ej. Gemini Nano
 * en Chrome). El modelo se ejecuta en el dispositivo: no se envía texto a ningún servidor de la app ni
 * a APIs de pago. Si el navegador no ofrece la API, la función simplemente no está disponible.
 * Desactivada por defecto (Configuración). La descarga del modelo la gestiona el propio navegador y solo
 * empieza tras una acción explícita del usuario.
 */
import { plainText } from '@/graphics/text';
import type { Project } from '@/types/project';

export type LocalAiStatus = 'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LMSession {
  prompt(input: string, opts?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}
interface LMStatic {
  availability(opts?: unknown): Promise<string>;
  create(opts?: unknown): Promise<LMSession>;
}

function api(): LMStatic | null {
  const g = globalThis as unknown as { LanguageModel?: LMStatic };
  return g.LanguageModel ?? null;
}

const SUPPORTED_OUT = ['en', 'es', 'ja'];
function outLang(lang: string) {
  const l = lang.slice(0, 2);
  return SUPPORTED_OUT.includes(l) ? l : 'en';
}
function modelOptions(lang: string) {
  return { expectedInputs: [{ type: 'text', languages: ['en', 'es'] }], expectedOutputs: [{ type: 'text', languages: [outLang(lang)] }] };
}

export async function localAiStatus(lang = 'es'): Promise<LocalAiStatus> {
  const a = api();
  if (!a) return 'unsupported';
  try {
    const s = await a.availability(modelOptions(lang));
    return (['unavailable', 'downloadable', 'downloading', 'available'].includes(s) ? s : 'unavailable') as LocalAiStatus;
  } catch {
    return 'unavailable';
  }
}

export type SuggestionKind = 'titles' | 'description';

/** Pide sugerencias al modelo local. Devuelve líneas de texto (sin numeración). */
export async function suggestWithLocalAi(project: Project, kind: SuggestionKind, onDownload?: (fraction: number) => void, signal?: AbortSignal): Promise<string[]> {
  const a = api();
  if (!a) throw new Error('Este navegador no ofrece IA integrada.');
  const lang = project.language || 'es';
  const session = await a.create({
    ...modelOptions(lang),
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onDownload?.((e as unknown as { loaded: number }).loaded));
    },
    signal,
  });
  try {
    const names = [...project.clips].sort((x, y) => x.position - y.position).map((c) => `${c.position}. ${plainText(c.name) || '(sin nombre)'}`).join('\n');
    const language = lang.startsWith('es') ? 'español' : lang.startsWith('pt') ? 'portugués' : lang.startsWith('fr') ? 'francés' : lang.startsWith('de') ? 'alemán' : lang.startsWith('it') ? 'italiano' : 'inglés';
    const task =
      kind === 'titles'
        ? `Propón 5 títulos cortos (máximo 60 caracteres) y llamativos para un video vertical de ranking. Escríbelos en ${language}. Devuelve solo los títulos, uno por línea, sin numerar ni comillas.`
        : `Escribe una descripción breve (máximo 400 caracteres) en ${language} para publicar este video de ranking en redes sociales, con una pregunta final para animar a comentar. Devuelve solo la descripción.`;
    const out = await session.prompt(`${task}\n\nTítulo actual: ${plainText(project.title)}\nPosiciones:\n${names}`, { signal });
    const lines = out
      .split('\n')
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["«“]|["»”]$/g, '').trim())
      .filter(Boolean);
    return kind === 'titles' ? lines.slice(0, 8) : [lines.join('\n')];
  } finally {
    session.destroy();
  }
}
