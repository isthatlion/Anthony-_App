/**
 * Anthony's AI: two small neural networks, written from scratch (no machine-learning library).
 *
 *  - The service network answers, for one time in a bulletin: not a schedule time, or Mass,
 *    confession, adoration or rosary. Its input is the time's features (features.ts), each hashed
 *    to one of SLOTS rows of numbers; the rows of a time's features are added up (a "bag" of
 *    features), passed through a layer of HIDDEN units (ReLU), then to one output per answer
 *    (softmax gives a probability for each).
 *  - The day network answers, for one day name near a schedule time: does this day go with it?
 *    It's a single layer (logistic regression) over that day's features.
 *
 * Training adjusts the numbers to make the right answers more probable (backpropagation), with
 * the Adam method, updating only the rows a batch used. Everything starts from a fixed seed, so
 * the same examples always give the same model.
 */

export const ANSWERS = ['NOT', 'MASS', 'CONFESSION', 'ADORATION', 'ROSARY'] as const;
export type Answer = (typeof ANSWERS)[number];

const SLOTS = 1 << 15;
const HIDDEN = 32;
const DAY_SLOTS = 1 << 13;

/** FNV-1a: a feature's row. */
function slot(feature: string, size: number): number {
  let h = 2166136261;
  for (let i = 0; i < feature.length; i++) h = Math.imul(h ^ feature.charCodeAt(i), 16777619);
  return (h >>> 0) % size;
}
const rows = (features: string[], size: number) => [...new Set(features.map((f) => slot(f, size)))];

/** A small seeded random generator (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One set of numbers with what Adam keeps for each (running averages of its changes). */
class Param {
  m: Float32Array;
  v: Float32Array;
  constructor(public w: Float32Array) {
    this.m = new Float32Array(w.length);
    this.v = new Float32Array(w.length);
  }
}

export interface TrainOptions {
  epochs?: number;
  rate?: number;
  /** Pulls unused weights toward zero (keeps the model from memorizing single bulletins). */
  decay?: number;
  seed?: number;
  /** Share of an example's features hidden at random in each pass (so no single clue is relied on). */
  dropout?: number;
  /** Called after each pass over the examples, e.g. to print progress or stop early. */
  onEpoch?: (epoch: number, loss: number) => boolean | void;
}

export interface ServiceExample { features: string[]; answer: Answer; weight?: number }
export interface DayExample { features: string[]; yes: boolean }

export class AnthonyModel {
  // Service network.
  W1: Param;
  b1: Param;
  W2: Param;
  b2: Param;
  // Day network.
  D: Param;
  /** How sure the model must be to call a time a schedule time (tuned after training). */
  threshold = 0.5;
  private step = 0;

  constructor(seed = 1) {
    const rnd = random(seed);
    const init = (n: number, scale: number) => Float32Array.from({ length: n }, () => (rnd() * 2 - 1) * scale);
    this.W1 = new Param(init(SLOTS * HIDDEN, 0.05));
    this.b1 = new Param(new Float32Array(HIDDEN));
    this.W2 = new Param(init(HIDDEN * ANSWERS.length, Math.sqrt(6 / (HIDDEN + ANSWERS.length))));
    this.b2 = new Param(new Float32Array(ANSWERS.length));
    this.D = new Param(new Float32Array(DAY_SLOTS));
  }

  // ---- The service network -------------------------------------------------------------------

  private forward(idx: number[]) {
    const h = Float32Array.from(this.b1.w);
    for (const r of idx) for (let j = 0; j < HIDDEN; j++) h[j]! += this.W1.w[r * HIDDEN + j]!;
    const a = h.map((x) => (x > 0 ? x : 0));
    const z = Float32Array.from(this.b2.w);
    for (let j = 0; j < HIDDEN; j++) {
      if (!a[j]) continue;
      for (let k = 0; k < ANSWERS.length; k++) z[k]! += a[j]! * this.W2.w[j * ANSWERS.length + k]!;
    }
    const max = Math.max(...z);
    const e = z.map((x) => Math.exp(x - max));
    const sum = e.reduce((s, x) => s + x, 0);
    return { h, a, p: e.map((x) => x / sum) };
  }

  /** Probability of each answer for a time. */
  answer(features: string[]): Record<Answer, number> {
    const { p } = this.forward(rows(features, SLOTS));
    return Object.fromEntries(ANSWERS.map((k, i) => [k, p[i]!])) as Record<Answer, number>;
  }

  // ---- The day network -----------------------------------------------------------------------

  /** Probability that a day goes with a time. */
  day(features: string[]): number {
    let z = 0;
    for (const r of rows(features, DAY_SLOTS)) z += this.D.w[r]!;
    return 1 / (1 + Math.exp(-z));
  }

  // ---- Training ------------------------------------------------------------------------------

  private adam(p: Param, i: number, grad: number, rate: number, decay: number) {
    const b1 = 0.9;
    const b2 = 0.999;
    p.m[i] = b1 * p.m[i]! + (1 - b1) * grad;
    p.v[i] = b2 * p.v[i]! + (1 - b2) * grad * grad;
    const mh = p.m[i]! / (1 - b1 ** this.step);
    const vh = p.v[i]! / (1 - b2 ** this.step);
    p.w[i] = p.w[i]! - rate * (mh / (Math.sqrt(vh) + 1e-8) + decay * p.w[i]!);
  }

  trainServices(examples: ServiceExample[], opts: TrainOptions = {}): void {
    const epochs = opts.epochs ?? 20;
    const rate = opts.rate ?? 0.005;
    const decay = opts.decay ?? 1e-4;
    const dropout = opts.dropout ?? 0;
    const rnd = random(opts.seed ?? 7);
    const data = examples.map((x) => ({ idx: rows(x.features, SLOTS), y: ANSWERS.indexOf(x.answer), weight: x.weight ?? 1 }));
    const batch = 16;
    for (let epoch = 1; epoch <= epochs; epoch++) {
      // Shuffle (Fisher–Yates).
      for (let i = data.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [data[i], data[j]] = [data[j]!, data[i]!];
      }
      let loss = 0;
      for (let s = 0; s < data.length; s += batch) {
        const part = data.slice(s, s + batch);
        const gW1 = new Map<number, Float32Array>();
        const gb1 = new Float32Array(HIDDEN);
        const gW2 = new Float32Array(HIDDEN * ANSWERS.length);
        const gb2 = new Float32Array(ANSWERS.length);
        for (const x of part) {
          // Feature dropout: this pass, learn without some of the clues.
          const idx = dropout ? x.idx.filter(() => rnd() >= dropout) : x.idx;
          const { h, a, p } = this.forward(idx);
          loss -= Math.log(Math.max(p[x.y]!, 1e-9)) * x.weight;
          const dz = p.map((v, k) => (v - (k === x.y ? 1 : 0)) * x.weight);
          const dh = new Float32Array(HIDDEN);
          for (let j = 0; j < HIDDEN; j++) {
            for (let k = 0; k < ANSWERS.length; k++) {
              gW2[j * ANSWERS.length + k]! += a[j]! * dz[k]!;
              dh[j]! += this.W2.w[j * ANSWERS.length + k]! * dz[k]!;
            }
            if (h[j]! <= 0) dh[j] = 0;
            gb1[j]! += dh[j]!;
          }
          for (let k = 0; k < ANSWERS.length; k++) gb2[k]! += dz[k]!;
          for (const r of idx) {
            const g = gW1.get(r) ?? new Float32Array(HIDDEN);
            for (let j = 0; j < HIDDEN; j++) g[j]! += dh[j]!;
            gW1.set(r, g);
          }
        }
        this.step++;
        const n = part.length;
        for (const [r, g] of gW1) for (let j = 0; j < HIDDEN; j++) this.adam(this.W1, r * HIDDEN + j, g[j]! / n, rate, decay);
        for (let i = 0; i < gW2.length; i++) this.adam(this.W2, i, gW2[i]! / n, rate, decay);
        for (let j = 0; j < HIDDEN; j++) this.adam(this.b1, j, gb1[j]! / n, rate, 0);
        for (let k = 0; k < ANSWERS.length; k++) this.adam(this.b2, k, gb2[k]! / n, rate, 0);
      }
      if (opts.onEpoch?.(epoch, loss / data.length) === false) break;
    }
  }

  trainDays(examples: DayExample[], opts: TrainOptions = {}): void {
    const epochs = opts.epochs ?? 15;
    const rate = opts.rate ?? 0.02;
    const decay = opts.decay ?? 1e-4;
    const rnd = random(opts.seed ?? 11);
    const data = examples.map((x) => ({ idx: rows(x.features, DAY_SLOTS), y: x.yes ? 1 : 0 }));
    for (let epoch = 1; epoch <= epochs; epoch++) {
      for (let i = data.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [data[i], data[j]] = [data[j]!, data[i]!];
      }
      let loss = 0;
      for (const x of data) {
        let z = 0;
        for (const r of x.idx) z += this.D.w[r]!;
        const p = 1 / (1 + Math.exp(-z));
        loss -= x.y ? Math.log(Math.max(p, 1e-9)) : Math.log(Math.max(1 - p, 1e-9));
        this.step++;
        for (const r of x.idx) this.adam(this.D, r, p - x.y, rate, decay);
      }
      if (opts.onEpoch?.(epoch, loss / data.length) === false) break;
    }
  }

  // ---- Saving --------------------------------------------------------------------------------

  /** The model as one file's worth of bytes: a small JSON header, then the numbers. */
  save(info: Record<string, unknown> = {}): Buffer {
    const parts = [this.W1.w, this.b1.w, this.W2.w, this.b2.w, this.D.w];
    const header = Buffer.from(JSON.stringify({ format: 'anthony-ai/1', slots: SLOTS, hidden: HIDDEN, daySlots: DAY_SLOTS, answers: ANSWERS, sizes: parts.map((p) => p.length), threshold: this.threshold, ...info }));
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length);
    return Buffer.concat([len, header, ...parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))]);
  }

  static load(bytes: Buffer): { model: AnthonyModel; info: Record<string, unknown> } {
    const n = bytes.readUInt32LE(0);
    const info = JSON.parse(bytes.subarray(4, 4 + n).toString()) as { format: string; sizes: number[] } & Record<string, unknown>;
    if (info.format !== 'anthony-ai/1') throw new Error(`Unknown model format ${info.format}`);
    const model = new AnthonyModel();
    if (typeof info.threshold === 'number') model.threshold = info.threshold;
    let at = 4 + n;
    for (const [i, p] of [model.W1, model.b1, model.W2, model.b2, model.D].entries()) {
      const size = info.sizes[i]!;
      p.w = new Float32Array(bytes.buffer.slice(bytes.byteOffset + at, bytes.byteOffset + at + size * 4));
      at += size * 4;
    }
    return { model, info };
  }
}
