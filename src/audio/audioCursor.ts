/**
 * Cursor de audio en streaming: decodifica con Mediabunny (WebCodecs) bajo demanda y entrega bloques
 * estéreo Float32 remuestreados a la frecuencia de salida. Nunca carga la pista completa en memoria:
 * mantiene solo una pequeña cola FIFO de muestras decodificadas.
 */
import type { AudioSample, AudioSampleSink } from 'mediabunny';

export class AudioCursor {
  private iter: AsyncGenerator<AudioSample, void, unknown> | null = null;
  private fifoL = new Float32Array(0);
  private fifoR = new Float32Array(0);
  private fifoLen = 0;
  /** Posición fraccionaria (en muestras de origen) relativa al inicio del FIFO. */
  private pos = 0;
  private srcRate = 0;
  private exhausted = false;
  private started = false;

  constructor(
    private sink: AudioSampleSink,
    private startTime: number,
    private endTime: number,
    private outRate: number,
    private speed = 1,
  ) {}

  private async pull(): Promise<boolean> {
    if (this.exhausted) return false;
    if (!this.iter) this.iter = this.sink.samples(this.startTime, this.endTime);
    const r = await this.iter.next();
    if (r.done || !r.value) {
      this.exhausted = true;
      return false;
    }
    const sample = r.value;
    try {
      if (!this.srcRate) this.srcRate = sample.sampleRate;
      const n = sample.numberOfFrames;
      const ch = sample.numberOfChannels;
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      sample.copyTo(L, { planeIndex: 0, format: 'f32-planar' });
      if (ch > 1) sample.copyTo(R, { planeIndex: 1, format: 'f32-planar' });
      else R.set(L);
      let skip = 0;
      if (!this.started) {
        this.started = true;
        // Alinear con el instante de inicio exacto (la primera muestra puede empezar antes).
        const offset = (this.startTime - sample.timestamp) * sample.sampleRate;
        if (offset > 0) skip = Math.min(n, Math.floor(offset));
        else if (offset < -1) this.append(new Float32Array(Math.round(-offset)), new Float32Array(Math.round(-offset)));
      }
      this.append(skip ? L.subarray(skip) : L, skip ? R.subarray(skip) : R);
    } finally {
      sample.close();
    }
    return true;
  }

  private append(L: Float32Array, R: Float32Array) {
    const need = this.fifoLen + L.length;
    if (need > this.fifoL.length) {
      const cap = Math.max(need, this.fifoL.length * 2, 8192);
      const nl = new Float32Array(cap);
      const nr = new Float32Array(cap);
      nl.set(this.fifoL.subarray(0, this.fifoLen));
      nr.set(this.fifoR.subarray(0, this.fifoLen));
      this.fifoL = nl;
      this.fifoR = nr;
    }
    this.fifoL.set(L, this.fifoLen);
    this.fifoR.set(R, this.fifoLen);
    this.fifoLen += L.length;
  }

  private compact() {
    const drop = Math.floor(this.pos);
    if (drop <= 0) return;
    const keep = this.fifoLen - drop;
    if (keep > 0) {
      this.fifoL.copyWithin(0, drop, this.fifoLen);
      this.fifoR.copyWithin(0, drop, this.fifoLen);
    }
    this.fifoLen = Math.max(0, keep);
    this.pos -= drop;
  }

  /**
   * Suma `frames` muestras de salida (estéreo) en outL/outR a partir de `offset`, con ganancia por muestra.
   * Remuestreo por interpolación lineal (la velocidad cambia también el tono, como en una cinta).
   */
  async mixInto(outL: Float32Array, outR: Float32Array, offset: number, frames: number, gain: (i: number) => number): Promise<void> {
    if (!this.srcRate && !(await this.pull())) return;
    const step = (this.srcRate / this.outRate) * this.speed;
    for (let i = 0; i < frames; i++) {
      let i0 = Math.floor(this.pos);
      while (i0 + 1 >= this.fifoLen && !this.exhausted) {
        this.compact();
        i0 = Math.floor(this.pos);
        if (!(await this.pull())) break;
      }
      if (i0 >= this.fifoLen) return; // fin del audio: el resto queda en silencio
      const frac = this.pos - i0;
      const i1 = Math.min(i0 + 1, this.fifoLen - 1);
      const g = gain(i);
      outL[offset + i] += (this.fifoL[i0] + (this.fifoL[i1] - this.fifoL[i0]) * frac) * g;
      outR[offset + i] += (this.fifoR[i0] + (this.fifoR[i1] - this.fifoR[i0]) * frac) * g;
      this.pos += step;
    }
    if (this.pos > 16384) this.compact();
  }

  async dispose() {
    try {
      await this.iter?.return(undefined);
    } catch {
      /* ignorar */
    }
    this.iter = null;
    this.fifoL = new Float32Array(0);
    this.fifoR = new Float32Array(0);
  }
}

/** Calcula el nivel RMS de un rango de audio en streaming (para normalización). */
export async function measureRms(sink: AudioSampleSink, start: number, end: number): Promise<{ rms: number; peak: number }> {
  let sum = 0;
  let count = 0;
  let peak = 0;
  for await (const s of sink.samples(start, end)) {
    try {
      const n = s.numberOfFrames;
      const buf = new Float32Array(n);
      for (let c = 0; c < Math.min(2, s.numberOfChannels); c++) {
        s.copyTo(buf, { planeIndex: c, format: 'f32-planar' });
        for (let i = 0; i < n; i++) {
          const v = buf[i];
          sum += v * v;
          const a = v < 0 ? -v : v;
          if (a > peak) peak = a;
        }
        count += n;
      }
    } finally {
      s.close();
    }
  }
  return { rms: count ? Math.sqrt(sum / count) : 0, peak };
}
