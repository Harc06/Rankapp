import Dexie, { type Table } from 'dexie';
import type { Channel, MediaMeta, Project, Template } from '@/types/project';

export type MediaKind = 'video' | 'audio' | 'image' | 'font';
export type BlobStorage = 'opfs' | 'idb' | 'session';

export interface MediaAsset {
  id: string;
  kind: MediaKind;
  name: string;
  /** Ruta relativa original (selección de carpetas / ZIP), si existe. */
  relativePath: string;
  size: number;
  mimeType: string;
  lastModified: number;
  createdAt: number;
  storage: BlobStorage;
  meta: MediaMeta | null;
  /** Miniatura JPEG pequeña como data URL. */
  thumbnail: string | null;
  favorite: boolean;
  tags: string[];
  category: string;
  /** Huella para detectar duplicados (tamaño + muestras de bytes). */
  fingerprint: string;
  author: string;
  sourceUrl: string;
  origin: string;
  license: string;
  permissions: string;
  notes: string;
  usedIn: string[];
  /** Para fuentes personalizadas. */
  fontFamily?: string;
  fontWeight?: number;
}

export interface MediaBlobRow {
  id: string;
  blob: Blob;
}

export interface ExportRecord {
  id: string;
  projectId: string;
  projectName: string;
  channelId: string | null;
  templateId: string;
  filename: string;
  createdAt: number;
  size: number;
  width: number;
  height: number;
  fps: number;
  duration: number;
  videoCodec: string;
  audioCodec: string | null;
  mimeType: string;
  engine: string;
  elapsedMs: number;
  storage: 'opfs' | 'idb' | 'none';
  opfsName: string | null;
  thumbnail: string | null;
  notes: string[];
  validationOk: boolean;
  downloaded: boolean;
}

export type JobStatus = 'pending' | 'preparing' | 'processing' | 'encoding' | 'finalizing' | 'completed' | 'cancelled' | 'interrupted' | 'error';

export interface QueueJob {
  id: string;
  projectId: string;
  projectName: string;
  order: number;
  status: JobStatus;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  progress: number;
  stage: string;
  error: string | null;
  exportId: string | null;
  engine: string | null;
  /** Formato alternativo para este trabajo (no modifica el proyecto). */
  variant?: { label: string; width: number; height: number; fps: number } | null;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export interface StatEvent {
  id?: number;
  type: 'export-success' | 'export-failed' | 'export-cancelled' | 'project-created';
  at: number;
  projectId: string;
  channelId: string | null;
  templateId: string | null;
  engine: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  duration: number | null;
  size: number | null;
  elapsedMs: number | null;
}

export interface TextSnippet {
  id: string;
  name: string;
  kind: 'title' | 'description' | 'hashtags' | 'social';
  text: string;
  createdAt: number;
}

class RankingDB extends Dexie {
  projects!: Table<Project, string>;
  templates!: Table<Template, string>;
  channels!: Table<Channel, string>;
  media!: Table<MediaAsset, string>;
  mediaBlobs!: Table<MediaBlobRow, string>;
  exports!: Table<ExportRecord, string>;
  exportBlobs!: Table<MediaBlobRow, string>;
  queue!: Table<QueueJob, string>;
  settings!: Table<SettingRow, string>;
  stats!: Table<StatEvent, number>;
  snippets!: Table<TextSnippet, string>;

  constructor() {
    super('ranking-studio');
    this.version(1).stores({
      projects: 'id, updatedAt, status, channelId, templateId, createdAt',
      templates: 'id, name, builtin, favorite',
      channels: 'id, name',
      media: 'id, kind, name, createdAt, favorite, category, fingerprint, *tags',
      mediaBlobs: 'id',
      exports: 'id, projectId, createdAt, channelId',
      exportBlobs: 'id',
      queue: 'id, order, status, projectId',
      settings: 'key',
      stats: '++id, type, at, channelId, templateId',
      snippets: 'id, kind',
    });
  }
}

export const db = new RankingDB();
