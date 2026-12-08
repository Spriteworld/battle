/**
 * Phase queue with PokeRogue phase-tree semantics.
 *
 * The queue is a stack of levels. Starting a phase opens a new child level; phases the
 * running phase adds (`add`, `addFirst`) go into that level and all run before the next
 * sibling of the phase that added them. `addDeferred` appends to the base level, after
 * everything currently queued.
 *
 *   base:  [TurnStart, EndTurn]
 *   TurnStart runs → adds MoveA, MoveB to its level → MoveA runs → adds Faint to MoveA's level
 *   order: TurnStart, MoveA, Faint, MoveB, EndTurn
 */
export default class PhaseQueue {
  constructor() {
    /** @type {import('./Phase.js').default[][]} */
    this.levels = [[]];
    /** @type {import('./Phase.js').default|null} */
    this.current = null;
  }

  get top() {
    return this.levels[this.levels.length - 1];
  }

  /** Queue after the running phase's other children. */
  add(...phases) {
    this.top.push(...phases);
  }

  /** Queue as the running phase's first child. */
  addFirst(...phases) {
    this.top.unshift(...phases);
  }

  /** Queue at the end of the base level. */
  addDeferred(...phases) {
    this.levels[0].push(...phases);
  }

  /**
   * Take the next phase and open its child level.
   * @returns {import('./Phase.js').default|null}
   */
  next() {
    while (this.levels.length > 1 && this.top.length === 0) this.levels.pop();
    if (this.top.length === 0) {
      this.current = null;
      return null;
    }
    const phase = this.top.shift();
    this.levels.push([]);
    this.current = phase;
    return phase;
  }

  /** Drop every queued phase. */
  clear() {
    this.levels = [[]];
  }

  /** All queued phases, in run order. */
  pending() {
    const out = [];
    for (let i = this.levels.length - 1; i >= 0; i--) out.push(...this.levels[i]);
    return out;
  }

  /** @param {(p:object)=>boolean} pred */
  find(pred) {
    return this.pending().find(pred) ?? null;
  }

  /**
   * Remove queued phases matching `pred`.
   * @returns {number} how many were removed
   */
  removeWhere(pred) {
    let n = 0;
    for (const level of this.levels) {
      for (let i = level.length - 1; i >= 0; i--) {
        if (pred(level[i])) { level.splice(i, 1); n++; }
      }
    }
    return n;
  }

  get size() {
    return this.levels.reduce((a, l) => a + l.length, 0);
  }
}
