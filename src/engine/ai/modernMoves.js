import { FIELD_CONDITION, SIDE_CONDITION, STATUS, VOLATILE } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import ReviveChoicePhase from '../phases/ReviveChoicePhase.js';

/**
 * What the Gen 4+ moves are worth to the AI, by effect, where moveScoring.js can't read it off the move's attrs.
 * Each entry gets `{ battle, ctx, user, target, def, foe, foeSide, ownSide }` and returns the move's worth on
 * moveScoring.js's scale, or null when the move would fail or do nothing.
 */

const S = SIDE_CONDITION;
const F = FIELD_CONDITION;
const hurt = b => 1 - b.hp / b.maxHp;
const raised = b => Object.values(b.stages).reduce((t, v) => t + Math.max(0, v), 0);
const lowered = b => Object.values(b.stages).reduce((t, v) => t + Math.max(0, -v), 0);
const speed = (ctx, b) => ctx.speedOf(viewOf(b));

/** A hazard on the foe's side: worth more the more Pokémon are left to come in. */
const hazard = (condition, layers = 1, perMon = 8) => ({ foeSide }) => {
  const waiting = foeSide.benchable().length;
  if (!waiting || (foeSide.conditions[condition]?.layers ?? (foeSide.conditions[condition] ? 1 : 0)) >= layers) return null;
  return perMon * waiting + 5;
};
const ownSideCondition = (condition, worth) => ({ ownSide }) => (ownSide.conditions[condition] ? null : worth);
const onFoe = (tag, worth) => ({ target }) => (target.hasTag(tag) ? null : worth);
const onUser = (tag, worth) => ({ user }) => (user.hasTag(tag) ? null : worth);
const heals = (share, who = 'user') => o => (hurt(o[who]) <= 0 || o[who].hasTag(VOLATILE.HEAL_BLOCK) ? null
  : 100 * Math.min(hurt(o[who]), share) * (o[who].hp < o[who].maxHp / 2 ? 1.5 : 1));
/** A terrain: worth it when it isn't up, more with a move of its type. */
const terrain = (condition, type) => ({ ctx, user }) => (ctx.fieldTerrain === condition ? null
  : 12 + (type && user.moves.some(m => m.def.type === type && m.def.power) ? 12 : 0));
const shield = ({ user }) => (['PROTECT', 'KINGS_SHIELD', 'SPIKY_SHIELD', 'BANEFUL_BUNKER', 'OBSTRUCT', 'SILK_TRAP', 'BURNING_BULWARK', 'ENDURE']
  .includes(user.moves.find(m => m.id === user.summon.lastMoveId)?.def.effect) ? null : 10);
const spreadGuard = ({ battle }) => (battle.field.activeBattlers().length > 2 ? 10 : null);

const STATUS_VALUE = {
  STEALTH_ROCK: hazard(S.STEALTH_ROCK, 1, 10),
  STICKY_WEB: hazard(S.STICKY_WEB),
  TOXIC_SPIKES: hazard(S.TOXIC_SPIKES, 2),
  TAILWIND: ({ ctx, user, foe, ownSide }) => (ownSide.conditions[S.TAILWIND] ? null
    : foe && speed(ctx, user) < speed(ctx, foe) ? 30 : 8),
  LUCKY_CHANT: ownSideCondition(S.LUCKY_CHANT, 6),
  AURORA_VEIL: ({ battle, ownSide }) => (ownSide.conditions[S.AURORA_VEIL] || !['HAIL', 'SNOW'].includes(battle.field.weather) ? null : 35),
  // Defog and Court Change: how much better the user's side would be off.
  DEFOG: ({ ownSide, foeSide }) => {
    const gain = 12 * [S.SPIKES, S.STEALTH_ROCK, S.TOXIC_SPIKES, S.STICKY_WEB].filter(c => ownSide.conditions[c]).length
      + 12 * [S.REFLECT, S.LIGHT_SCREEN, S.AURORA_VEIL].filter(c => foeSide.conditions[c]).length;
    return gain || null;
  },
  COURT_CHANGE: ({ ownSide, foeSide }) => {
    const tally = side => [S.SPIKES, S.STEALTH_ROCK, S.TOXIC_SPIKES, S.STICKY_WEB].filter(c => side.conditions[c]).length
      - [S.REFLECT, S.LIGHT_SCREEN, S.AURORA_VEIL, S.TAILWIND].filter(c => side.conditions[c]).length;
    const gain = 12 * (tally(ownSide) - tally(foeSide));
    return gain > 0 ? gain : null;
  },
  // Trick Room again would end it: good only for the slower side.
  TRICK_ROOM: ({ battle, ctx, user, foe }) => {
    if (!foe) return null;
    const slower = speed(ctx, user) < speed(ctx, foe);
    return slower !== !!battle.field.conditions[F.TRICK_ROOM] ? 30 : null;
  },
  MAGIC_ROOM: ({ battle, foe }) => (!battle.field.conditions[F.MAGIC_ROOM] && foe?.item ? 10 : null),
  WONDER_ROOM: ({ battle }) => (battle.field.conditions[F.WONDER_ROOM] ? null : 6),
  GRAVITY: ({ battle }) => (battle.field.conditions[F.GRAVITY] ? null : 10),
  FAIRY_LOCK: ({ battle }) => (battle.field.conditions[F.FAIRY_LOCK] ? null : 5),
  ELECTRIC_TERRAIN: terrain(F.ELECTRIC_TERRAIN, 'ELECTRIC'),
  GRASSY_TERRAIN: terrain(F.GRASSY_TERRAIN, 'GRASS'),
  MISTY_TERRAIN: terrain(F.MISTY_TERRAIN, null),
  PSYCHIC_TERRAIN: terrain(F.PSYCHIC_TERRAIN, 'PSYCHIC'),
  HAPPY_HOUR: () => null,

  KINGS_SHIELD: shield, SPIKY_SHIELD: shield, BANEFUL_BUNKER: shield, OBSTRUCT: shield, SILK_TRAP: shield, BURNING_BULWARK: shield,
  WIDE_GUARD: spreadGuard, QUICK_GUARD: spreadGuard, CRAFTY_SHIELD: spreadGuard,
  ALLY_SWITCH: spreadGuard, AFTER_YOU: () => null, QUASH: spreadGuard,

  ROOST: heals(0.5), SHORE_UP: heals(0.5), LIFE_DEW: heals(0.25),
  JUNGLE_HEALING: o => heals(0.25)(o) ?? (o.user.status ? 20 : null),
  LUNAR_BLESSING: o => heals(0.25)(o) ?? (o.user.status ? 20 : null),
  // Aimed at a foe these would only help it.
  HEAL_PULSE: o => (o.target.side === o.user.side && o.target !== o.user ? heals(0.5, 'target')(o) : null),
  FLORAL_HEALING: o => (o.target.side === o.user.side && o.target !== o.user ? heals(0.5, 'target')(o) : null),
  PURIFY: o => (o.target.side !== o.user.side || !o.target.status ? null : 15 + (heals(0.5)(o) ?? 0)),
  HEALING_WISH: ({ user, ownSide }) => (ownSide.benchable().length && user.hp < user.maxHp / 4 ? 25 : null),
  LUNAR_DANCE: ({ user, ownSide }) => (ownSide.benchable().length && user.hp < user.maxHp / 4 ? 25 : null),
  STRENGTH_SAP: o => (o.target.stages.attack <= -6 ? null : 15 + (heals(0.5)(o) ?? 0)),
  AQUA_RING: onUser(VOLATILE.AQUA_RING, 18),
  MAGNET_RISE: ({ user, foe }) => (!user.hasTag(VOLATILE.MAGNET_RISE) && foe?.types.includes('GROUND') ? 25 : null),

  PSYCHO_SHIFT: ({ user, target }) => (user.status && !target.status ? 45 : null),
  TELEKINESIS: onFoe(VOLATILE.TELEKINESIS, 6),
  EMBARGO: ({ target }) => (target.hasTag(VOLATILE.EMBARGO) || !target.item ? null : 8),
  HEAL_BLOCK: onFoe(VOLATILE.HEAL_BLOCK, 8),
  LASER_FOCUS: onUser(VOLATILE.LASER_FOCUS, 15),
  OCTOLOCK: onFoe(VOLATILE.OCTOLOCK, 25),
  GASTRO_ACID: ({ target }) => (target.abilitySuppressed ? null : 12),
  TOPSY_TURVY: ({ target }) => (raised(target) > lowered(target) ? 12 * (raised(target) - lowered(target)) : null),
  HEART_SWAP: o => swapWorth(o, null),
  POWER_SWAP: o => swapWorth(o, ['attack', 'spAttack']),
  GUARD_SWAP: o => swapWorth(o, ['defense', 'spDefense']),
  SPEED_SWAP: ({ ctx, user, target }) => (speed(ctx, user) < speed(ctx, target) ? 20 : null),
  ENTRAINMENT: () => 5, WORRY_SEED: () => 8, SIMPLE_BEAM: () => 5,
  VENOM_DRENCH: ({ target }) => ([STATUS.POISON, STATUS.TOXIC].includes(target.status) ? 25 : null),
  ACUPRESSURE: ({ user }) => (raised(user) >= 12 ? null : 18),
  // An ally's move to repeat, or its turn to give up, takes more planning than the AI does.
  INSTRUCT: () => null, BESTOW: () => null, TEATIME: () => null, ION_DELUGE: () => null, ELECTRIFY: () => null,
  STUFF_CHEEKS: ({ user }) => (/_berry$/.test(user.item ?? '') && user.stages.defense < 6 ? 16 : null),
  MAGNETIC_FLUX: ({ user }) => (user.hasAbility('PLUS') || user.hasAbility('MINUS') ? 16 : null),
  GEAR_UP: ({ user }) => (user.hasAbility('PLUS') || user.hasAbility('MINUS') ? 20 : null),
  ROTOTILLER: ({ user }) => (user.types.includes('GRASS') ? 20 : null),
  FLOWER_SHIELD: ({ user, target }) => (target === user && user.types.includes('GRASS') ? 8 : null),

  // Gen 9.
  SNOWSCAPE: ({ battle, user }) => (battle.field.weather === 'SNOW' ? null : user.types.includes('ICE') ? 25 : 8),
  CHILLY_RECEPTION: ({ battle, ownSide }) => (battle.field.weather !== 'SNOW' || ownSide.benchable().length ? 12 : null),
  TAKE_HEART: ({ user }) => (user.status ? 35 : user.stages.spAttack < 6 || user.stages.spDefense < 6 ? 22 : null),
  FILLET_AWAY: ({ user }) => (user.hp > user.maxHp * 0.7 && raised(user) < 4 ? 30 : user.hp * 2 > user.maxHp ? 4 : null),
  TIDY_UP: ({ user, ownSide }) => 20 - 3 * raised(user)
    + 12 * [S.SPIKES, S.STEALTH_ROCK, S.TOXIC_SPIKES, S.STICKY_WEB].filter(c => ownSide.conditions[c]).length,
  SPICY_EXTRACT: ({ target }) => (target.stages.defense > -6 ? 8 : null),
  SHED_TAIL: ({ user, ownSide }) => (ownSide.benchable().length && user.hp * 2 > user.maxHp + 1 && !user.hasTag(VOLATILE.SUBSTITUTE) ? 25 : null),
  REVIVAL_BLESSING: ({ user }) => (ReviveChoicePhase.candidates(user).length ? 60 : null),
  DRAGON_CHEER: ({ user, target }) => (target !== user && target.side === user.side
    && !target.hasTag(VOLATILE.DRAGON_CHEER) && !target.hasTag(VOLATILE.FOCUS_ENERGY) ? 15 : null),
  DOODLE: () => 5,
};

/** The worth of having the target's stages (all, or `stats`) in place of the user's. */
function swapWorth({ user, target }, stats) {
  const sum = b => (stats ?? Object.keys(b.stages)).reduce((t, s) => t + (b.stages[s] ?? 0), 0);
  const gain = sum(target) - sum(user);
  return gain > 0 ? 10 * gain : null;
}

/** Damaging moves that fail outright unless something is true. */
const DAMAGE_WORKS = {
  FIRST_TURN_ONLY: ({ user }) => user.summon.firstTurn > 0,
  BURN_UP: ({ user }) => user.types.includes('FIRE'),
  DOUBLE_SHOCK: ({ user }) => user.types.includes('ELECTRIC'),
  STEEL_ROLLER: ({ ctx }) => !!ctx.fieldTerrain,
  POLTERGEIST: ({ target }) => !!target.item,
  FLING: ({ user }) => !!user.item,
  LAST_RESORT: ({ user }) => user.moves.length > 1
    && user.moves.every(m => m.def.effect === 'LAST_RESORT' || user.summon.usedMoveIds.includes(m.id)),
  SYNCHRONOISE: ({ user, target }) => target.types.some(t => user.types.includes(t)),
  SHELL_TRAP: ({ foe }) => !!foe,
};

/**
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {object} def
 * @param {import('../field/Battler.js').default} target
 * @returns {{value: number, fails: boolean}|null} null when moveScoring.js reads the move itself
 */
export function modernMoveValue(battle, user, def, target) {
  const foe = battle.field.opponentsOf(user).find(b => !b.isFainted()) ?? null;
  const o = { battle, ctx: battle.ctx, user, target, def, foe, ownSide: user.side, foeSide: battle.field.sides[1 - user.side.index] };
  if (def.category !== 'STATUS') {
    const works = DAMAGE_WORKS[def.effect];
    return works && !works(o) ? { value: 0, fails: true } : null;
  }
  const worth = STATUS_VALUE[def.effect];
  if (!worth) return null;
  const value = worth(o);
  return { value: value ?? 0, fails: value === null };
}
