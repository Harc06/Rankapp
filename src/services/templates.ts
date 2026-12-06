import { z } from 'zod';
import { db } from '@/storage/db';
import { PROJECT_SCHEMA_VERSION, TemplateSchema, type Project, type Template } from '@/types/project';
import { builtinTemplates, DEFAULT_TEMPLATE_ID } from '@/templates/builtin';
import { uid } from '@/utils/id';

/** Inserta/actualiza las plantillas integradas (sin tocar las del usuario ni los favoritos). */
export async function seedTemplates() {
  const existing = new Map((await db.templates.toArray()).map((t) => [t.id, t]));
  const rows = builtinTemplates().map((t) => ({ ...t, favorite: existing.get(t.id)?.favorite ?? t.favorite }));
  await db.templates.bulkPut(rows);
}

export async function getTemplate(id: string): Promise<Template> {
  return (await db.templates.get(id)) ?? (await db.templates.get(DEFAULT_TEMPLATE_ID)) ?? builtinTemplates()[0];
}

export async function saveTemplateFromProject(project: Project, name: string): Promise<Template> {
  const now = Date.now();
  const t: Template = {
    version: PROJECT_SCHEMA_VERSION,
    id: uid('tpl'),
    name,
    description: `Creada desde «${project.name}»`,
    builtin: false,
    favorite: false,
    style: structuredClone(project.style),
    timing: structuredClone(project.timing),
    audio: structuredClone(project.audio),
    export: structuredClone(project.export),
    createdAt: now,
    updatedAt: now,
  };
  await db.templates.put(t);
  return t;
}

export async function duplicateTemplate(t: Template): Promise<Template> {
  const now = Date.now();
  const copy: Template = { ...structuredClone(t), id: uid('tpl'), name: `${t.name} (copia)`, builtin: false, favorite: false, createdAt: now, updatedAt: now };
  await db.templates.put(copy);
  return copy;
}

export function applyTemplate(project: Project, t: Template): Project {
  return {
    ...project,
    templateId: t.id,
    style: structuredClone(t.style),
    timing: structuredClone(t.timing),
    audio: { ...structuredClone(t.audio), musicId: project.audio.musicId ?? t.audio.musicId },
    export: structuredClone(t.export),
    updatedAt: Date.now(),
  };
}

const TemplateFileSchema = z.object({ kind: z.literal('ranking-studio-template'), version: z.number(), templates: z.array(TemplateSchema) });

export function exportTemplatesJson(templates: Template[]): string {
  return JSON.stringify({ kind: 'ranking-studio-template', version: PROJECT_SCHEMA_VERSION, templates }, null, 2);
}

export async function importTemplatesJson(text: string): Promise<number> {
  const parsed = TemplateFileSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error('El archivo no es una plantilla válida de Ranking Studio.');
  const now = Date.now();
  const rows = parsed.data.templates.map((t) => ({ ...t, id: uid('tpl'), builtin: false, createdAt: now, updatedAt: now }));
  await db.templates.bulkPut(rows);
  return rows.length;
}
