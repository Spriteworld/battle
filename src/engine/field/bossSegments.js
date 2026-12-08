import { Mechanics } from '@spriteworld/pokemon-data';
import BattleError from '../core/BattleError.js';

/**
 * Boss HP segments (PokeRogue's boss health bars; an extra). The rules are data's
 * (`Mechanics.bossSegmentDamage` and friends, see data/src/mechanics/bossSegments.js); this file
 * keeps the per-battler state and hooks it into BattleContext.damage.
 *
 * - On in the `boss` and `raid` formats, and in any format with `options.extras.bossSegments`.
 * - A Pokémon is a boss when its spec has `boss: N` or `boss: { segments: N, actionsPerTurn? }` with N ≥ 2.
 * - `battler.boss` is `{ segments, segmentIndex, actionsPerTurn }` (index = shields left), or null.
 * - `actionsPerTurn` (default: the ruleset's `boss.actionsPerTurn`, 1 unless a world sets it): an AI-controlled boss picks that many fight commands a turn
 *   (EnemyCommandPhase), each a MovePhase in turn order.
 */

/** Formats where boss segments are on without the extra. */
export const BOSS_FORMATS = new Set(['boss', 'raid']);

/**
 * Damage that ignores the segments (PokeRogue's `ignoreSegments`): the user's own HP costs and
 * recoil, weather, Curse, Pain Split, Perish Song and Destiny Bond. Shields it passes still break.
 */
export const UNCLAMPED_CAUSES = new Set([
  'recoil', 'crash', 'explosion', 'memento', 'substitute', 'bellyDrum',
  'weather', 'curse', 'painSplit', 'perishSong', 'destinyBond',
]);

/**
 * Whether the battle uses boss segments.
 * @param {{format:string, options:{extras?:{bossSegments?:boolean}}}} config - A normalised BattleConfig
 */
export function bossSegmentsOn(config) {
  return BOSS_FORMATS.has(config.format) || config.options?.extras?.bossSegments === true;
}

/**
 * The segment count a spec asks for: 0 when it isn't a boss.
 * @param {object} spec
 * @returns {number}
 */
export function specSegments(spec) {
  const raw = spec?.boss;
  if (raw == null || raw === false) return 0;
  const n = typeof raw === 'object' ? raw.segments : raw;
  if (!Number.isInteger(n) || n < 0) throw new BattleError(`boss.segments must be a whole number, got ${JSON.stringify(n)}`);
  return n >= 2 ? n : 0;
}

/**
 * The actions a turn a spec's boss gets: its own `boss.actionsPerTurn`, else the ruleset's default.
 * @param {object} spec
 * @param {number} [fallback=1] - the ruleset's `boss.actionsPerTurn`
 * @returns {number}
 */
export function specActionsPerTurn(spec, fallback = 1) {
  const n = typeof spec?.boss === 'object' && spec.boss ? spec.boss.actionsPerTurn ?? fallback : fallback;
  if (!Number.isInteger(n) || n < 1) throw new BattleError(`boss.actionsPerTurn must be a whole number of 1 or more, got ${JSON.stringify(n)}`);
  return n;
}

/**
 * Give every boss in the battle its segments (Battle constructor).
 * @param {import('../Battle.js').default} battle
 */
export function initBossSegments(battle) {
  const on = bossSegmentsOn(battle.config);
  for (const side of battle.field.sides) {
    for (const b of side.party) {
      const segments = on ? Math.min(specSegments(b.spec), b.maxHp) : 0;
      b.boss = segments >= 2
        ? {
          segments,
          segmentIndex: Mechanics.bossSegmentIndexAt(b.hp, b.maxHp, segments, battle.rules),
          actionsPerTurn: specActionsPerTurn(b.spec, battle.config.ruleset.boss.actionsPerTurn),
        }
        : null;
    }
  }
}

/**
 * The damage a hit on a boss deals after the segment clamp.
 * @param {import('./Battler.js').default} b
 * @param {number} amount
 * @param {string} cause
 * @param {number|object} rules
 */
export function clampBossDamage(b, amount, cause, rules) {
  if (!b.boss || UNCLAMPED_CAUSES.has(cause)) return amount;
  return Mechanics.bossSegmentDamage({
    damage: Math.floor(amount), hp: b.hp, maxHp: b.maxHp, segments: b.boss.segments, segmentIndex: b.boss.segmentIndex,
  }, rules).damage;
}

/**
 * Break the shields the boss's HP has fallen past: one `boss:segment-break` each, then (for a
 * wild boss still standing) a BossBoostPhase for the stat boosts.
 * @param {import('../Battle.js').default} battle
 * @param {import('./Battler.js').default} b
 * @returns {number[]} the indexes the boss went down to, one per broken shield
 */
export function breakBossSegments(battle, b) {
  const boss = b.boss;
  if (!boss) return [];
  const now = Mechanics.bossSegmentIndexAt(b.hp, b.maxHp, boss.segments, battle.rules);
  const broken = [];
  while (boss.segmentIndex > now) {
    boss.segmentIndex--;
    broken.push(boss.segmentIndex);
    battle.emit('boss:segment-break', {
      battlerIndex: b.battlerIndex, segments: boss.segments, shieldsLeft: boss.segmentIndex,
    });
  }
  return broken;
}

/**
 * The stat changes a wild boss's broken shields give (PokeRogue handleBossSegmentCleared): for each
 * shield, a stat below +6 picked by weight (the boss's stats), +1 or +2 stages.
 * @param {import('../Battle.js').default} battle
 * @param {import('./Battler.js').default} b
 * @param {number[]} broken - Indexes after each break
 * @returns {Object.<string, number>} stat → stages
 */
export function bossBoosts(battle, b, broken) {
  const stats = battle.generation === 1
    ? ['attack', 'defense', 'spAttack', 'speed']
    : ['attack', 'defense', 'spAttack', 'spDefense', 'speed'];
  const changes = {};
  const rng = battle.rng.port('bossBoost');
  for (const index of broken) {
    const candidates = stats
      .filter(s => (b.stages[s] ?? 0) + (changes[s] ?? 0) < 6)
      .map(s => ({ stat: s, weight: b.stats[s] }));
    const stat = Mechanics.pickBossBoostStat(candidates, rng, battle.rules);
    if (!stat) break;
    changes[stat] = (changes[stat] ?? 0) + Mechanics.bossSegmentBoostStages(b.boss.segments, index, battle.rules);
  }
  return changes;
}
