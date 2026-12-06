import type { ExportStage } from '@/engines/webcodecs/exportCore';
import type { JobStatus } from '@/storage/db';

export const STAGE_LABEL: Record<ExportStage, string> = {
  preparing: 'Preparando',
  analyzing: 'Analizando',
  decoding: 'Decodificando',
  composing: 'Decodificando · Componiendo · Codificando',
  encoding: 'Codificando',
  audio: 'Procesando audio',
  muxing: 'Multiplexando',
  validating: 'Validando',
  done: 'Finalizado',
};

export const STATUS_LABEL: Record<JobStatus, string> = {
  pending: 'Pendiente',
  preparing: 'Preparando',
  processing: 'Procesando',
  encoding: 'Codificando',
  finalizing: 'Finalizando',
  completed: 'Completado',
  cancelled: 'Cancelado',
  interrupted: 'Interrumpido',
  error: 'Error',
};

export const STATUS_TONE: Record<JobStatus, 'default' | 'accent' | 'warn' | 'danger' | 'info'> = {
  pending: 'default',
  preparing: 'info',
  processing: 'info',
  encoding: 'info',
  finalizing: 'info',
  completed: 'accent',
  cancelled: 'default',
  interrupted: 'warn',
  error: 'danger',
};
