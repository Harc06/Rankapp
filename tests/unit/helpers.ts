import { makeClip, makeProject } from '@/core/defaults';
import { builtinTemplates } from '@/templates/builtin';
import type { MediaMeta, Project } from '@/types/project';

export function meta(duration: number): MediaMeta {
  return { duration, width: 1080, height: 1920, rotation: 0, fps: 30, videoCodec: 'avc', audioCodec: 'aac', hasVideo: true, hasAudio: true, audioChannels: 2, sampleRate: 48000, size: 1000, mimeType: 'video/mp4', hdr: false, canDecodeVideo: true, canDecodeAudio: true };
}

/** Proyecto con N clips; durations[i] es la duración del clip de la posición i+1. */
export function project(durations: number[], patch: (p: Project) => void = () => {}): Project {
  const tpl = builtinTemplates()[0];
  const clips = durations.map((d, i) => makeClip(i + 1, { name: `Nombre ${i + 1}`, mediaId: `m${i + 1}`, meta: meta(d) }));
  const p = makeProject(tpl, { title: `TOP ${durations.length}`, clips }, durations.length);
  p.timing.transition = 'cut';
  p.timing.revealDelay = { kind: 'seconds', value: 0 };
  p.intro.enabled = false;
  p.outro.enabled = false;
  patch(p);
  return p;
}
