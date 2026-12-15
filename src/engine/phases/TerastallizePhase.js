import Phase from '../core/Phase.js';
import { viewOf } from '../field/BattlerView.js';

// ─── Terastallization ───────────────────────────────────────────────────────

/** The key a side records a trainer's Terastallization under: its trainer id, '' for a side's one trainer. */
const teraKey = b => b.owner ?? '';

/**
 * The type a battler can Terastallize into this turn, or null: the terastallization battle feature is on, it
 * hasn't Terastallized, it isn't wild, and its trainer hasn't Terastallized a Pokémon this battle (once per
 * trainer: a side with several trainers has one each).
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @returns {string|null}
 */
export function teraOption(battle, b) {
  if (!battle.features.terastallization || b.teraType || !b.ownTeraType || b.side.wild) return null;
  return b.side.teraUsed.has(teraKey(b)) ? null : b.ownTeraType;
}

/**
 * A battler Terastallizes into its Tera type (a fight command with `terastallize`). TurnStartPhase queues these
 * after switches, items and running and before any move, fastest first (Showdown's `terastallize` action).
 * A battler that has left the field or fainted by then doesn't.
 */
export default class TerastallizePhase extends Phase {
  static key = 'Terastallize';

  /** @param {import('../field/Battler.js').default} battler */
  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const b = this.battler;
    if (!b.isActive() || b.isFainted()) return;
    const type = teraOption(battle, b);
    if (!type) return;
    b.side.teraUsed.add(teraKey(b));
    battle.ctx.terastallize(viewOf(b), type);
  }
}
