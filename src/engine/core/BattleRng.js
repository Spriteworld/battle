import { RNG } from '@spriteworld/pokemon-data';

/** Mix a seed into an independent stream seed (splitmix-style integer hash). */
function mix(seed, salt) {
  let x = (seed ^ Math.imul(salt, 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

const STREAMS = ['battle', 'ai', 'gen'];

/**
 * Seeded random streams for one battle.
 * - `battle`: every roll that decides the outcome of an action (hit, crit, damage, order ties, escape).
 * - `ai`:     enemy decisions, so AI changes never shift battle rolls.
 * - `gen`:    things generated outside the turn loop (wild spec rolls, etc.).
 *
 * Every roll carries a label ('accuracy', 'crit', 'damageRoll' …). Tests force the next
 * value for a label with `force(label, ...values)`; forced values do not advance the stream.
 */
export default class BattleRng {
  /** @param {number} seed */
  constructor(seed = 0) {
    this.seed = seed >>> 0;
    this.streams = Object.fromEntries(STREAMS.map((s, i) => [s, new RNG(i === 0 ? this.seed : mix(this.seed, i))]));
    /** @type {Map<string, number[]>} */
    this.forced = new Map();
  }

  /**
   * Uniform integer in [0, n).
   * @param {number} n
   * @param {string} [label]
   * @param {'battle'|'ai'|'gen'} [stream='battle']
   */
  int(n, label = 'misc', stream = 'battle') {
    const forced = this.takeForced(label);
    if (forced !== undefined) return forced;
    return this.streams[stream].int(n);
  }

  /** True with probability num/den. */
  chance(num, den = 100, label = 'misc', stream = 'battle') {
    return this.int(den, label, stream) < num;
  }

  /**
   * An `{int, chance}` view for data/ mechanics, with every roll tagged `label`.
   * @param {string} label
   * @param {'battle'|'ai'|'gen'} [stream='battle']
   */
  port(label, stream = 'battle') {
    return {
      int: n => this.int(n, label, stream),
      chance: (num, den = 100) => this.chance(num, den, label, stream),
    };
  }

  /** Pick one element of a non-empty array. */
  pick(arr, label = 'pick', stream = 'battle') {
    return arr[this.int(arr.length, label, stream)];
  }

  /** Queue forced values for a label (tests only). */
  force(label, ...values) {
    const q = this.forced.get(label) ?? [];
    q.push(...values);
    this.forced.set(label, q);
  }

  /** Remove and return the next forced value for a label, or undefined. */
  takeForced(label) {
    const q = this.forced.get(label);
    if (!q || q.length === 0) return undefined;
    return q.shift();
  }

  /** Stream states, for save/replay checks. */
  snapshot() {
    return Object.fromEntries(STREAMS.map(s => [s, this.streams[s].state]));
  }
}
