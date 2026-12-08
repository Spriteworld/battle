/**
 * One step of the battle. `start(battle)` runs it; returning `{ request }` suspends the
 * queue until `Battle.submit()` calls `resume(battle, response)`, which may suspend again.
 * Phases added while a phase runs go to that phase's child level (see PhaseQueue).
 */
export default class Phase {
  /** Stable name (class names are minified in builds). */
  static key = 'Phase';

  get key() {
    return this.constructor.key;
  }

  /** @returns {void|{request:object}} */
  start(battle) {} // eslint-disable-line no-unused-vars

  /** @returns {void|{request:object}} */
  resume(battle, response) {} // eslint-disable-line no-unused-vars
}
