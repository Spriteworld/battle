import Battle from '@Engine/Battle.js';

// ─── Harness session ────────────────────────────────────────────────────────
// The DOM-free half of the battle test harness: one Battle plus the ordered list of steps
// that built it (responses and rng forcing). Steps make undo and replays exact; the engine's
// own `serialize()` keeps responses only, so forced rolls would be lost.

export const REPLAY_VERSION = 1;

/**
 * Quick forcing buttons. `values(gen)` gives the forced value(s) for the label.
 * Damage roll: Gen 1/2 random factor is 217–255 (255 = max); Gen 3 is 0–15 (0 = max).
 */
export const FORCES = [
  { id: 'hit', name: 'Hit', label: 'accuracy', values: () => [0] },
  { id: 'miss', name: 'Miss', label: 'accuracy', values: () => [0xffff] },
  { id: 'crit', name: 'Crit', label: 'crit', values: () => [0] },
  { id: 'noCrit', name: 'No crit', label: 'crit', values: () => [0xffff] },
  { id: 'maxRoll', name: 'Max damage', label: 'damageRoll', values: gen => [gen <= 2 ? 255 : 0] },
  { id: 'minRoll', name: 'Min damage', label: 'damageRoll', values: gen => [gen <= 2 ? 217 : 15] },
  { id: 'effect', name: 'Effect hits', label: 'effectChance', values: () => [0] },
  { id: 'noEffect', name: 'No effect', label: 'effectChance', values: () => [0xffff] },
  { id: 'escape', name: 'Escape', label: 'escape', values: () => [0] },
  { id: 'noEscape', name: 'No escape', label: 'escape', values: () => [255] },
  // Gen 1: Rand1 and Rand2 0; Gen 2: Random 0 ≤ the rate; Gen 3: four wobble checks.
  { id: 'catch', name: 'Catch', label: 'catch', values: gen => (gen === 1 ? [0, 0] : gen === 2 ? [0] : [0, 0, 0, 0]) },
  // Fails at the first check unless the ball can't fail (Master Ball, Gen 1/2 rate 255).
  { id: 'noCatch', name: 'Ball breaks', label: 'catch', values: gen => (gen <= 2 ? [255, 255] : [0xffff]) },
  // Only rolled when critical captures are on (Dex caught set) and the chance is above 0.
  { id: 'criticalCatch', name: 'Critical catch', label: 'criticalCatch', values: () => [0] },
];

export default class HarnessSession {
  /**
   * @param {import('@Engine/config.js').BattleConfig} config
   * @param {object[]} [steps] - `{response}`, `{setController: {trainer, controller}}`, `{force: label, values}`
   *   or `{clearForces: true}`
   */
  constructor(config, steps = []) {
    this.config = config;
    /** @type {object[]} */
    this.steps = [];
    /** @type {Battle|null} */
    this.battle = null;
    this.request = null;
    /** Events from the last start/submit. */
    this.lastEvents = [];
    this._rebuild(steps);
  }

  /** Rebuild the battle from the config and a list of steps. */
  _rebuild(steps) {
    // A copy: the engine takes used items out of player.bag, and undo rebuilds from the same config.
    this.battle = new Battle(JSON.parse(JSON.stringify(this.config)));
    this.steps = [];
    this._take(this.battle.start());
    for (const step of steps) this._apply(step);
  }

  _apply(step) {
    if (step.response !== undefined) return this.submit(step.response);
    if (step.setController) return this.setController(step.setController.trainer, step.setController.controller);
    if (step.force) return this.force(step.force, ...step.values);
    if (step.clearForces) return this.clearForces();
    throw new Error(`Unknown harness step ${JSON.stringify(step)}`);
  }

  _take({ events, request }) {
    this.lastEvents = events;
    this.request = request;
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  /**
   * Answer the pending request. An invalid response throws BattleError and records nothing.
   * @returns {object[]} the events it produced
   */
  submit(response) {
    this._take(this.battle.submit(response));
    this.steps.push({ response });
    return this.lastEvents;
  }

  /**
   * Hand a `player.trainers` trainer to a person or the AI (a raid player dropping out or joining back).
   * @returns {object[]} the events it produced
   */
  setController(trainer, controller) {
    this._take(this.battle.setController(trainer, controller));
    this.steps.push({ setController: { trainer, controller } });
    return this.lastEvents;
  }

  /** Whether a step moved the battle on (a response or a controller change): what undo takes back. */
  static isAction(step) {
    return step.response !== undefined || !!step.setController;
  }

  /** Force the next roll(s) with `label`. */
  force(label, ...values) {
    if (!label || !values.length || values.some(v => !Number.isInteger(v))) {
      throw new Error('force needs a label and integer values');
    }
    this.battle.rng.force(label, ...values);
    this.steps.push({ force: label, values });
    return this;
  }

  /** Apply one of FORCES by id. */
  quickForce(id) {
    const f = FORCES.find(x => x.id === id);
    if (!f) throw new Error(`Unknown force "${id}"`);
    return this.force(f.label, ...f.values(this.battle.generation));
  }

  /** Drop every forced value not used yet. */
  clearForces() {
    this.battle.rng.forced.clear();
    this.steps.push({ clearForces: true });
    return this;
  }

  /**
   * Take back the last response or controller change (and any forcing queued after it). Returns false when
   * there is nothing to undo.
   */
  undo() {
    const last = this.steps.map(HarnessSession.isAction).lastIndexOf(true);
    const keep = last === -1 ? [] : this.steps.slice(0, last);
    if (keep.length === this.steps.length) return false;
    this._rebuild(keep);
    return true;
  }

  /** Start again from the same config with no steps. */
  restart() {
    this._rebuild([]);
    return this;
  }

  // ─── Queries ──────────────────────────────────────────────────────────────

  get events() { return this.battle.log.all; }
  get generation() { return this.battle.generation; }
  get state() { return this.battle.getState(); }

  /** Forced values still queued, as `[[label, values]]`. */
  get pendingForces() {
    return [...this.battle.rng.forced.entries()].filter(([, v]) => v.length).map(([k, v]) => [k, [...v]]);
  }

  /** Message texts so far. */
  messages() {
    return this.events.filter(e => e.type === 'message').map(e => e.text);
  }

  // ─── Replays ──────────────────────────────────────────────────────────────

  /** Everything needed to rebuild this exact battle. */
  toReplay() {
    return JSON.parse(JSON.stringify({ version: REPLAY_VERSION, config: this.config, steps: this.steps }));
  }

  /**
   * @param {{version:number, config:object, steps:object[]}|string} replay - object or JSON text
   * @returns {HarnessSession}
   */
  static fromReplay(replay) {
    const r = typeof replay === 'string' ? JSON.parse(replay) : replay;
    if (!r || r.version !== REPLAY_VERSION || !r.config || !Array.isArray(r.steps)) {
      throw new Error(`Not a harness replay (version ${REPLAY_VERSION})`);
    }
    return new HarnessSession(r.config, r.steps);
  }
}
