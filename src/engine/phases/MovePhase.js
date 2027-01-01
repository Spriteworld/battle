import { lowHpLine } from '../field/trainerLines.js';
import {
  Mechanics, getMoveDef, applyMoveAttrs, hasFlag, MOVE_FLAG, MOVE_TARGET, STATUS, VOLATILE, PROTECT_STREAK, FIELD_CONDITION,
  passesSubstitute, substituteBlock,
} from '@spriteworld/data';
import { runAbility, cureCheck } from '../abilities/abilities.js';
import Phase from '../core/Phase.js';
import { resolveTargets, centerOfAttention, lightningRodTarget } from '../moves/targeting.js';
import { computeDamage, allyAbilities } from '../moves/damage.js';
import { hitSubstitute } from '../moves/substitute.js';
import { moveName } from '../text/messages.js';
import { viewOf } from '../field/BattlerView.js';
import { isImprisoned, tauntBlocks, effectBlock } from '../moves/restrictions.js';
import { moveEndItems, afterDamageItem, afterMoveItem, focusBand } from '../items/heldItems.js';
import { byFieldOrder } from '../field/BattleField.js';
import { guardBlocks } from '../moves/guards.js';

export const STRUGGLE_ID = 165;

/** Moves that hit a semi-invulnerable target, by SEMI_INVULNERABLE kind (pokeemerald gSemiInvulnerable checks). */
const HITS_SEMI_INVULNERABLE = {
  AIR: new Set([16, 239, 87, 327, 479, 542, 614]), // Gust, Twister, Thunder, Sky Uppercut, Smack Down, Hurricane, Thousand Arrows
  UNDERGROUND: new Set([89, 222, 90]), // Earthquake, Magnitude, Fissure
  UNDERWATER: new Set([57, 250]), // Surf, Whirlpool
};

/** Moves that deal double damage to a semi-invulnerable target of that kind. */
const DOUBLES_VS_SEMI_INVULNERABLE = {
  AIR: new Set([16, 239]),
  UNDERGROUND: new Set([89, 222]),
  UNDERWATER: new Set([57, 250]),
};

/** Moves that thaw the user when it is frozen (Gen 2+): Flame Wheel, Sacred Fire, Flare Blitz, Scald,
 * Fusion Flare, Steam Eruption, Burn Up, Pyro Ball, Scorching Sands, Hydro Steam, Matcha Gotcha. */
const THAW_USER_MOVES = new Set([172, 221, 394, 503, 558, 592, 682, 780, 815, 876, 902]);

/** Double against a Minimized target, and never miss it, from Gen 6 (beside Stomp and its kin): Body Slam,
 * Dragon Rush, Shadow Force, Heavy Slam, Heat Crash, Flying Press, Phantom Force, Supercell Slam. */
const HITS_MINIMIZED = new Set([34, 407, 467, 484, 535, 560, 566, 916]);
/** Texts for a move Heal Block, Gravity or Throat Chop stops as it is about to run. */
const BLOCKED_TEXT = { healBlock: 'cantUseHealBlock', gravity: 'cantUseGravity', throatChop: 'cantUseThroatChop' };
/** Moves Damp stops. */
const EXPLOSIONS = new Set(['EXPLOSION', 'MIND_BLOWN', 'MISTY_EXPLOSION']);

/** Effects that keep the Protect/Endure success streak going. */
const PROTECT_EFFECTS = new Set([
  'PROTECT', 'ENDURE', 'KINGS_SHIELD', 'SPIKY_SHIELD', 'BANEFUL_BUNKER', 'OBSTRUCT', 'WIDE_GUARD', 'QUICK_GUARD',
  'SILK_TRAP', 'BURNING_BULWARK',
]);

/** Tags that lock the user into repeating its last move. */
export const LOCK_TAGS = [
  VOLATILE.RECHARGING, VOLATILE.CHARGING, VOLATILE.RAMPAGE, VOLATILE.ROLLOUT, VOLATILE.UPROAR, VOLATILE.BIDE,
];

/** Tags whose later turns use no PP (pokeemerald STATUS2_MULTIPLETURNS skips ppreduce). */
const NO_PP_TAGS = [VOLATILE.CHARGING, VOLATILE.RAMPAGE, VOLATILE.ROLLOUT, VOLATILE.UPROAR];

/**
 * Tags a lost turn clears (the move's streak or lock ends). Uproar is not here: it ends at the
 * end of the turn with "calmed down" (EndTurnPhase, `turn.cancelled`).
 */
const CLEAR_ON_CANCEL = [
  VOLATILE.CHARGING, VOLATILE.SEMI_INVULNERABLE, VOLATILE.RAMPAGE, VOLATILE.ROLLOUT, VOLATILE.FURY_CUTTER, VOLATILE.BIDE,
  VOLATILE.BINDING,
];

/** Targets that mean "the user": a snatched move with one goes on the snatcher. */
const SELF_TARGETS = new Set([MOVE_TARGET.USER, MOVE_TARGET.USER_SIDE, MOVE_TARGET.USER_AND_ALLIES, MOVE_TARGET.PARTY]);

/** Counter / Mirror Coat / Metal Burst: which damage record they answer (picks their target). */
const COUNTER_KIND = { COUNTER: 'physical', MIRROR_COAT: 'special', METAL_BURST: 'last' };

/**
 * Physical or special for the damage records (Counter, Mirror Coat): by type in Gen 1–3
 * (pokeemerald IS_TYPE_PHYSICAL), by category from Gen 4.
 */
export function damageKind(move, moveType, rules) {
  return Mechanics.isPhysicalMove(move.category, moveType, rules) ? 'physical' : 'special';
}

/** Moves usable while asleep (Snore, Sleep Talk): "fast asleep" shows, then the move runs. */
const SLEEP_USABLE = new Set(['SNORE', 'SLEEP_TALK']);

/**
 * One battler uses one move.
 *
 * Order (pokeemerald battle_script_commands / battle_util AtkCanceller):
 * 0. Encore: an encored battler uses its encored move whatever it chose.
 * 1. Cancellers: sleep, freeze, recharge, flinch, Disable, Taunt, Imprison, confusion,
 *    full paralysis, infatuation. A lost turn clears the last-used move. Then Bide's later
 *    turns (store / unleash), and Focus Punch losing focus when the user was hit this turn.
 * 2. "X used Y!", PP (not while locked into a two-turn, rampage or Uproar move).
 * 3. `charge` attrs (two-turn moves stop here on turn 1).
 * 4. Per target: Protect, semi-invulnerable, `accuracy` attrs, hit roll, then either the
 *    status-move `hit` attrs or the damaging hit loop (`hits` → per hit `power` → `damage`
 *    → `hit`). A miss (or Protect) runs the `miss` attrs (crash damage).
 * 5. `afterMove` attrs (recoil, recharge, rampage, explosion).
 *
 * Every attr param object of one use shares `state` (per-use scratch, e.g. Magnitude's roll).
 */
export default class MovePhase extends Phase {
  static key = 'Move';

  /**
   * @param {import('../field/Battler.js').default} battler
   * @param {{moveIndex:number, target?:number}} command
   */
  constructor(battler, command) {
    super();
    this.battler = battler;
    this.command = command;
  }

  start(battle) {
    const user = this.battler;
    if (user.isFainted() || !user.isActive()) return;
    // A boss's extra action (actionsPerTurn) is lost with its turn, and while an earlier action
    // this turn locked it into a move (charging, recharging, rampage …).
    if (this.command.extra && (user.turn.cancelled || LOCK_TAGS.some(t => user.hasTag(t)))) return;
    user.turn.acted = true;
    const ctx = battle.ctx;
    const uv = viewOf(user);
    // Held in the air by Sky Drop: it can do nothing this turn.
    if (user.hasTag(VOLATILE.SKY_DROPPED)) {
      user.turn.cancelled = true;
      return;
    }
    ctx.removeTag(uv, VOLATILE.BEAK_BLAST, { silent: true });
    // pokeemerald CANCELLER_FLAGS: Destiny Bond and Grudge end when their user next tries to move.
    ctx.removeTag(uv, VOLATILE.DESTINY_BOND, { silent: true });
    ctx.removeTag(uv, VOLATILE.GRUDGE, { silent: true });
    ctx.removeTag(uv, VOLATILE.GLAIVE_RUSH, { silent: true });
    this.applyEncore(user);

    const struggle = this.command.moveIndex < 0;
    const slot = struggle ? null : user.moves[this.command.moveIndex];
    // A locked turn of a move another move called (Metronome → Solar Beam): the called move
    // goes on, while the last-used move stays the caller (pokeemerald gLockedMoves / gChosenMove).
    const continued = this.command.calledMoveId != null && LOCK_TAGS.some(t => user.hasTag(t));
    const move = struggle ? getMoveDef(STRUGGLE_ID, battle.rules)
      : continued ? getMoveDef(this.command.calledMoveId, battle.rules) : slot.def;
    const lastMoveId = continued ? slot.def.id : move.id;

    // Gen 3 Pursuit on a switching foe (BattleScript_PursuitDmgOnSwitchOut) skips the cancellers;
    // SwitchPhase already left out sleeping and frozen pursuers.
    const pursuit = this.command.pursuit && battle.generation >= 3;
    if (!pursuit && !this.canAct(battle, user, move)) {
      const held = user.getTag(VOLATILE.CHARGING)?.targetIndex;
      if (held != null) ctx.releaseSkyDrop(ctx.battler(held));
      for (const tag of CLEAR_ON_CANCEL) ctx.removeTag(uv, tag, { silent: true });
      user.summon.lastMoveFailed = true;
      user.summon.lastCommand = null;
      user.summon.lastMoveId = null;
      user.turn.cancelled = true;
      ctx.updateTag(uv, PROTECT_STREAK, null);
      return;
    }

    if (user.hasTag(VOLATILE.BIDE)) {
      this.bide(battle, user, move);
      lowHpLine(battle);
      return;
    }

    const binding = battle.generation === 1 ? user.getTag(VOLATILE.BINDING) : null;
    if (binding) {
      this.continueBinding(battle, user, move, binding);
      lowHpLine(battle);
      return;
    }

    // pokeemerald HandleAction_UseMove sets the target before the move's script runs, so PP (Pressure)
    // reads the target after Follow Me, Lightning Rod and retargeting.
    this.planned = continued ? null : this.planTargets(battle, user, move);
    const locked = NO_PP_TAGS.some(t => user.hasTag(t));
    // pokeemerald BattleScript_EffectFocusPunch: PP is used, but there is no "used" text.
    if (move.effect === 'FOCUS_PUNCH' && (user.turn.moveDamage.physical || user.turn.moveDamage.special)) {
      this.usePp(battle, slot, move);
      ctx.message('lostFocus', { pokemon: uv });
      user.summon.lastCommand = { ...this.command };
      user.summon.lastMoveId = move.id;
      return;
    }
    if (struggle) battle.message('noPpLeft', { user: battle.nameOf(user) });
    battle.message('usedMove', { user: battle.nameOf(user), move: moveName(move) });
    if (!locked) this.usePp(battle, slot, move);
    user.summon.lastCommand = { ...this.command };
    delete user.summon.lastCommand.extra;
    if (!continued) delete user.summon.lastCommand.calledMoveId;
    user.summon.lastMoveId = lastMoveId;
    if (!user.summon.usedMoveIds.includes(lastMoveId)) user.summon.usedMoveIds.push(lastMoveId);
    if (!PROTECT_EFFECTS.has(move.effect)) ctx.updateTag(uv, PROTECT_STREAK, null);

    this.lastHit = null;
    this.windsShown = false;
    this.worked = false;
    this.execute(battle, user, move, { called: continued });
    user.summon.lastMoveFailed = !this.worked;
    this.itemsAfterMove(battle, user, continued ? slot.def : move);
    lowHpLine(battle);
  }

  /**
   * The first battler in turn order waiting with Snatch, when `move` can be snatched
   * (pokeemerald Cmd_attackcanceler), or null.
   */
  snatcher(battle, user, move) {
    if (!hasFlag(move, MOVE_FLAG.SNATCH)) return null;
    return (battle.turnOrder ?? []).map(i => battle.field.battler(i))
      .find(b => b && b !== user && b.isActive() && !b.isFainted() && b.hasTag(VOLATILE.SNATCH)) ?? null;
  }

  /**
   * Run a move after its PP is paid: Snatch, `call` attrs (a move that uses another move),
   * charge turn, targets, then each target in turn.
   * @param {{called?: boolean, snatched?: boolean, forcedTargets?: object[]}} [opts]
   *   called: another move called this one (fresh target, not recorded for Mirror Move);
   *   chosen / powerMultiplier: Me First uses the foe's move on its own target, 1.5× as strong;
   *   snatched / forcedTargets: Snatch runs it for the snatcher on these targets
   */
  execute(battle, user, move, opts = {}) {
    const ctx = battle.ctx;
    const uv = viewOf(user);
    const status = move.category === 'STATUS';

    // pokeemerald Cmd_attackcanceler: a called move can be snatched too.
    const snatcher = opts.snatched ? null : this.snatcher(battle, user, move);
    if (snatcher) {
      ctx.removeTag(viewOf(snatcher), VOLATILE.SNATCH, { silent: true });
      battle.emit('move:snatch', { battlerIndex: snatcher.battlerIndex, from: user.battlerIndex, moveId: move.id });
      ctx.message('snatchedMove', { pokemon: viewOf(snatcher), target: uv });
      // pokeemerald Cmd_snatchsetbattlers: a self-targeting move goes on the snatcher; Psych Up at the original user.
      const forcedTargets = SELF_TARGETS.has(move.target) ? [snatcher] : [user];
      this.execute(battle, snatcher, move, { ...opts, snatched: true, forcedTargets });
      return;
    }

    const base = { ctx, user: uv, move, state: { called: !!opts.called, pursuitSwitch: !!this.command?.pursuit, powerMultiplier: opts.powerMultiplier ?? 1 } };
    const call = { ...base, target: uv };
    applyMoveAttrs('call', call);
    if (call.fail) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: call.failMessage ?? 'attr' });
      if (call.failMessage && call.failMessage !== 'butItFailed') ctx.message(call.failMessage, { pokemon: uv });
      else battle.message('butItFailed');
      return;
    }
    if (call.callMove) {
      this.callMove(battle, user, move, call.callMove, call.powerBoost);
      return;
    }

    if (move.attrs === null && (status || !move.power)) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'notImplemented' });
      battle.message('notImplemented');
      return;
    }

    // Powder: a Fire move from its target blows up in its face, for 1/4 of its max HP.
    if (user.hasTag(VOLATILE.POWDER) && usedMoveType(battle, user, move, base) === 'FIRE') {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'powder' });
      ctx.message('powderExploded', { pokemon: uv });
      if (!user.hasAbility('MAGIC_GUARD')) ctx.damage(uv, Math.max(1, Math.floor(user.maxHp / 4)), { cause: 'powder' });
      return;
    }

    // pokeemerald-expansion CancelerWeatherPrimal: after the "used" text and the PP, heavy rain puts out a damaging
    // Fire move and extremely harsh sunlight evaporates a Water one.
    const primal = Mechanics.primalWeatherBlocksMove(battle.ctx.weather, usedMoveType(battle, user, move, base), !status && !!move.power);
    if (primal) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'weather' });
      battle.message(primal);
      return;
    }

    // pokeemerald faintifabilitynotdamp: Damp anywhere on the field stops Self-Destruct / Explosion.
    if (EXPLOSIONS.has(move.effect) && battle.generation >= 3) {
      const damp = battle.field.activeBattlers().filter(b => !b.isFainted())
        .sort(byFieldOrder)
        .some(b => runAbility(battle, 'preExplode', b, { user: uv, move }).blocked);
      if (damp) {
        battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'ability' });
        return;
      }
    }

    const charge = { ...base };
    applyMoveAttrs('charge', charge);
    if (charge.fail) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'attr' });
      battle.message('butItFailed');
      return;
    }
    if (charge.charging) {
      this.worked = true;
      return;
    }
    // Copycat repeats this one.
    ctx.memory.lastMove = move.id;

    const planned = !opts.called && !opts.forcedTargets ? this.planned : null;
    const rod = planned?.rod ?? null;
    const targets = opts.forcedTargets ?? planned?.targets
      ?? resolveTargets(battle.field, user, move.target, this.counterTarget(user, move) ?? opts.chosen, battle.rng, { retargetFaintedTargets: battle.features.retargetFaintedTargets, move });
    battle.emit('move:use', {
      battlerIndex: user.battlerIndex, moveId: move.id, moveName: move.name, moveType: move.type,
      targets: targets.map(t => t.battlerIndex),
    });
    if (rod) {
      // pokeemerald Cmd_attackcanceler → BattleScript_TookAttack, after the "used" text.
      const drawBy = rod.hasAbility('STORM_DRAIN') && move.type === 'WATER' ? 'STORM_DRAIN' : 'LIGHTNING_ROD';
      ctx.showAbility(viewOf(rod), drawBy);
      ctx.message('tookAttack', { pokemon: viewOf(rod), ability: drawBy });
    }
    if (targets.length === 0) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'noTarget' });
      battle.message('noTarget');
      return;
    }

    const lastToMove = !battle.queue.find(p => p instanceof MovePhase && p !== this && !p.battler.isFainted());
    const outcome = { totalDamage: 0, anyHit: false, targetFainted: false };
    let last = null;
    for (const target of targets) {
      if (user.isFainted() && !status) break;
      const r = this.useOn(battle, user, target, move, targets.length, lastToMove, base.state);
      if (r.hit && target !== user) last = { target, damage: r.damage, behindSubstitute: !!r.behindSubstitute };
      outcome.totalDamage += r.damage;
      outcome.anyHit ||= r.hit;
      outcome.targetFainted ||= r.hit && target.isFainted();
      // pokeemerald MOVEEND_MIRROR_MOVE: the chosen move, if it affected a target that is still up.
      if (r.hit && target !== user && !target.isFainted() && !opts.called && hasFlag(move, MOVE_FLAG.MIRROR_MOVE)) {
        target.summon.lastTakenMoveId = move.id;
      }
    }

    applyMoveAttrs('afterMove', { ...base, target: viewOf(targets[0]), lastToMove, ...outcome });
    if (outcome.anyHit || base.state.worked) this.worked = true;
    if (base.state.noEffectText && !outcome.anyHit) battle.message('butItFailed');
    this.lastHit = last && { ...last, user, move };
  }

  /**
   * pokeemerald MOVEEND after a move was used: Choice Band lock on the chosen move
   * (MOVEEND_CHOICE_MOVE), status cures for every battler (MOVEEND_ITEM_EFFECTS_ALL), then the
   * attacker's King's Rock / Shell Bell against the last target its damaging move hit
   * (MOVEEND_KINGSROCK_SHELLBELL).
   */
  itemsAfterMove(battle, user, chosen) {
    afterMoveItem(battle, user, chosen);
    moveEndItems(battle);
    const last = this.lastHit;
    if (last && last.move.category !== 'STATUS') {
      afterDamageItem(battle, last.user, last.target, last.move, last.damage, last.behindSubstitute);
    }
  }

  /**
   * Metronome, Mirror Move, Sleep Talk, Assist, Nature Power: "X used <called>!", then the called
   * move runs with a fresh target and no PP. A called move that locks the user (two-turn,
   * rampage) carries on through `lastCommand.calledMoveId`.
   */
  callMove(battle, user, move, calledId, powerBoost) {
    const called = getMoveDef(calledId, battle.rules);
    battle.emit('move:call', { battlerIndex: user.battlerIndex, moveId: move.id, calledId: called.id });
    battle.message('usedMove', { user: battle.nameOf(user), move: moveName(called) });
    if (user === this.battler && user.summon.lastCommand) user.summon.lastCommand.calledMoveId = called.id;
    this.execute(battle, user, called, { called: true, ...(powerBoost ? { powerMultiplier: powerBoost, chosen: this.command.target } : {}) });
  }

  /**
   * The battlers the chosen move will hit, worked out when it is used (pokeemerald HandleAction_UseMove):
   * Counter's attacker, else the command's target, then Lightning Rod, Follow Me and retargeting.
   * A move another move calls (Metronome) works out its own in `execute`.
   * @returns {{targets: import('../field/Battler.js').default[], rod: import('../field/Battler.js').default|null}}
   */
  planTargets(battle, user, move) {
    const chosen = this.counterTarget(user, move) ?? this.command.target;
    const rod = lightningRodTarget(battle.field, user, move, chosen, battle.turnOrder, Mechanics.feature(battle.rules, 'abilityGen'));
    if (rod) return { targets: [rod], rod };
    const targets = resolveTargets(battle.field, user, move.target, chosen, battle.rng, { retargetFaintedTargets: battle.features.retargetFaintedTargets, move });
    return { targets, rod: null };
  }

  usePp(battle, slot, move) {
    if (!slot) return;
    slot.pp = Math.max(0, slot.pp - 1 - this.pressureCount(battle, move));
    battle.emit('move:pp-change', { battlerIndex: this.battler.battlerIndex, moveIndex: this.command.moveIndex, pp: slot.pp });
  }

  /**
   * Extra PP that Pressure takes (pokeemerald Cmd_ppreduce): every other Pressure battler for a
   * move that hits all others, every Pressure foe for a spread or foe-side move, else the planned
   * target's Pressure (`planTargets`).
   */
  pressureCount(battle, move) {
    if (battle.generation < 3) return 0;
    const user = this.battler;
    const pressure = b => b && b !== user && b.isActive() && !b.isFainted() && b.hasAbility('PRESSURE');
    const active = battle.field.activeBattlers();
    // Triples: a spread NEAR move only reaches (and pays for) adjacent battlers.
    const near = b => battle.field.isAdjacent(user, b);
    switch (move.target) {
      case MOVE_TARGET.ALL_NEAR_OTHERS:
        return active.filter(b => pressure(b) && near(b)).length;
      case MOVE_TARGET.ALL_OTHERS:
        return active.filter(pressure).length;
      case MOVE_TARGET.ALL_NEAR_ENEMIES:
        return battle.field.opponentsOf(user).filter(b => pressure(b) && near(b)).length;
      case MOVE_TARGET.ALL_ENEMIES:
      case MOVE_TARGET.ENEMY_SIDE:
        return battle.field.opponentsOf(user).filter(pressure).length;
      default: {
        if (SELF_TARGETS.has(move.target) || move.target === MOVE_TARGET.ALL || move.target === MOVE_TARGET.BOTH_SIDES) return 0;
        // Cmd_ppreduce reads gBattlerTarget: the target after Follow Me, Lightning Rod and retargeting.
        return pressure(this.planned?.targets[0]) ? 1 : 0;
      }
    }
  }

  /** Counter / Mirror Coat hit whoever dealt the damage they answer (pokeemerald counterdamagecalculator). */
  counterTarget(user, move) {
    const kind = move.target === MOVE_TARGET.ATTACKER ? COUNTER_KIND[move.effect] : null;
    return kind ? user.turn.moveDamage[`${kind}By`] ?? undefined : undefined;
  }

  /**
   * Bide's later turns (pokeemerald CANCELLER_BIDE): "storing energy", then on the last turn
   * "unleashed energy!" and twice the damage stored, at whoever last hit the user. There is no
   * "used" text and no PP. Gen 3 checks accuracy and type immunity; Gen 1/2 Bide always hits.
   */
  bide(battle, user, move) {
    const ctx = battle.ctx;
    const uv = viewOf(user);
    const tag = user.getTag(VOLATILE.BIDE);
    const turns = tag.turns - 1;
    if (turns > 0) {
      ctx.updateTag(uv, VOLATILE.BIDE, { ...tag, turns });
      ctx.message('storingEnergy', { pokemon: uv });
      return;
    }
    ctx.removeTag(uv, VOLATILE.BIDE, { silent: true });
    ctx.message('unleashedEnergy', { pokemon: uv });
    if (!tag.damage) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'noEffect' });
      battle.message('butItFailed');
      return;
    }
    let target = battle.field.battler(tag.targetIndex);
    if (!target || target.isFainted() || target.side === user.side) {
      [target] = resolveTargets(battle.field, user, MOVE_TARGET.RANDOM_NEAR_ENEMY, undefined, battle.rng);
    }
    battle.emit('move:use', {
      battlerIndex: user.battlerIndex, moveId: move.id, moveName: move.name, moveType: move.type,
      targets: target ? [target.battlerIndex] : [],
    });
    if (!target) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, moveId: move.id, reason: 'noTarget' });
      battle.message('noTarget');
      return;
    }
    const gen = battle.generation;
    const p = { ctx, user: uv, target: viewOf(target), move, accuracy: move.accuracy, state: {} };
    if (gen >= 3 && !this.rollHit(battle, user, target, move, p)) {
      this.miss(battle, user, target, move, null);
      return;
    }
    if (gen >= 3 && Mechanics.getTypeEffectiveness(move.type, target.types, battle.rules) === 0) {
      this.noEffect(battle, user, target, move, 'TYPE');
      return;
    }
    battle.emit('move:hit', {
      battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, moveType: move.type, crit: false, effectiveness: 1,
    });
    const dmg = tag.damage * 2;
    const amount = ctx.damage(viewOf(target), dmg, { cause: 'move', source: uv });
    this.recordHit(battle, user, target, move, move.type, dmg, amount);
  }

  /**
   * Gen 1 partial trapping, a repeat turn (pokered MultiturnMoveCheck): "X's attack continues!",
   * then the first hit's damage again, with no PP, accuracy or damage roll. The lock ends at
   * the end of the turn its last attack lands (CheckNumAttacksLeft).
   */
  continueBinding(battle, user, move, binding) {
    const ctx = battle.ctx;
    binding.left -= 1;
    battle.message('attackContinues', { pokemon: battle.nameOf(user) });
    const target = battle.field.battler(binding.targetIndex);
    battle.emit('move:use', {
      battlerIndex: user.battlerIndex, moveId: move.id, moveName: move.name, moveType: move.type,
      targets: target ? [target.battlerIndex] : [], continued: true,
    });
    if (!target || target.isFainted()) return;
    battle.emit('move:hit', {
      battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, moveType: move.type, crit: false, effectiveness: 1,
    });
    const sub = target.getTag(VOLATILE.SUBSTITUTE);
    if (sub?.hp > 0) {
      hitSubstitute(battle, target, sub, binding.damage);
      return;
    }
    const amount = ctx.damage(viewOf(target), binding.damage, { cause: 'move', source: viewOf(user) });
    this.recordHit(battle, user, target, move, move.type, binding.damage, amount);
  }

  /**
   * Damage bookkeeping after a move hit: Revenge, Conversion 2, Counter / Mirror Coat / Focus
   * Punch records, Bide's store and Gen 1 Counter's battle-wide damage.
   * @param {number} dmg - damage the move dealt before the HP clamp (pokeemerald gBattleMoveDamage)
   * @param {number} amount - HP the target actually lost
   */
  recordHit(battle, user, target, move, moveType, dmg, amount) {
    const ctx = battle.ctx;
    target.turn.lastHitBy = user.battlerIndex;
    battle.lastMoveDamage = dmg;
    if (amount <= 0) return;
    target.battleData.timesHit += 1; // Rage Fist
    if (!target.turn.hitBy.includes(user.battlerIndex)) target.turn.hitBy.push(user.battlerIndex);
    target.summon.lastHitMoveType = moveType;
    const kind = damageKind(move, moveType, battle.rules);
    target.turn.moveDamage[kind] = amount;
    target.turn.moveDamage[`${kind}By`] = user.battlerIndex;
    target.turn.moveDamage.last = amount;
    target.turn.moveDamage.lastBy = user.battlerIndex;
    // Shell Trap goes off right after the foe's physical hit; a heated beak burns whoever touches it.
    if (kind === 'physical' && target.side !== user.side && target.hasTag(VOLATILE.SHELL_TRAP) && !target.isFainted()) {
      ctx.updateTag(viewOf(target), VOLATILE.SHELL_TRAP, { sprung: true });
      ctx.moveNext(viewOf(target));
    }
    if (target.hasTag(VOLATILE.BEAK_BLAST) && hasFlag(move, MOVE_FLAG.CONTACT) && !user.isFainted()) {
      ctx.trySetStatus(viewOf(user), STATUS.BURN, { source: viewOf(target) });
    }
    const bide = target.getTag(VOLATILE.BIDE);
    if (bide) ctx.updateTag(viewOf(target), VOLATILE.BIDE, { ...bide, damage: bide.damage + dmg, targetIndex: user.battlerIndex });
  }

  /**
   * pokeemerald MOVEEND_RAGE: once the move is over, a foe's damaging move that hurt a raging
   * target raises its Attack ("X's RAGE is building!"). Gen 2 (pokecrystal
   * BuildOpponentRage) raises the RAGE counter instead (max 255).
   */
  rageBuilding(battle, user, target, move, damage) {
    if (!damage || !target.hasTag(VOLATILE.RAGE) || target.isFainted() || target.side === user.side) return;
    if (!move.power && !COUNTER_KIND[move.effect]) return;
    const tv = viewOf(target);
    if (battle.generation === 2) {
      const rage = target.getTag(VOLATILE.RAGE);
      if ((rage.counter ?? 0) >= 255) return;
      battle.ctx.updateTag(tv, VOLATILE.RAGE, { ...rage, counter: (rage.counter ?? 0) + 1 });
      battle.ctx.message('rageBuilding', { pokemon: tv });
      return;
    }
    if (target.stages.attack >= 6) return;
    battle.ctx.changeStatStages(tv, { attack: 1 }, { self: true, silent: true });
    battle.ctx.message('rageBuilding', { pokemon: tv });
  }

  /**
   * pokeemerald HandleAction_UseMove: while the encored move is still in its slot, the battler
   * uses it, even if Encore landed after it chose another move this turn.
   */
  applyEncore(user) {
    const encore = user.getTag(VOLATILE.ENCORE);
    if (!encore || this.command.moveIndex < 0 || this.command.moveIndex === encore.moveIndex) return;
    if (LOCK_TAGS.some(t => user.hasTag(t))) return;
    const slot = user.moves[encore.moveIndex];
    if (slot?.id !== encore.moveId || slot.pp <= 0) return;
    this.command = { ...this.command, moveIndex: encore.moveIndex };
    delete this.command.target;
  }

  // ─── Cancellers ───────────────────────────────────────────────────────────

  /** Disable can land after the move was chosen: "X's MOVE is disabled!". */
  triesDisabledMove(battle, user, move) {
    if (user.getTag(VOLATILE.DISABLED)?.moveId !== move.id) return false;
    battle.ctx.message('moveIsDisabled', { pokemon: viewOf(user), move: move.id });
    return true;
  }

  /** Gen 1: one turn off Disable each time the Pokémon gets this far; at 0, "disabled no more!". */
  gen1DisableCountdown(battle, user) {
    const tag = user.getTag(VOLATILE.DISABLED);
    if (!tag || --tag.turns > 0) return;
    battle.ctx.removeTag(viewOf(user), VOLATILE.DISABLED, { silent: true });
    battle.ctx.message('disabledNoMore', { pokemon: viewOf(user) });
  }

  /** @returns {boolean} false when the battler loses its turn */
  canAct(battle, user, move) {
    const ctx = battle.ctx;
    const gen = battle.generation;
    const uv = viewOf(user);
    const port = label => battle.rng.port(label);

    // The legendsStatus feature: a drowsy or frostbitten battler can act.
    const { legendsStatus } = battle.features;

    if (user.status === STATUS.SLEEP) {
      // pokeemerald CANCELLER_ASLEEP: Early Bird wakes twice as fast.
      user.statusTurns = Math.max(0, user.statusTurns - (user.hasAbility('EARLY_BIRD') ? 2 : 1));
      if (legendsStatus) {
        // Drowsy: 1 in 3 not to act, and the turn it wears off isn't lost.
        if (user.statusTurns === 0) ctx.cureStatus(uv);
        else if (!SLEEP_USABLE.has(move.effect) && battle.rng.int(3, 'drowsy') === 0) {
          battle.message('tooDrowsy', { pokemon: battle.nameOf(user) });
          return false;
        }
      } else if (user.statusTurns > 0) {
        battle.message('fastAsleep', { pokemon: battle.nameOf(user) });
        if (!SLEEP_USABLE.has(move.effect)) return false;
      } else {
        ctx.cureStatus(uv);
        if (gen === 1) return false;
      }
    }

    if (user.status === STATUS.FROZEN) {
      const thaw = (!legendsStatus && Mechanics.thawTiming(gen) === 'beforeMove' && Mechanics.rollThaw(port('thaw'), gen))
        || (gen >= 2 && THAW_USER_MOVES.has(move.id));
      if (!thaw && !legendsStatus) {
        battle.message('frozenSolid', { pokemon: battle.nameOf(user) });
        return false;
      }
      if (thaw) ctx.cureStatus(uv);
    }

    // pokeemerald CANCELLER_TRUANT: after sleep and freeze, before recharge.
    if (runAbility(battle, 'beforeMove', user).blocked) return false;

    // Gen 1 (pokered HeldInPlaceCheck): a foe's Wrap / Bind / Clamp / Fire Spin holds it in place.
    if (gen === 1 && battle.field.opponentsOf(user).some(o => o.hasTag(VOLATILE.BINDING))) {
      battle.message('cantMove', { pokemon: battle.nameOf(user) });
      return false;
    }

    if (user.hasTag(VOLATILE.RECHARGING)) {
      ctx.removeTag(uv, VOLATILE.RECHARGING, { silent: true });
      battle.message('mustRecharge', { pokemon: battle.nameOf(user) });
      return false;
    }

    if (user.hasTag(VOLATILE.FLINCHED)) {
      ctx.removeTag(uv, VOLATILE.FLINCHED, { silent: true });
      battle.message('flinched', { pokemon: battle.nameOf(user) });
      if (gen >= 3) runAbility(battle, 'afterFlinch', user);
      return false;
    }

    // Gen 1 (pokered .AnyMoveDisabledCheck): Disable counts down here, on the disabled
    // Pokémon's own turns, before confusion; the disabled-move check comes after confusion.
    if (gen === 1) this.gen1DisableCountdown(battle, user);
    else if (this.triesDisabledMove(battle, user, move)) return false;

    // Taunt and Imprison can land after the move was chosen.
    if (user.hasTag(VOLATILE.TAUNT) && tauntBlocks(move)) {
      ctx.message('cantUseAfterTaunt', { pokemon: uv, move: move.id });
      return false;
    }
    const blocked = effectBlock(battle, user, move);
    if (blocked) {
      ctx.message(BLOCKED_TEXT[blocked], { pokemon: uv, move: move.id });
      return false;
    }
    if (isImprisoned(battle, user, move.id)) {
      ctx.message('cantUseSealed', { pokemon: uv, move: move.id });
      return false;
    }

    if (user.hasTag(VOLATILE.CONFUSED)) {
      const tag = user.getTag(VOLATILE.CONFUSED);
      tag.turns = (tag.turns ?? 1) - 1;
      if (tag.turns <= 0) {
        ctx.removeTag(uv, VOLATILE.CONFUSED);
      } else {
        battle.message('isConfused', { pokemon: battle.nameOf(user) });
        if (Mechanics.rollConfusionSelfHit(port('confusion'), battle.rules)) {
          const dmg = Mechanics.confusionDamage({
            level: user.level, attack: user.stats.attack, defense: user.stats.defense,
            attackStage: user.stages.attack, defenseStage: user.stages.defense,
            burned: user.status === STATUS.BURN,
          }, gen);
          battle.message('hurtItself');
          ctx.damage(uv, dmg, { cause: 'confusion' });
          return false;
        }
      }
    }

    if (gen === 1 && this.triesDisabledMove(battle, user, move)) return false;

    if (user.status === STATUS.PARALYZE && Mechanics.rollFullParalysis(port('paralysis'), gen)) {
      battle.message('fullyParalyzed', { pokemon: battle.nameOf(user) });
      return false;
    }

    // pokefirered CANCELLER_GHOST: an unidentified ghost. Nobody gets a move off, and no PP is used.
    if (battle.ghostVeiled) {
      battle.message(user.side.isPlayer ? 'tooScaredToMove' : 'ghostGetOut', { pokemon: battle.nameOf(user) });
      return false;
    }

    // pokeemerald CANCELLER_IN_LOVE: after paralysis, 50%.
    if (user.hasTag(VOLATILE.INFATUATED)) {
      const source = battle.field.battler(user.getTag(VOLATILE.INFATUATED).sourceIndex);
      ctx.message('inLove', { pokemon: uv, source: source ? viewOf(source) : uv });
      if (battle.rng.int(2, 'infatuation') === 0) {
        battle.message('immobilizedByLove', { pokemon: battle.nameOf(user) });
        return false;
      }
    }
    return true;
  }

  // ─── Per target ───────────────────────────────────────────────────────────

  /** @returns {{hit:boolean, damage:number}} */
  useOn(battle, user, target, move, targetCount, lastToMove, state = {}) {
    const ctx = battle.ctx;
    const none = { hit: false, damage: 0 };
    if (target.isFainted() || !target.isActive()) return none;
    const uv = viewOf(user);
    const tv = viewOf(target);
    const self = target === user;
    const opts = { targetCount, powerMultiplier: state.powerMultiplier ?? 1, lastToMove };
    // moveIndex: the slot the move was chosen from (Mimic / Sketch write to it).
    const p = { ctx, user: uv, target: tv, move, accuracy: move.accuracy, lastToMove, state, moveIndex: this.command?.moveIndex };
    // Missing estimate for crash damage (Hi Jump Kick): the damage the move would have done.
    p.estimateDamage = () => computeDamage(battle, user, target, move, { ...opts, noCrit: true }).damage;
    // Lock-On / Mind Reader: the next move against that target cannot miss.
    const lockedOn = !self && user.getTag(VOLATILE.LOCK_ON)?.targetIndex === target.battlerIndex;

    // `use` attrs act before Protect, Substitute and accuracy (Future Sight / Doom Desire).
    p.typelessDamage = () => computeDamage(battle, user, target, move, { ...opts, typeless: true }).damage;
    applyMoveAttrs('use', p);
    if (p.handled) {
      if (!p.fail) {
        state.worked = true;
        return none;
      }
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'attr' });
      battle.message('butItFailed');
      return none;
    }

    // Magic Coat (pokeemerald Cmd_attackcanceler, before Substitute and Protect): the target sends
    // the move back, at a Follow Me user if there is one. It cannot be bounced a second time.
    // Magic Bounce (Gen 5 ability) does the same every turn, unless the user breaks the mold.
    const bounce = !self && !state.bounced && hasFlag(move, MOVE_FLAG.MAGIC_COAT) && !target.isFainted()
      && (target.hasTag(VOLATILE.MAGIC_COAT) || (target.hasAbility('MAGIC_BOUNCE') && !Mechanics.hasMoldBreaker(user.abilityKeys)));
    if (bounce) {
      const coat = target.hasTag(VOLATILE.MAGIC_COAT);
      if (coat) ctx.removeTag(tv, VOLATILE.MAGIC_COAT, { silent: true });
      else ctx.showAbility(tv, 'MAGIC_BOUNCE');
      battle.emit('move:bounce', { battlerIndex: target.battlerIndex, target: user.battlerIndex, moveId: move.id });
      ctx.message(coat ? 'bouncedBack' : 'bouncedBackByAbility', { pokemon: uv, move: move.id, ability: 'MAGIC_BOUNCE' });
      const back = centerOfAttention(battle.field, target) ?? user;
      return this.useOn(battle, target, back, move, targetCount, lastToMove, { ...state, bounced: true });
    }

    // pokeemerald Cmd_attackcanceler (Soundproof), then status scripts' early jumpifability.
    if (!self && this.abilityBlocks(battle, user, target, move, 'moveBlock')) return none;
    if (!self && this.abilityBlocks(battle, user, target, move, 'statusMoveBlock', 'beforeSubstitute')) return none;

    if (!self) {
      // pokeemerald: most status scripts check the Substitute before the accuracy check (and so
      // before Protect's "protected itself"); Gen 2 drain moves miss it (BattleCommand_CheckHit).
      const subBlock = target.hasTag(VOLATILE.SUBSTITUTE) ? substituteBlock(move, battle.generation) : null;
      if (subBlock === 'miss') return this.miss(battle, user, target, move, null);
      if (subBlock === 'fail' || subBlock === 'unaffected') {
        battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'substitute' });
        if (subBlock === 'fail') battle.message('butItFailed');
        else ctx.message('didntAffect', { target: viewOf(target) });
        return none;
      }
      if (this.abilityBlocks(battle, user, target, move, 'statusMoveBlock', 'afterSubstitute')) return none;
      // Protect and its kin, Wide Guard and the other side guards, Psychic Terrain (moves/guards.js).
      if (guardBlocks(battle, user, target, move)) {
        state.worked = true; // not a failure for Stomping Tantrum
        applyMoveAttrs('miss', p);
        return none;
      }
      const semi = target.getTag(VOLATILE.SEMI_INVULNERABLE)?.kind;
      if (semi) {
        // No Guard (either side) hits a semi-invulnerable target too.
        const noGuard = user.hasAbility('NO_GUARD') || target.hasAbility('NO_GUARD');
        if (!lockedOn && !noGuard && !HITS_SEMI_INVULNERABLE[semi]?.has(move.id)) return this.miss(battle, user, target, move, p);
        if (DOUBLES_VS_SEMI_INVULNERABLE[semi]?.has(move.id)) opts.powerMultiplier *= 2;
      }
      if (target.hasTag(VOLATILE.MINIMIZED)) {
        const modern = battle.generation >= 6 && HITS_MINIMIZED.has(move.id);
        if (move.effect === 'FLINCH_MINIMIZE_HIT' || modern) opts.powerMultiplier *= 2;
        if (modern) p.accuracy = null;
      }
      // Glaive Rush: until its user moves again, every move hits it for double damage.
      if (target.hasTag(VOLATILE.GLAIVE_RUSH)) {
        opts.powerMultiplier *= 2;
        p.accuracy = null;
      }
      // Telekinesis: everything but a one-hit KO move hits.
      if (target.hasTag(VOLATILE.TELEKINESIS) && move.effect !== 'OHKO') p.accuracy = null;
    }

    applyMoveAttrs('accuracy', p);
    // Gen 3 Pursuit on a switching foe has no accuracy check.
    if (state.pursuitSwitch && battle.generation >= 3) p.accuracy = null;
    if (move.id === STRUGGLE_ID && battle.features.struggleNeverMisses) p.accuracy = null;
    if (p.fail) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: p.failMessage ?? 'attr' });
      // An attr that printed its own reason (Suction Cups vs Roar) sets p.silentFail.
      if (p.silentFail) { /* text already shown */ } else if (p.failMessage === 'sturdy') battle.message('sturdy', { pokemon: battle.nameOf(target) });
      else if (p.failMessage) ctx.message(p.failMessage, { pokemon: uv, target: tv });
      else battle.message('butItFailed');
      return none;
    }

    // Gen 1/2 X Accuracy (pokered MoveHitTest, pokecrystal BattleCommand_CheckHit): after the
    // Protect and Fly / Dig checks, every move of the user skips the accuracy roll.
    p.lockedOn = lockedOn || (battle.generation <= 2 && user.hasTag(VOLATILE.X_ACCURACY));
    // deferAccuracy: the hit loop rolls accuracy for each hit itself (Gen 2 Beat Up).
    if (!self && !p.lockedOn && p.accuracy != null && !p.deferAccuracy && !this.rollHit(battle, user, target, move, p)) return this.miss(battle, user, target, move, p);
    if (lockedOn) ctx.removeTag(uv, VOLATILE.LOCK_ON, { silent: true });

    if (move.category === 'STATUS') {
      // JumpIfMoveFailed: absorbing abilities (Flash Fire vs Will-O-Wisp), then Attract / Oblivious.
      if (!self && this.abilityBlocks(battle, user, target, move, 'absorb')) return none;
      if (!self && this.abilityBlocks(battle, user, target, move, 'statusMoveBlock', 'afterAccuracy')) return none;
      return this.applyStatus(battle, user, target, move, p);
    }
    return this.hitLoop(battle, user, target, move, p, opts);
  }

  rollHit(battle, user, target, move, p) {
    const ignoreStages = !!p.ignoreAccuracyStages;
    // Foresight / Odor Sleuth: data ignores the target's evasion (pokeemerald Cmd_accuracycheck), or
    // with the Gen 2 bug (faithfulBugsGen2) both stages when evasion ≥ accuracy.
    const gravity = battle.field.conditions[FIELD_CONDITION.GRAVITY] && move.effect !== 'OHKO';
    return Mechanics.rollHit({
      accuracy: gravity ? Math.floor((p.accuracy * 5) / 3) : p.accuracy,
      accStage: ignoreStages ? 0 : user.stages.accuracy,
      evaStage: ignoreStages ? 0 : target.stages.evasion,
      foresight: !ignoreStages && (target.hasTag(VOLATILE.FORESIGHT) || target.hasTag(VOLATILE.MIRACLE_EYE)),
      moveType: move.type,
      moveCategory: move.category,
      moveEffect: move.effect,
      moveId: move.id,
      weather: battle.ctx.weather,
      attackerAbility: user.abilityKeys,
      attackerHoldEffect: user.holdEffect,
      attackerAllyAbilities: allyAbilities(battle, user),
      defenderAbility: target.abilityKeys,
      defenderConfused: target.hasTag(VOLATILE.CONFUSED),
      defenderHoldEffect: target.holdEffect,
      defenderHoldParam: target.holdParam,
    }, battle.rng.port('accuracy'), battle.rules);
  }

  applyStatus(battle, user, target, move, p) {
    // Thunder Wave and Glare check type immunity (pokeemerald: typecalc in the paralyze script).
    if (target !== user && move.effect === 'PARALYZE'
      && Mechanics.getTypeEffectiveness(move.type, target.types, battle.rules) === 0) {
      battle.emit('move:no-effect', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'TYPE' });
      battle.message('doesntAffect', { target: battle.nameOf(target) });
      return { hit: false, damage: 0 };
    }
    p.damage = 0;
    if (!applyMoveAttrs('hit', p)) {
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'noEffect' });
      // An attr that printed its own reason (Sticky Hold vs Trick) sets p.silentFail.
      // A Gen 4+ move for the whole field or team (Flower Shield, Gear Up) says it once, and only if nobody was affected.
      const several = [MOVE_TARGET.ALL, MOVE_TARGET.USER_AND_ALLIES].includes(move.target) && move.id >= 355;
      if (several) p.state.noEffectText = true;
      else if (!p.silentFail) battle.message('butItFailed');
      this.moveEndAbilities(battle, user, target, p);
      return { hit: false, damage: 0 };
    }
    this.moveEndAbilities(battle, user, target, p);
    return { hit: true, damage: 0 };
  }

  // ─── Abilities ────────────────────────────────────────────────────────────

  /**
   * A target's ability stops the move for it (`moveBlock`, `absorb`, or `statusMoveBlock` at
   * `stage`). Gen 3+.
   */
  abilityBlocks(battle, user, target, move, hook, stage, moveType = move.type) {
    if ((!target.ability && !target.passive) || target.isFainted()) return false;
    if (hook === 'statusMoveBlock' && move.category !== 'STATUS') return false;
    const moldBreaker = target !== user && Mechanics.hasMoldBreaker(user.abilityKeys);
    const r = runAbility(battle, hook, target, { user: viewOf(user), move, moveType, stage, moldBreaker });
    if (!r.blocked) return false;
    battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'ability' });
    return true;
  }

  /**
   * Move end for one hit (pokeemerald MOVEEND_SYNCHRONIZE_TARGET … MOVEEND_SYNCHRONIZE_ATTACKER):
   * target Synchronize, contact abilities, status-immunity cures, attacker Synchronize.
   * Contact abilities run even when the hit made their holder faint (pokeemerald's
   * ABILITYEFFECT_ON_DAMAGE checks the attacker's HP, not the holder's; Color Change and Cute
   * Charm check the holder themselves).
   * Then the attacker's `afterAttack` abilities (Gen 5: Moxie, Poison Touch, Stench), with the target.
   * afterHit carries `crit` (Anger Point) and `physical` (Weak Armor) for the hit.
   */
  moveEndAbilities(battle, user, target, p) {
    if (battle.generation < 3) return;
    synchronize(battle, target);
    if (target !== user) {
      const moveType = p.moveType ?? p.move.type;
      const hit = {
        move: p.move, moveType, damage: p.damage ?? 0, behindSubstitute: !!p.behindSubstitute, crit: !!p.crit,
        physical: damageKind(p.move, moveType, battle.rules) === 'physical',
      };
      const moldBreaker = Mechanics.hasMoldBreaker(user.abilityKeys);
      runAbility(battle, 'afterHit', target, { ...hit, user: viewOf(user), moldBreaker });
      if (!user.isFainted()) runAbility(battle, 'afterAttack', user, { ...hit, target: viewOf(target) });
    }
    cureCheck(battle);
    synchronize(battle, user);
  }

  hitLoop(battle, user, target, move, p, opts) {
    const ctx = battle.ctx;
    const gen = battle.generation;
    applyMoveAttrs('hits', p);
    if (p.fail) {
      // Beat Up with no party member able to strike.
      battle.emit('move:fail', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason: 'attr' });
      battle.message('butItFailed');
      return { hit: false, damage: 0 };
    }
    const multiHit = p.hitCount != null;
    let missed = 0;
    const hitCount = Math.max(1, p.hitCount ?? 1);
    let total = 0;
    let monDamage = 0;
    let hits = 0;
    let effectiveness = 1;

    for (let i = 0; i < hitCount; i++) {
      // Triple Kick: every hit after the first rolls accuracy again; a miss ends the move.
      if (i > 0 && p.accuracyEachHit && !p.missContinues && !p.lockedOn && !this.rollHit(battle, user, target, move, p)) break;

      Object.assign(p, {
        calc: {}, hitIndex: i, power: move.power, moveType: move.type, dmgMultiplier: 1,
        noRandom: false, noCrit: false, leaveOneHp: false, skipDamage: false,
      });
      applyMoveAttrs('power', p);
      // Normalize (Gen 4 ability): every move the holder uses is Normal type (Struggle already is).
      if (gen >= 3 && battle.features.abilities && user.hasAbility('NORMALIZE')) p.moveType = 'NORMAL';
      p.moveType = electrifiedType(battle, user, p.moveType);
      if (p.skipDamage) {
        hits += 1;
        continue;
      }
      const moveType = p.moveType;
      if (i === 0 && this.abilityBlocks(battle, user, target, move, 'absorb', undefined, moveType)) return { hit: false, damage: 0 };

      p.fixedDamage = undefined;
      p.fixedCrit = undefined;
      p.ohko = false;
      applyMoveAttrs('damage', p);

      // missContinues (Gen 2 Beat Up): each hit rolls accuracy after its text; a miss skips only that hit.
      if (p.missContinues && !p.lockedOn && !this.rollHit(battle, user, target, move, p)) {
        battle.emit('move:miss', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id });
        battle.message('attackMissed', { user: battle.nameOf(user) });
        missed += 1;
        continue;
      }

      let dmg;
      let crit = false;
      p.crit = false;
      if (p.fixedDamage != null) {
        crit = !!p.fixedCrit;
        if (!p.ignoreImmunity && Mechanics.getTypeEffectiveness(moveType, target.types, battle.rules) === 0) return this.noEffect(battle, user, target, move, 'TYPE', p);
        dmg = p.fixedDamage;
      } else {
        // Stellar: the first move of a type gets the boost on every hit and target (Showdown move.stellarBoosted).
        const stellarBoost = user.teraType === 'STELLAR' && (!user.stellarBoosted.has(moveType) || this.stellarType === moveType);
        const result = computeDamage(battle, user, target, move, {
          ...opts, power: p.power, moveType, dmgMultiplier: p.dmgMultiplier, rageMultiplier: p.rageMultiplier, noRandom: p.noRandom, noCrit: p.noCrit, calc: p.calc,
          stellarBoost,
        });
        if (result.immune) return this.noEffect(battle, user, target, move, result.immuneBy, p);
        if (result.missed || result.damage <= 0) {
          if (hits > 0) break;
          return this.miss(battle, user, target, move, p);
        }
        dmg = result.damage;
        crit = result.crit;
        p.crit = crit;
        if (stellarBoost) {
          this.stellarType = moveType;
          user.stellarBoosted.add(moveType);
        }
        // pokeemerald-expansion PRE_ANIM_STRONG_WINDS: once per move, before the first hit it weakened.
        if (result.weakenedByWinds && !this.windsShown) {
          this.windsShown = true;
          battle.message('strongWindsWeakened');
        }
        effectiveness = result.effectiveness;
      }

      // pokeemerald Cmd_datahpupdate: the Substitute takes the hit (up to its HP). Endure and
      // False Swipe don't apply, and nothing is recorded for Counter, Bide or Rage. Sound moves go
      // through it from Gen 6.
      const sub = passesSubstitute(move, battle.generation) ? null : target.getTag(VOLATILE.SUBSTITUTE);
      if (sub?.hp > 0) {
        battle.emit('move:hit', {
          battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, moveType,
          crit, effectiveness: p.fixedDamage != null ? 1 : effectiveness,
        });
        const amount = hitSubstitute(battle, target, sub, dmg);
        total += amount;
        hits += 1;
        if (crit) battle.message('criticalHit');
        if (!multiHit && p.fixedDamage == null) effectivenessMessage(battle, effectiveness);
        p.damage = amount;
        p.substituteDamage = dmg;
        p.behindSubstitute = true;
        applyMoveAttrs('hit', p);
        this.moveEndAbilities(battle, user, target, p);
        if (user.isFainted()) break;
        continue;
      }

      // pokeemerald Cmd_adjustnormaldamage: Endure, then Focus Band (then False Swipe).
      let endured = false;
      let hungOn = null;
      if (dmg >= target.hp) {
        if (target.hasTag(VOLATILE.ENDURING)) {
          dmg = target.hp - 1;
          endured = true;
        } else if (sturdyHolds(battle, user, target)) {
          dmg = target.hp - 1;
          endured = true;
          ctx.showAbility(viewOf(target), 'STURDY');
        } else if (p.leaveOneHp) {
          dmg = target.hp - 1;
        } else if ((hungOn = focusBand(battle, target, dmg))) {
          dmg = target.hp - 1;
        }
      }

      battle.emit('move:hit', {
        battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, moveType,
        crit, effectiveness: p.fixedDamage != null ? 1 : effectiveness,
      });
      const amount = ctx.damage(viewOf(target), dmg, { cause: 'move', source: viewOf(user) });
      this.recordHit(battle, user, target, move, moveType, dmg, amount);
      total += amount;
      monDamage += amount;
      hits += 1;
      if (crit) battle.message('criticalHit');
      if (!multiHit && p.fixedDamage == null) effectivenessMessage(battle, effectiveness);
      if (p.ohko) battle.message('ohko');
      if (endured) battle.message('endured', { pokemon: battle.nameOf(target) });
      if (hungOn) ctx.message(hungOn.key, hungOn.params);

      // A Fire-type hit thaws a frozen target.
      if (target.status === STATUS.FROZEN && moveType === 'FIRE' && !target.isFainted()) ctx.cureStatus(viewOf(target));

      p.damage = amount;
      p.behindSubstitute = false;
      applyMoveAttrs('hit', p);
      this.moveEndAbilities(battle, user, target, p);
      if (target.isFainted() || user.isFainted()) break;
    }

    if (multiHit && !p.noHitCountText) {
      if (p.fixedDamage == null) effectivenessMessage(battle, effectiveness);
      battle.message('hitCount', { count: hits });
    }
    if (hits === 0 && missed > 0) return { hit: false, damage: 0 };
    this.rageBuilding(battle, user, target, move, monDamage);
    this.destinyBond(battle, user, target);
    this.grudge(battle, user, target, move);
    return { hit: true, damage: total, behindSubstitute: monDamage === 0 && total > 0 };
  }

  /** A target that used Grudge and was knocked out drains all PP of the move that did it. */
  grudge(battle, user, target, move) {
    if (!target.isFainted() || !target.hasTag(VOLATILE.GRUDGE) || user.isFainted()) return;
    if (target.side === user.side || move.id === STRUGGLE_ID) return;
    const slot = user.moves[this.command.moveIndex];
    if (!slot || slot.id !== move.id) return;
    slot.pp = 0;
    battle.emit('move:pp-change', { battlerIndex: user.battlerIndex, moveIndex: this.command.moveIndex, pp: 0 });
    battle.ctx.message('grudgeTookPp', { pokemon: viewOf(user), move: move.id });
  }

  /** A target that used Destiny Bond takes its attacker down when the attacker KOs it. */
  destinyBond(battle, user, target) {
    if (!target.isFainted() || !target.hasTag(VOLATILE.DESTINY_BOND) || user.isFainted()) return;
    if (target.side === user.side) return;
    const ctx = battle.ctx;
    ctx.message('tookFoeDown', { pokemon: viewOf(target), target: viewOf(user) });
    ctx.damage(viewOf(user), user.hp, { cause: 'destinyBond', source: viewOf(target) });
  }

  /**
   * The target is immune. Gen 1 treats that as a miss for the `miss` attrs (pokered
   * PrintMoveFailureText: Jump Kick crashes for 1 HP even against a Ghost type); Gen 2 and 3
   * skip the crash; from Gen 4 the user crashes again.
   */
  noEffect(battle, user, target, move, reason = 'TYPE', p = null) {
    battle.emit('move:no-effect', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id, reason });
    battle.message('doesntAffect', { target: battle.nameOf(target) });
    if (p && (battle.generation === 1 || battle.generation >= 4)) applyMoveAttrs('miss', p);
    return { hit: false, damage: 0 };
  }

  /** The move missed this target: text, then the `miss` attrs (crash damage). */
  miss(battle, user, target, move, p) {
    battle.emit('move:miss', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id });
    battle.message('attackMissed', { user: battle.nameOf(user) });
    if (p) applyMoveAttrs('miss', p);
    return { hit: false, damage: 0 };
  }
}

/** Power attrs that only set the move's type (no rng, no state): read before the move picks its targets. */
const TYPE_ATTRS = new Set(['HiddenPowerAttr', 'WeatherBallAttr']);

/**
 * A move's type as it will be used, for checks made before its targets (pokeemerald-expansion GetBattleMoveType in
 * CancelerWeatherPrimal): Normalize, Hidden Power's type, Weather Ball's.
 */
function usedMoveType(battle, user, move, base) {
  if (battle.generation >= 3 && battle.features.abilities && user.hasAbility('NORMALIZE')) return 'NORMAL';
  const p = { ...base, target: base.user, power: move.power, moveType: move.type, dmgMultiplier: 1 };
  for (const a of move.attrs ?? []) {
    if (TYPE_ATTRS.has(a.constructor.key) && a.canApply(p) !== false) a.apply(p);
  }
  return electrifiedType(battle, user, p.moveType);
}

/** Electrify makes the user's move Electric; Ion Deluge does it to every Normal move. */
function electrifiedType(battle, user, moveType) {
  if (user.hasTag(VOLATILE.ELECTRIFIED)) return 'ELECTRIC';
  return moveType === 'NORMAL' && battle.field.conditions[FIELD_CONDITION.ION_DELUGE] ? 'ELECTRIC' : moveType;
}

/**
 * Sturdy from abilityGen 5: a holder at full HP survives a hit that would knock it out with 1 HP,
 * unless the attacker breaks the mold.
 */
function sturdyHolds(battle, user, target) {
  return target.hp === target.maxHp && target.hasAbility('STURDY') && battle.features.abilities
    && Mechanics.feature(battle.rules, 'abilityGen') >= 5 && !Mechanics.hasMoldBreaker(user.abilityKeys);
}

function effectivenessMessage(battle, effectiveness) {
  if (effectiveness > 1) battle.message('superEffective');
  else if (effectiveness > 0 && effectiveness < 1) battle.message('notVeryEffective');
}

/** Synchronize for a battler another battler just statused (pokeemerald ABILITYEFFECT_SYNCHRONIZE). */
function synchronize(battle, battler) {
  const pending = battler.summon.synchronize;
  if (!pending) return;
  battler.summon.synchronize = null;
  const source = battle.field.battler(pending.sourceIndex);
  if (!source || battler.isFainted()) return;
  runAbility(battle, 'afterStatus', battler, { status: pending.status, source: viewOf(source) });
}
