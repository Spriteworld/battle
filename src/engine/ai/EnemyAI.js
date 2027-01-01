import { choosableTargets } from '../moves/targeting.js';
import { selectableMoves } from '../moves/restrictions.js';
import { slotOfIndex } from '../field/BattleField.js';
import { resolveAi } from './presets.js';
import { scoreMoves } from './moveScoring.js';
import { switchCommand, chooseReplacement } from './switching.js';
import { trainerItemCommand } from './trainerItems.js';
import { teraOption } from '../phases/TerastallizePhase.js';

/**
 * AI command selection (docs/AI.md). The battler's AI is a preset with flags (ai/presets.js): `random` keeps
 * the random AI (a random usable move at a random foe); the others score each move (ai/moveScoring.js) and pick
 * by the preset's rule. With the `switching` flag a trainer's Pokémon may switch out first (ai/switching.js); with
 * `items` its trainer may use an item next (ai/trainerItems.js).
 * Every roll uses the `ai` rng stream, so AI changes never shift battle rolls.
 */

const DEFAULT_AI = resolveAi('random');
const WILD_AI = resolveAi('wild');

/**
 * The AI that plays a battler: its side's (enemy), or its slot's trainer's (player-side AI slots).
 * @param {import('../field/Battler.js').default} battler
 * @returns {import('./presets.js').AiSpec}
 */
export function aiFor(battler) {
  if (battler.wild && !battler.side.wild) return WILD_AI; // beside a trainer (enemy.wildPartner)
  return aiForSlot(battler.side, slotOfIndex(battler.battlerIndex));
}

/**
 * The AI that plays a side's slot.
 * @param {import('../field/BattleSide.js').default} side
 * @param {number} slot
 * @returns {import('./presets.js').AiSpec}
 */
export function aiForSlot(side, slot) {
  if (side.trainers) return side.trainerOf(slot)?.aiSpec ?? DEFAULT_AI;
  return side.aiSpec ?? DEFAULT_AI;
}

/**
 * The Pokémon the AI sends into an empty slot (after a faint or Baton Pass): ai/switching.js chooseReplacement.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/BattleSide.js').default} side
 * @param {number} slot
 * @param {Set<number>} [taken] - Party indexes already going into other slots
 * @returns {object|null}
 */
export function aiReplacement(battle, side, slot, taken) {
  return chooseReplacement(battle, side, slot, aiForSlot(side, slot), taken);
}

/**
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} battler
 * @param {{fightOnly?:boolean}} [opts] - fightOnly: no switch or item (a boss's extra actions)
 * @returns {object} command
 */
export function chooseCommand(battle, battler, { fightOnly = false } = {}) {
  const slot = slotOfIndex(battler.battlerIndex);
  const ai = aiFor(battler);
  if (!fightOnly) {
    const command = switchCommand(battle, battler, ai, slot) ?? trainerItemCommand(battle, battler, ai, slot);
    if (command) return command;
  }
  const command = fightCommand(battle, battler, ai, slot);
  if (!fightOnly && aiTerastallizes(battle, battler)) command.terastallize = true;
  return command;
}

function fightCommand(battle, battler, ai, slot) {
  const usable = selectableMoves(battle, battler);
  if (usable.length === 0) return { type: 'fight', slot, moveIndex: -1 };
  if (ai.pick === 'random') return randomCommand(battle, battler, slot, usable);

  const scored = scoreMoves(battle, battler, ai, usable);
  const chosen = pickMove(battle, ai, scored);
  const command = { type: 'fight', slot, moveIndex: chosen.moveIndex };
  const target = pickTarget(battle, chosen.targets);
  if (target !== undefined) command.target = target;
  return command;
}

/**
 * Whether an AI-played battler Terastallizes as it attacks: when it can (teraOption) and it is its trainer's ace,
 * the last of its party (as trainers in Scarlet / Violet do), or the last of its party still standing.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} battler
 * @returns {boolean}
 */
export function aiTerastallizes(battle, battler) {
  if (!teraOption(battle, battler)) return false;
  const party = battler.side.party.filter(p => p.owner === battler.owner && !p.wild);
  return party[party.length - 1] === battler || party.every(p => p === battler || p.isFainted() || p.caught);
}

/** The random AI: a random usable move at a random foe (rng labels `aiMove`, `aiTarget`). */
function randomCommand(battle, battler, slot, usable) {
  const { m, i } = battle.rng.pick(usable.map(j => ({ m: battler.moves[j], i: j })), 'aiMove', 'ai');
  const targets = choosableTargets(battle.field, battler, m.def.target)
    .filter(t => battle.field.battler(t).side !== battler.side);
  const command = { type: 'fight', slot, moveIndex: i };
  if (targets.length) command.target = battle.rng.pick(targets, 'aiTarget', 'ai');
  return command;
}

/**
 * Pick from the scored moves by the preset's rule.
 * - smartRandom (PokeRogue SMART_RANDOM): best first; move on to the next with 3/8 each time.
 * - smart (PokeRogue SMART): move on only while the next score has the same sign and
 *   `int(100) < round(next / current × 50)`.
 * - deviation: the best, except with chance `deviation` (label `aiDeviation`) any usable move.
 * @param {import('../Battle.js').default} battle
 * @param {import('./presets.js').AiSpec} ai
 * @param {import('./moveScoring.js').ScoredMove[]} scored
 * @returns {import('./moveScoring.js').ScoredMove}
 */
export function pickMove(battle, ai, scored) {
  const rng = battle.rng;
  // Best first; equal scores keep move-slot order.
  const sorted = scored.map((s, k) => ({ s, k })).sort((a, b) => b.s.score - a.s.score || a.k - b.k).map(x => x.s);
  let r = 0;
  if (ai.pick === 'smartRandom') {
    while (r < sorted.length - 1 && rng.int(8, 'aiMove', 'ai') >= 5) r++;
  } else if (ai.pick === 'smart') {
    while (r < sorted.length - 1) {
      const cur = sorted[r].score;
      const next = sorted[r + 1].score;
      const ratio = cur === 0 ? (next === 0 ? 1 : -1) : next / cur;
      if (!(ratio >= 0) || rng.int(100, 'aiMove', 'ai') >= Math.round(ratio * 50)) break;
      r++;
    }
  } else if (ai.deviation > 0 && rng.chance(Math.round(ai.deviation * 100), 100, 'aiDeviation', 'ai')) {
    return rng.pick(scored, 'aiMove', 'ai');
  }
  return sorted[r];
}

/**
 * PokeRogue's target choice: shift the scores so the lowest is at least 1, drop those under half the best, then
 * pick by weight (label `aiTarget`). Undefined when the command names no target.
 * @param {import('../Battle.js').default} battle
 * @param {Array<{index:number, score:number}>} targets - Best first
 * @returns {number|undefined}
 */
export function pickTarget(battle, targets) {
  if (!targets.length) return undefined;
  if (targets.length === 1) return targets[0].index;
  const weights = targets.map(t => t.score);
  const lowest = weights[weights.length - 1];
  if (lowest < 1) for (let i = 0; i < weights.length; i++) weights[i] += Math.abs(lowest - 1);
  const cut = weights.findIndex(w => w < weights[0] / 2);
  const kept = cut > -1 ? weights.slice(0, cut) : weights;
  if (kept.length === 1) return targets[0].index;
  const total = Math.ceil(kept.reduce((a, w) => a + w, 0));
  const roll = battle.rng.int(total, 'aiTarget', 'ai');
  let acc = 0;
  for (let i = 0; i < kept.length; i++) {
    acc += kept[i];
    if (roll < acc) return targets[i].index;
  }
  return targets[kept.length - 1].index;
}
