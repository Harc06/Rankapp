/**
 * Generador de metadatos de publicación basado en REGLAS (plantillas de texto). No es IA:
 * combina el título, los nombres, el canal y los créditos de la biblioteca.
 */
import type { Project } from '@/types/project';
import { db } from '@/storage/db';
import { plainText } from '@/graphics/text';

export async function generatePublishMeta(p: Project): Promise<Project['publish']> {
  const channel = p.channelId ? await db.channels.get(p.channelId) : undefined;
  const title = plainText(p.title).trim();
  const ordered = [...p.clips].sort((a, b) => a.position - b.position);
  const list = ordered.map((c) => `${c.position}. ${plainText(c.name) || '—'}`).join('\n');
  const es = p.language.startsWith('es');
  const words = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !['funniest', 'mejores', 'moments', 'momentos', 'para', 'with', 'that', 'this'].includes(w));
  const tags = [...new Set(['shorts', 'ranking', 'top' + ordered.length, ...words.slice(0, 5)])].map((t) => `#${t}`).join(' ');
  const hashtags = [tags, channel?.hashtags ?? ''].filter(Boolean).join(' ').trim();
  const credits: string[] = [];
  for (const c of ordered) {
    if (!c.mediaId) continue;
    const m = await db.media.get(c.mediaId);
    if (m && (m.author || m.sourceUrl || m.license)) credits.push(`${c.position}. ${[m.author, m.sourceUrl, m.license].filter(Boolean).join(' · ')}`);
  }
  const cta = es ? '¿Cuál es tu favorito? Déjalo en los comentarios 👇' : 'Which one is your favorite? Tell me in the comments 👇';
  const youtubeTitle = `${title} ${ordered.length > 0 ? '🔥' : ''} #shorts`.slice(0, 100);
  const description = [title, '', list, '', cta, (channel?.descriptionTemplate ?? '').replaceAll('{title}', title).replaceAll('{names}', list)].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n').trim();
  return {
    youtubeTitle,
    description,
    hashtags,
    facebookText: `${title}\n\n${cta}\n\n${hashtags}`,
    instagramText: `${title} 🔥\n\n${list}\n\n${cta}\n.\n${hashtags}`,
    category: p.publish.category || (es ? 'Entretenimiento' : 'Entertainment'),
    credits: credits.join('\n') || p.publish.credits,
  };
}
