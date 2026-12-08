import { Mechanics, Abilities, SIDE_CONDITION, VOLATILE, escapeBlocker } from '@spriteworld/pokemon-data';

/**
 * AI switching (docs/AI.md), PokeRogue's matchup switch (enemy-command-phase.ts, Pokemon.getMatchupScore,
 * Trainer.getPartyMemberMatchupScores):
 * - Each Pokémon gets a matchup score against each foe on the field: `(atkScore + defScore) × hpDiffRatio`.
 * - An AI with the `switching` flag switches when its best benched Pokémon's score, times the switch dampener,
 *   is at least 3× (2× with `boss`) the active one's. It never switches when it is wild, trapped or binding.
 * - The same score picks the replacement for a fainted Pokémon. Without the flag, the first benched one goes in.
 * Ties between benched Pokémon are broken with the `ai` stream (label `aiSwitch`).
 * Differences from PokeRogue: no legendary halving, and Spikes cut a grounded Pokémon's score by the share of HP
 * they would take.
 */

/** Variable-type moves get no STAB in the attack score (their type is worked out in battle). */
const VARIABLE_TYPE = new Set(['HIDDEN_POWER', 'WEATHER_BALL']);

const alive = b => b && !b.isFainted();
const levitates = b => b.hasAbility('LEVITATE');

/**
 * How well `mon` fares against `foe` (PokeRogue getMatchupScore): about 0–16.
 * - defScore: 1 / the effectiveness of each of the foe's types on `mon` (each at most ×4 counted).
 * - atkScore: the average effectiveness of `mon`'s damaging moves with PP on the foe, STAB ×1.5.
 * - hpDiffRatio: `mon`'s HP share plus the foe's missing share; ×1.25 when `mon` is faster; a dying active
 *   Pokémon (≤ 1/5 HP) counts as a sacrifice when it is faster or still hits hard.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} mon - Active or benched
 * @param {import('../field/Battler.js').default} foe - Active
 * @returns {number}
 */
export function matchupScore(battle, mon, foe) {
  const rules = battle.rules;
  const field = { weather: battle.ctx.weather };
  const active = mon.isActive();
  const outspeed = (active ? mon.effectiveSpeed(field) : mon.stats.speed) >= foe.effectiveSpeed(field);

  let defScore = 1;
  for (const type of new Set(foe.types)) {
    const eff = type === 'GROUND' && levitates(mon) ? 0 : Mechanics.getTypeEffectiveness(type, mon.types, rules);
    defScore /= Math.max(eff, 0.25);
  }

  let atkScore = 0;
  let count = 0;
  for (const m of mon.moves) {
    const def = m.def;
    if (!def || def.category === 'STATUS' || m.pp <= 0) continue;
    let eff = Mechanics.getTypeEffectiveness(def.type, foe.types, rules);
    if (def.type === 'GROUND' && levitates(foe)) eff = 0;
    if (Abilities.abilityBlocks(foe.abilityKeys, { moveType: def.type, damaging: true, holderStatus: foe.status }, rules)) eff = 0;
    if (mon.types.includes(def.type) && !VARIABLE_TYPE.has(def.effect)) eff *= 1.5;
    atkScore += eff;
    count++;
  }
  atkScore /= count || 1;

  const hpRatio = mon.hp / mon.maxHp;
  const foeHpRatio = foe.hp / foe.maxHp;
  let hpDiffRatio = hpRatio + (1 - foeHpRatio);
  if (hpRatio <= 0.2 && active) {
    const badMatchup = atkScore < 1.5 && defScore < 1.5;
    if (!outspeed && badMatchup) hpDiffRatio *= 0.85;
    else hpDiffRatio = 1 - hpRatio + (outspeed ? 0.2 : 0.1);
  } else if (outspeed) {
    hpDiffRatio *= 1.25;
  } else if (hpRatio > 0.2 && hpRatio <= 0.4) {
    hpDiffRatio *= 0.5;
  }
  return (atkScore + defScore) * Math.min(hpDiffRatio, 1);
}

/** The foes standing against a side. */
function foesOf(battle, side) {
  return battle.field.sides[1 - side.index].activeBattlers().filter(alive);
}

/**
 * A Pokémon's average matchup score against the foes on the field (0 with none). A benched Pokémon's score is cut
 * by the Spikes it would take on the way in.
 * @returns {number}
 */
export function averageMatchup(battle, mon, foes) {
  if (!foes.length) return 0;
  let score = foes.reduce((sum, foe) => sum + matchupScore(battle, mon, foe), 0) / foes.length;
  if (!mon.isActive()) score *= 1 - spikesShare(battle, mon);
  return score;
}

/** The share of its max HP Spikes on its side would take from `mon` coming in (Battle.entryHazards). */
function spikesShare(battle, mon) {
  const spikes = mon.side.conditions[SIDE_CONDITION.SPIKES];
  if (!spikes || mon.types.includes('FLYING') || levitates(mon)) return 0;
  return Mechanics.feature(battle.rules, 'useModernSpikes') ? [1 / 8, 1 / 6, 1 / 4][Math.min(3, spikes.layers ?? 1) - 1] : 1 / 8;
}

/**
 * The benched Pokémon that can go into `slot`, minus any another command already sends in, with their scores,
 * best first (equal scores keep party order).
 * @returns {Array<{mon:object, score:number}>}
 */
function rankedBench(battle, side, slot, taken) {
  const foes = foesOf(battle, side);
  return side.benchable(slot)
    .filter(b => !taken.has(b.partyIndex))
    .map((mon, k) => ({ mon, k, score: averageMatchup(battle, mon, foes) }))
    .sort((a, b) => b.score - a.score || a.k - b.k);
}

/** The best of a ranked bench; equal best scores are broken with the `aiSwitch` roll. */
function pickBest(battle, ranked) {
  const best = ranked.filter(r => r.score === ranked[0].score);
  return (best.length > 1 ? battle.rng.pick(best, 'aiSwitch', 'ai') : best[0]).mon;
}

/** Party indexes that switch commands already chosen this turn send in on a side. */
function switchingIn(battle, side) {
  const out = new Set();
  for (const c of battle.commands.values()) {
    if (c.type === 'switch' && battle.field.battler(c.battlerIndex)?.side === side) out.add(c.partyIndex);
  }
  return out;
}

/** Why a battler can't switch out now: wild, trapped, binding (Gen 1), or none to send in. */
function cannotSwitch(battle, b) {
  if (b.side.wild) return true;
  if (b.generation === 1 && b.hasTag(VOLATILE.BINDING)) return true;
  return escapeBlocker(battle.ctx, battle.ctx.view(b), { switching: true }) !== null;
}

/**
 * The switch dampener (PokeRogue `enemySwitchCounter`): after n switches in a row the best score counts
 * `1 − 0.1^(1/n)`; each turn the side doesn't switch takes one off n.
 */
function dampener(side) {
  const n = side.aiSwitches ?? 0;
  return 1 - (n ? 0.1 ** (1 / n) : 0);
}

/**
 * A switch command when the battler's AI would switch it out, or null. Counts the side's switch dampener up on a
 * switch and down otherwise.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @param {import('./presets.js').AiSpec} ai
 * @param {number} slot
 * @returns {{type:'switch', slot:number, partyIndex:number}|null}
 */
export function switchCommand(battle, b, ai, slot) {
  if (!ai.flags.has('switching') || cannotSwitch(battle, b)) return null;
  const side = b.side;
  const ranked = rankedBench(battle, side, slot, switchingIn(battle, side));
  if (!ranked.length) return null;
  const current = averageMatchup(battle, b, foesOf(battle, side));
  if (ranked[0].score * dampener(side) >= current * (ai.flags.has('boss') ? 2 : 3)) {
    side.aiSwitches = (side.aiSwitches ?? 0) + 1;
    return { type: 'switch', slot, partyIndex: pickBest(battle, ranked).partyIndex };
  }
  side.aiSwitches = Math.max((side.aiSwitches ?? 0) - 1, 0);
  return null;
}

/**
 * The Pokémon the AI sends into an empty slot (a faint, Baton Pass): with the `switching` flag the best matchup,
 * otherwise the first benched one. Null when there is none.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/BattleSide.js').default} side
 * @param {number} slot
 * @param {import('./presets.js').AiSpec} ai
 * @param {Set<number>} [taken] - Party indexes already going into other slots
 * @returns {object|null} the benched Battler
 */
export function chooseReplacement(battle, side, slot, ai, taken = new Set()) {
  if (!ai.flags.has('switching')) return side.benchable(slot).find(b => !taken.has(b.partyIndex)) ?? null;
  const ranked = rankedBench(battle, side, slot, taken);
  return ranked.length ? pickBest(battle, ranked) : null;
}
