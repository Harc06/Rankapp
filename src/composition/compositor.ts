/**
 * Motor de composición (Motor D). Dibuja UN fotograma completo a partir del estado determinista.
 * Se usa idéntico en la vista previa (HTMLCanvas + <video>) y en la exportación
 * (OffscreenCanvas + VideoFrame decodificados por WebCodecs), garantizando fidelidad.
 */
import { setBundledEmoji } from '@/core/fonts';
import type { ClipTransform, FitMode, Project } from '@/types/project';
import type { CompositionState, LayerRef } from '@/timeline/timeline';
import { canvasFont } from '@/core/fonts';
import { animationFrame, clamp01, mixColor } from '@/graphics/animation';
import { computeLayout, layoutKey, type RankingLayout } from '@/graphics/layout';
import { countGraphemes, drawRichLine, fitText, splitWords, type Ctx2D, type TextBlockLayout } from '@/graphics/text';

export interface FrameImage {
  source: CanvasImageSource;
  /** Dimensiones del bitmap tal como se entrega (antes de aplicar `rotation`). */
  width: number;
  height: number;
  /** Rotación de metadatos a aplicar (0/90/180/270). */
  rotation: number;
}

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type CanvasFactory = (w: number, h: number) => AnyCanvas;

export function defaultCanvasFactory(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export interface Frames {
  primary: FrameImage | null;
  secondary: FrameImage | null;
}

export interface CompositorOptions {
  createCanvas?: CanvasFactory;
  /** Dibujar guías (solo vista previa; nunca en exportación). */
  guides?: null | { safe: { top: number; bottom: number; left: number; right: number }; showGrid: boolean };
}

interface Cache {
  key: string;
  header: AnyCanvas | null;
  blur: AnyCanvas | null;
}

/** Compositor con cachés reutilizables (capa estática del encabezado, lienzo de desenfoque). */
export class Compositor {
  private cache: Cache = { key: '', header: null, blur: null };
  private createCanvas: CanvasFactory;

  constructor(opts: { createCanvas?: CanvasFactory } = {}) {
    this.createCanvas = opts.createCanvas ?? defaultCanvasFactory;
  }

  layout(ctx: Ctx2D, project: Project, W: number, H: number): RankingLayout {
    setBundledEmoji(project.style.emojiFont === 'bundled');
    return computeLayout(ctx, project, W, H);
  }

  draw(ctx: Ctx2D, project: Project, state: CompositionState, frames: Frames, W: number, H: number, opts: CompositorOptions = {}) {
    const s = project.style;
    setBundledEmoji(s.emojiFont === 'bundled');
    const L = computeLayout(ctx, project, W, H);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = s.canvasBg;
    ctx.fillRect(0, 0, W, H);

    if (state.phase === 'intro' || state.phase === 'outro') {
      const io = state.phase === 'intro' ? project.intro : project.outro;
      this.drawStatic(ctx, project, io.text, io.background, io.textColor, state.staticProgress, frames.primary, W, H);
      ctx.restore();
      return;
    }

    // --- Video ---
    this.drawVideoArea(ctx, project, state, frames, L);

    // --- Encabezado + título (capa estática cacheada) ---
    this.drawHeader(ctx, project, L, W, H);

    // --- Números y nombres ---
    if (state.showRanking) this.drawRanking(ctx, project, state, L);

    if (opts.guides) drawGuides(ctx, W, H, opts.guides, L);
    ctx.restore();
  }

  // ------------------------------------------------------------------ video

  private drawVideoArea(ctx: Ctx2D, project: Project, state: CompositionState, frames: Frames, L: RankingLayout) {
    const area = L.videoArea;
    const va = project.style.videoArea;
    // Sin recorte global: drawFrame recorta por rectángulo de origen (rápido) y solo usa clip()
    // en los casos que lo necesitan (rotaciones, desenfoque de transición).
    ctx.save();
    fillBackground(ctx, area, va.background, va.gradient);

    const clipFor = (ref: LayerRef | null) => (ref?.segment.clipId ? project.clips.find((c) => c.id === ref.segment.clipId) : undefined);
    const drawLayer = (frame: FrameImage | null, ref: LayerRef | null, alpha: number, extra: { scale?: number; dx?: number; blur?: number } = {}) => {
      if (!frame || !ref || alpha <= 0) return;
      const clip = clipFor(ref);
      ctx.save();
      ctx.globalAlpha = alpha;
      this.drawFrame(ctx, frame, area, clip?.fit ?? va.fit, clip?.transform, clip?.rotate ?? 0, va.background, extra);
      ctx.restore();
    };

    const tr = state.transition;
    if (!tr || !state.secondary) {
      drawLayer(frames.primary, state.primary, 1);
    } else {
      const p = tr.progress;
      switch (tr.type) {
        case 'fade': // fundido a negro
          if (p < 0.5) drawLayer(frames.secondary, state.secondary, 1 - p * 2);
          else drawLayer(frames.primary, state.primary, p * 2 - 1);
          break;
        case 'crossfade':
          drawLayer(frames.secondary, state.secondary, 1);
          drawLayer(frames.primary, state.primary, p);
          break;
        case 'flash': {
          if (p < 0.5) drawLayer(frames.secondary, state.secondary, 1);
          else drawLayer(frames.primary, state.primary, 1);
          ctx.save();
          ctx.globalAlpha = 1 - Math.abs(2 * p - 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(area.x, area.y, area.w, area.h);
          ctx.restore();
          break;
        }
        case 'zoom':
          drawLayer(frames.secondary, state.secondary, 1, { scale: 1 + 0.5 * p });
          drawLayer(frames.primary, state.primary, p, { scale: 1.3 - 0.3 * p });
          break;
        case 'slide':
          drawLayer(frames.secondary, state.secondary, 1, { dx: -p * area.w });
          drawLayer(frames.primary, state.primary, 1, { dx: (1 - p) * area.w });
          break;
        case 'blur':
          if (p < 0.5) drawLayer(frames.secondary, state.secondary, 1, { blur: p * 2 });
          else drawLayer(frames.primary, state.primary, 1, { blur: 2 - p * 2 });
          break;
        default:
          drawLayer(frames.primary, state.primary, 1);
      }
    }
    ctx.restore();
  }

  /** Dibuja un fotograma respetando la relación de aspecto, la rotación de metadatos y el modo de ajuste. */
  drawFrame(
    ctx: Ctx2D,
    frame: FrameImage,
    area: { x: number; y: number; w: number; h: number },
    fit: FitMode,
    transform: ClipTransform | undefined,
    manualRotate: number,
    bg: string,
    extra: { scale?: number; dx?: number; blur?: number } = {},
  ) {
    const rot = (((frame.rotation + manualRotate) % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const fw = swap ? frame.height : frame.width;
    const fh = swap ? frame.width : frame.height;
    if (!(fw > 0 && fh > 0)) return;

    if (fit === 'blur') this.drawBlurred(ctx, frame, rot, area, fw, fh, 1);
    else if (fit === 'black' || fit === 'color') {
      ctx.fillStyle = fit === 'black' ? '#000' : bg;
      ctx.fillRect(area.x, area.y, area.w, area.h);
    }

    const cover = fit === 'cover';
    const sc = cover ? Math.max(area.w / fw, area.h / fh) : Math.min(area.w / fw, area.h / fh);
    const userScale = (transform?.scale ?? 1) * (extra.scale ?? 1);
    const dw = fw * sc * userScale;
    const dh = fh * sc * userScale;
    const cx = area.x + area.w / 2 + (transform?.x ?? 0) * area.w + (extra.dx ?? 0);
    const cy = area.y + area.h / 2 + (transform?.y ?? 0) * area.h;

    // Calidad de escalado: bicúbica ('high') solo al reducir mucho, donde la bilineal produce aliasing;
    // en el resto 'medium' es visualmente equivalente y hasta 2,3× más rápida (medido en 4K).
    const quality: ImageSmoothingQuality = sc * userScale < 0.5 ? 'high' : 'medium';

    if (extra.blur && extra.blur > 0.02) {
      ctx.save();
      clipTo(ctx, area);
      this.drawBlurred(ctx, frame, rot, { x: cx - dw / 2, y: cy - dh / 2, w: dw, h: dh }, fw, fh, extra.blur, false);
      ctx.restore();
      return;
    }
    const totalRot = (((rot + (transform?.rotation ?? 0)) % 360) + 360) % 360;
    if (totalRot === 0) {
      // Camino rápido: intersección del destino con el área y rectángulo de origen equivalente (sin clip()).
      const x0 = cx - dw / 2;
      const y0 = cy - dh / 2;
      const ix0 = Math.max(x0, area.x);
      const iy0 = Math.max(y0, area.y);
      const ix1 = Math.min(x0 + dw, area.x + area.w);
      const iy1 = Math.min(y0 + dh, area.y + area.h);
      if (ix1 <= ix0 || iy1 <= iy0) return;
      const nat = naturalSize(frame);
      const kx = nat.w / dw;
      const ky = nat.h / dh;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = quality;
      ctx.drawImage(frame.source, (ix0 - x0) * kx, (iy0 - y0) * ky, (ix1 - ix0) * kx, (iy1 - iy0) * ky, ix0, iy0, ix1 - ix0, iy1 - iy0);
      return;
    }
    ctx.save();
    clipTo(ctx, area);
    ctx.translate(cx, cy);
    ctx.rotate(((rot + (transform?.rotation ?? 0)) * Math.PI) / 180);
    // Tras rotar, el bitmap se dibuja con sus dimensiones originales.
    const bw = swap ? dh : dw;
    const bh = swap ? dw : dh;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = quality;
    ctx.drawImage(frame.source, -bw / 2, -bh / 2, bw, bh);
    ctx.restore();
  }

  /**
   * Desenfoque portable: reduce a un lienzo diminuto y vuelve a ampliar con suavizado.
   * Funciona en todos los navegadores (no depende de ctx.filter, que Safari no soporta en todos los casos).
   */
  private drawBlurred(
    ctx: Ctx2D,
    frame: FrameImage,
    rot: number,
    area: { x: number; y: number; w: number; h: number },
    fw: number,
    fh: number,
    amount: number,
    coverArea = true,
  ) {
    const factor = Math.max(4, Math.round(8 + 24 * clamp01(amount)));
    const bw = Math.max(2, Math.round(area.w / factor));
    const bh = Math.max(2, Math.round(area.h / factor));
    if (!this.cache.blur || this.cache.blur.width !== bw || this.cache.blur.height !== bh) this.cache.blur = this.createCanvas(bw, bh);
    const b = this.cache.blur;
    const bctx = b.getContext('2d') as Ctx2D | null;
    if (!bctx) return;
    bctx.clearRect(0, 0, bw, bh);
    const sc = coverArea ? Math.max(bw / fw, bh / fh) : Math.min(bw / fw, bh / fh);
    const dw = fw * sc;
    const dh = fh * sc;
    const swap = rot === 90 || rot === 270;
    bctx.save();
    bctx.translate(bw / 2, bh / 2);
    bctx.rotate((rot * Math.PI) / 180);
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(frame.source, -(swap ? dh : dw) / 2, -(swap ? dw : dh) / 2, swap ? dh : dw, swap ? dw : dh);
    bctx.restore();
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(b as CanvasImageSource, area.x, area.y, area.w, area.h);
    if (coverArea) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(area.x, area.y, area.w, area.h);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ header

  private drawHeader(ctx: Ctx2D, project: Project, L: RankingLayout, W: number, H: number) {
    const key = layoutKey(project, W, H);
    const hh = Math.max(L.header.height, L.title.y + L.title.height + (L.subtitle?.height ?? 0) + 4);
    if (this.cache.key !== key || !this.cache.header) {
      const c = this.createCanvas(W, Math.max(1, Math.ceil(hh + L.title.fontSize * 0.5)));
      const hctx = c.getContext('2d') as Ctx2D | null;
      if (!hctx) return;
      drawHeaderInto(hctx, project, L, W);
      this.cache = { ...this.cache, key, header: c };
    }
    ctx.drawImage(this.cache.header as CanvasImageSource, 0, 0);
  }

  // ------------------------------------------------------------------ ranking

  private drawRanking(ctx: Ctx2D, project: Project, state: CompositionState, L: RankingLayout) {
    const s = project.style;
    const W = L.width;
    const entries = new Map(state.entries.map((e) => [e.position, e]));
    for (const slot of L.slots) {
      const e = entries.get(slot.position);
      const current = e?.isCurrent ?? false;
      // Número (siempre visible, posición fija).
      ctx.save();
      ctx.globalAlpha = s.numbers.opacity;
      ctx.font = slot.font;
      let color = slot.color;
      let scale = 1;
      let glow = false;
      if (current && s.numbers.highlight !== 'none') {
        switch (s.numbers.highlight) {
          case 'scale':
            scale = 1.15;
            break;
          case 'pulse':
            scale = 1 + 0.08 * (0.5 + 0.5 * Math.sin(state.time * Math.PI * 2 * 1.5));
            break;
          case 'color':
            color = s.numbers.highlightColor;
            break;
          case 'glow':
            glow = true;
            break;
          case 'background': {
            const pad = slot.fontSize * 0.12;
            ctx.fillStyle = s.numbers.highlightColor;
            roundRect(ctx, slot.x - pad, slot.cy - slot.fontSize * 0.55, slot.width + pad * 2, slot.fontSize * 1.1, pad);
            ctx.fill();
            break;
          }
        }
      }
      ctx.translate(slot.x, slot.cy);
      ctx.scale(scale, scale);
      const line = { runs: [{ text: slot.label, color }], width: slot.width };
      const sh = s.numbers.shadow;
      drawRichLine(ctx, line, 0, slot.fontSize * 0.36, {
        strokeColor: s.numbers.strokeColor,
        strokeWidth: s.numbers.strokeWidth * slot.fontSize,
        shadow: glow
          ? { color: s.numbers.highlightColor, blur: slot.fontSize * 0.5, offsetY: 0 }
          : sh.enabled
            ? { color: sh.color, blur: sh.blur * slot.fontSize, offsetY: sh.offsetY * slot.fontSize }
            : null,
        letterSpacing: 0,
      });
      ctx.restore();

      // Nombre (según el modo de revelación).
      const nl = L.names.get(slot.position);
      if (!e || !nl || !e.visible) continue;
      this.drawName(ctx, project, nl.block, nl.x, nl.cy, e.revealAge, W, L.height);
    }
  }

  private drawName(ctx: Ctx2D, project: Project, block: TextBlockLayout, x: number, cy: number, age: number, W: number, H: number) {
    const n = project.style.names;
    const a = animationFrame(n.animation, age);
    if (a.alpha <= 0) return;
    const totalH = block.lines.length * block.lineHeightPx;
    const top = cy - totalH / 2;
    ctx.save();
    ctx.globalAlpha *= a.alpha;
    // Escala alrededor del borde izquierdo y centro vertical (como un "pop" junto al número).
    const ox = x + a.dx * W;
    const oy = cy + a.dy * H;
    ctx.translate(ox, oy);
    if (a.rotate) ctx.rotate(a.rotate);
    ctx.scale(a.scale, a.scale);
    ctx.translate(-x, -cy);
    if (a.wipe < 1) {
      if (a.wipe <= 0) {
        ctx.restore();
        return;
      }
      const pad = block.fontSize * 0.3;
      ctx.beginPath();
      ctx.rect(x - pad, top - pad, (block.width + pad * 2) * a.wipe, totalH + pad * 2);
      ctx.clip();
    }
    ctx.font = block.font;
    const fs = block.fontSize;
    if (n.background || a.markerAlpha > 0) {
      const pad = fs * 0.18;
      if (n.background) {
        ctx.fillStyle = n.background;
        roundRect(ctx, x - pad, top - pad * 0.4, block.width + pad * 2, totalH + pad * 0.8, pad);
        ctx.fill();
      }
      if (a.markerAlpha > 0) {
        ctx.save();
        ctx.globalAlpha *= a.markerAlpha;
        ctx.fillStyle = n.highlightColor;
        roundRect(ctx, x - pad, top, (block.width + pad * 2) * a.marker, totalH, pad * 0.5);
        ctx.fill();
        ctx.restore();
      }
    }
    const maxG = a.reveal < 1 ? Math.ceil(countGraphemes(block.lines) * a.reveal) : undefined;
    const consumed = { n: 0 };
    const sh = n.shadow;
    block.lines.forEach((line, i) => {
      const baseline = top + block.lineHeightPx * i + block.lineHeightPx * 0.5 + fs * 0.36;
      drawRichLine(ctx, line, x, baseline, {
        strokeColor: n.strokeColor,
        strokeWidth: n.strokeWidth * fs,
        shadow: sh.enabled ? { color: sh.color, blur: sh.blur * fs, offsetY: sh.offsetY * fs } : null,
        letterSpacing: 0,
        maxGraphemes: maxG,
        overrideColor: a.colorMix > 0 ? mixColor(n.color, n.highlightColor, a.colorMix) : undefined,
        overrideAlpha: a.flash,
      }, consumed);
    });
    ctx.restore();
  }

  // ------------------------------------------------------------------ intro / outro

  private drawStatic(ctx: Ctx2D, project: Project, text: string, bg: string, color: string, progress: number, frame: FrameImage | null, W: number, H: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (frame) {
      ctx.save();
      this.drawFrame(ctx, frame, { x: 0, y: 0, w: W, h: H }, 'cover', undefined, 0, bg);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    if (!text.trim()) return;
    const s = project.style.title;
    const words = splitWords(text);
    const block = fitText(ctx, words, words.map((w) => (w.marked ? s.keywordColor : color)), {
      family: s.fontFamily,
      weight: s.fontWeight,
      maxFontSize: W * 0.13,
      minFontSize: W * 0.04,
      maxWidth: W * 0.86,
      maxHeight: H * 0.5,
      maxLines: 5,
      lineHeight: 1.05,
      letterSpacing: 0,
      uppercase: s.uppercase,
    });
    const anim = animationFrame({ type: 'pop', duration: 0.45, intensity: 1, direction: 'up', easing: 'back' }, progress * 100);
    const k = Math.min(1, progress * 6);
    const sc = 0.6 + 0.4 * (anim.scale === 1 ? k : anim.scale);
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress * 8);
    ctx.translate(W / 2, H / 2);
    ctx.scale(sc, sc);
    ctx.font = block.font;
    const total = block.lines.length * block.lineHeightPx;
    block.lines.forEach((line, i) => {
      const y = -total / 2 + block.lineHeightPx * (i + 0.5) + block.fontSize * 0.36;
      drawRichLine(ctx, line, -line.width / 2, y, {
        strokeColor: s.strokeColor,
        strokeWidth: s.strokeWidth * block.fontSize,
        shadow: null,
        letterSpacing: 0,
      });
    });
    ctx.restore();
  }
}

function drawHeaderInto(ctx: Ctx2D, project: Project, L: RankingLayout, W: number) {
  const s = project.style.title;
  if (L.header.height > 0) {
    ctx.fillStyle = s.headerBg;
    ctx.fillRect(0, 0, W, L.header.height);
  }
  ctx.save();
  ctx.globalAlpha = s.opacity;
  ctx.font = L.title.font;
  const sh = s.shadow;
  L.title.lines.forEach((line, i) => {
    const x = s.align === 'left' ? L.title.x : s.align === 'right' ? L.title.x + L.title.boxWidth - line.width : L.title.x + (L.title.boxWidth - line.width) / 2;
    const y = L.title.y + L.title.lineHeightPx * i + L.title.lineHeightPx * 0.5 + L.title.fontSize * 0.36;
    drawRichLine(ctx, line, x, y, {
      strokeColor: s.strokeColor,
      strokeWidth: s.strokeWidth * L.title.fontSize,
      shadow: sh.enabled ? { color: sh.color, blur: sh.blur * L.title.fontSize, offsetY: sh.offsetY * L.title.fontSize } : null,
      letterSpacing: s.letterSpacing * L.title.fontSize,
    });
  });
  if (L.subtitle) {
    const st = project.style.subtitle;
    ctx.font = L.subtitle.font;
    const line = L.subtitle.lines[0];
    if (line) {
      const x = s.align === 'left' ? L.subtitle.x : s.align === 'right' ? L.subtitle.x + L.subtitle.boxWidth - line.width : L.subtitle.x + (L.subtitle.boxWidth - line.width) / 2;
      drawRichLine(ctx, line, x, L.subtitle.y + L.subtitle.lineHeightPx * 0.5 + L.subtitle.fontSize * 0.36, {
        strokeColor: st.strokeColor,
        strokeWidth: st.strokeWidth * L.subtitle.fontSize,
        shadow: null,
        letterSpacing: 0,
      });
    }
  }
  ctx.restore();
}

function fillBackground(ctx: Ctx2D, a: { x: number; y: number; w: number; h: number }, color: string, gradient: string | null) {
  if (gradient) {
    const stops = gradient.split(',').map((x) => x.trim()).filter(Boolean);
    if (stops.length >= 2) {
      const g = ctx.createLinearGradient(a.x, a.y, a.x, a.y + a.h);
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      ctx.fillStyle = g;
      ctx.fillRect(a.x, a.y, a.w, a.h);
      return;
    }
  }
  ctx.fillStyle = color;
  ctx.fillRect(a.x, a.y, a.w, a.h);
}

export function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawGuides(ctx: Ctx2D, W: number, H: number, g: NonNullable<CompositorOptions['guides']>, L: RankingLayout) {
  ctx.save();
  ctx.setLineDash([W * 0.012, W * 0.008]);
  ctx.lineWidth = Math.max(1, W * 0.002);
  ctx.strokeStyle = 'rgba(184,243,76,0.9)';
  const x = g.safe.left * W;
  const y = g.safe.top * H;
  ctx.strokeRect(x, y, W - x - g.safe.right * W, H - y - g.safe.bottom * H);
  ctx.fillStyle = 'rgba(255,60,60,0.12)';
  ctx.fillRect(0, H - g.safe.bottom * H, W, g.safe.bottom * H);
  ctx.fillRect(W - g.safe.right * W, 0, g.safe.right * W, H);
  if (g.showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.setLineDash([]);
    for (const f of [1 / 3, 2 / 3]) {
      ctx.beginPath();
      ctx.moveTo(W * f, 0);
      ctx.lineTo(W * f, H);
      ctx.moveTo(0, H * f);
      ctx.lineTo(W, H * f);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(184,243,76,0.35)';
    ctx.strokeRect(L.videoArea.x, L.videoArea.y, L.videoArea.w, L.videoArea.h);
  }
  ctx.restore();
}

/** Texto de un solo renglón centrado (utilidad para miniaturas y diagnósticos). */
export function drawCenteredLabel(ctx: Ctx2D, text: string, W: number, H: number, family = 'Anton') {
  ctx.font = canvasFont(family, 400, W * 0.08);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, W / 2, H / 2);
}

function clipTo(ctx: Ctx2D, a: { x: number; y: number; w: number; h: number }) {
  ctx.beginPath();
  ctx.rect(a.x, a.y, a.w, a.h);
  ctx.clip();
}

/** Tamaño intrínseco de la fuente (el que usa drawImage para el rectángulo de origen). */
function naturalSize(frame: FrameImage): { w: number; h: number } {
  const src = frame.source as { displayWidth?: number; displayHeight?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number; width?: unknown; height?: unknown };
  if (typeof src.displayWidth === 'number' && src.displayWidth > 0) return { w: src.displayWidth, h: src.displayHeight ?? frame.height };
  if (typeof src.videoWidth === 'number' && src.videoWidth > 0) return { w: src.videoWidth, h: src.videoHeight ?? frame.height };
  if (typeof src.naturalWidth === 'number' && src.naturalWidth > 0) return { w: src.naturalWidth, h: src.naturalHeight ?? frame.height };
  if (typeof src.width === 'number' && typeof src.height === 'number' && src.width > 0) return { w: src.width, h: src.height };
  return { w: frame.width, h: frame.height };
}
