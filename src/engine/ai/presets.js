import BattleError from '../core/BattleError.js';

/**
 * AI presets and flags (docs/AI.md).
 *
 * A preset says how a move is picked from the scored list and which behaviours (flags) are on:
 * - `random`: any usable move at a random foe (the M2 AI, the default).
 * - `smartRandom`: PokeRogue SMART_RANDOM: walk the moves best first, stopping on each with 5/8.
 * - `smart`: PokeRogue SMART: move on to the next move only when its score is close to this one's.
 * - `deviation`: the trainer-class ladder: the best move, except with chance `deviation` a random usable move.
 *
 * The trainer classes are the game's `use-ai` values (character `src/data/aiTypes.js`). The ladder's
 * deviations (gen_1 0.5, trainer 0.3, gym_leader 0.1, elite_four / champions 0) are the game's; gen_2 and
 * gen_3 … gen_8 are ours.
 */

/** Behaviours a preset or `aiFlags` can switch on. */
export const AI_FLAGS = Object.freeze([
  // A move that would fail or do nothing scores as bad (immunities, status on a statused foe, maxed stats …).
  'checkBadMove',
  // A move that KOs at its lowest roll gets a large bonus.
  'tryToFaint',
  // Switch to a better matchup (trainer battles), and pick replacements by matchup.
  'switching',
  // Use the trainer's items (enemy.items) by pokeemerald ShouldUseItem's rules.
  'items',
  // Gen 1 trainer AI type check (pokered AIGetTypeEffectiveness: the first matching chart row).
  'typeBug',
  // PokeRogue boss trainers: switch at 2× the active Pokémon's matchup instead of 3×.
  'boss',
]);

const TRAINER = ['checkBadMove', 'switching', 'items'];
const STRONG = [...TRAINER, 'tryToFaint', 'boss'];

/** Preset name → `{ pick, deviation?, flags }`. */
export const AI_PRESETS = Object.freeze({
  random: { pick: 'random', flags: [] },
  smartRandom: { pick: 'smartRandom', flags: ['checkBadMove'] },
  smart: { pick: 'smart', flags: TRAINER },
  wild: { pick: 'random', flags: [] },
  gen_1: { pick: 'deviation', deviation: 0.5, flags: ['checkBadMove', 'items', 'typeBug'] },
  gen_2: { pick: 'deviation', deviation: 0.4, flags: ['checkBadMove', 'items'] },
  gen_3: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gen_4: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gen_5: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gen_6: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gen_7: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gen_8: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  trainer: { pick: 'deviation', deviation: 0.3, flags: TRAINER },
  gym_leader: { pick: 'deviation', deviation: 0.1, flags: STRONG },
  elite_four: { pick: 'deviation', deviation: 0, flags: STRONG },
  champions: { pick: 'deviation', deviation: 0, flags: STRONG },
});

/**
 * @typedef {object} AiSpec
 * @property {string} preset
 * @property {'random'|'smartRandom'|'smart'|'deviation'} pick
 * @property {number} deviation
 * @property {ReadonlySet<string>} flags
 */

/**
 * A preset with its flags changed: each `aiFlags` entry adds a flag, or with a leading `-` removes it.
 * @param {string} [preset='random']
 * @param {string[]} [aiFlags=[]]
 * @param {string} [where='enemy'] - For error messages
 * @returns {AiSpec}
 */
export function resolveAi(preset = 'random', aiFlags = [], where = 'enemy') {
  const base = AI_PRESETS[preset];
  if (!base) throw new BattleError(`${where}.ai: unknown AI "${preset}" (${Object.keys(AI_PRESETS).join(', ')})`);
  if (!Array.isArray(aiFlags)) throw new BattleError(`${where}.aiFlags must be a list`);
  const flags = new Set(base.flags);
  for (const f of aiFlags) {
    const off = typeof f === 'string' && f.startsWith('-');
    const name = off ? f.slice(1) : f;
    if (!AI_FLAGS.includes(name)) throw new BattleError(`${where}.aiFlags: unknown flag "${f}" (${AI_FLAGS.join(', ')})`);
    if (off) flags.delete(name);
    else flags.add(name);
  }
  return Object.freeze({ preset, pick: base.pick, deviation: base.deviation ?? 0, flags: Object.freeze(flags) });
}
