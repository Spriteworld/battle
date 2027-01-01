import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { VOLATILE, getBall, escapeBlocker, hiddenPowerOf, userMoveType } from '@spriteworld/data';
import { choosableTargets } from '../moves/targeting.js';
import { LOCK_TAGS } from './MovePhase.js';
import { moveRestriction, RESTRICTION_TEXT } from '../moves/restrictions.js';
import { bagEffect, itemWouldFail } from '../items/bagItems.js';
import { positionOf, sideOfIndex, slotOfIndex } from '../field/BattleField.js';
import { bagCounts } from '../items/bag.js';
import { abilityName } from '../text/messages.js';
import { chooseCommand } from '../ai/EnemyAI.js';
import { teraOption } from './TerastallizePhase.js';

/**
 * Asks the player for one command per active battler (`request.kind === 'commands'`).
 *
 * Response: `{ commands: [cmd, …] }`, or a single `cmd` in singles.
 *   { type: 'fight', slot, moveIndex, target?, terastallize? }
                                                  moveIndex -1 = Struggle (only when no move can be chosen:
                                                  PP, Disable, Torment, Taunt, Imprison, Encore).
                                                  A slot with `continuing` (Gen 1 partial trapping) ignores
                                                  moveIndex / target: FIGHT continues the attack.
                                                  `terastallize: true` (a slot with `canTerastallize`, the type
                                                  it would become): it Terastallizes before moves this turn;
                                                  one slot per trainer
 *   { type: 'switch', slot, partyIndex }
 *   { type: 'item', slot, item, target?, moveIndex? }  a bag item: `target` is the party index for
                                                  medicine and PP items (default: the slot's Pokémon),
                                                  `moveIndex` the move for Ether-type items
 *   { type: 'ball', slot, item }                    throw a Poké Ball (`item`: 'poke_ball' …; see data getBall).
                                                  Allowed in trainer battles (the trainer blocks it, the ball is
                                                  used up); a wild battle needs exactly one foe standing
 *   { type: 'shift', slot }                         triples: an edge Pokémon (`canShift` on its slot) swaps
                                                  places with the centre ally; ordered like a priority-0 move
 *   { type: 'run' }                                 wild battles only; covers every slot
 *
 * Several trainers on the player's side (`player.trainers`): the request lists only the slots of trainers played
 * by a person (`controller: 'human'`), each with its `owner` and its trainer's `bag`; the engine picks the
 * commands of AI-played slots (EnemyAI, `ai` rng stream) when the response comes in. With no human slot the
 * phase doesn't ask. `battle.setController` rebuilds a pending request (refreshRequest).
 */
export default class CommandPhase extends Phase {
  static key = 'Command';

  start(battle) {
    for (const b of battle.field.player.activeBattlers()) {
      const locked = lockedCommand(b);
      if (locked) battle.commands.set(b.battlerIndex, locked);
    }
    return this.refreshRequest(battle);
  }

  /** Ask for the human slots; with none, the AI picks for every slot now. */
  refreshRequest(battle) {
    const request = buildCommandRequest(battle);
    if (request.slots.length === 0) {
      aiCommands(battle);
      return undefined;
    }
    return { request };
  }

  resume(battle, response) {
    const commands = validateCommands(battle, response);
    for (const c of commands) battle.commands.set(c.battlerIndex, c);
    // RUN covers every slot; otherwise the AI-played slots get their commands now.
    if (!commands.some(c => c.type === 'run')) aiCommands(battle);
    return undefined;
  }
}

/**
 * Commands for the player-side slots played by the AI (a trainer with `controller: 'ai'`): a Gen 1 binding
 * user continues its attack, otherwise EnemyAI picks a move and a foe. Locked slots already have theirs.
 */
export function aiCommands(battle) {
  const side = battle.field.player;
  side.slots.forEach((_, slot) => {
    const b = side.active(slot);
    if (!b || b.isFainted() || !side.isAi(slot) || battle.commands.has(b.battlerIndex)) return;
    battle.commands.set(b.battlerIndex, bindingCommand(b) ?? { ...chooseCommand(battle, b), battlerIndex: b.battlerIndex });
  });
}

/**
 * The command a battler must repeat this turn (recharge, second turn of a two-turn move,
 * rampage, Uproar, Bide, Gen 1 Rage and partial trapping), or null when it chooses freely.
 * @param {import('../field/Battler.js').default} b
 */
export function lockedCommand(b) {
  const last = b.summon.lastCommand;
  // Gen 1 Rage: the user keeps using Rage until it faints or the battle ends (pokered).
  const gen1Lock = b.generation === 1 && b.hasTag(VOLATILE.RAGE);
  // A battler held in the air by Sky Drop has no choice either; MovePhase skips its turn.
  if (!gen1Lock && !b.hasTag(VOLATILE.SKY_DROPPED) && !LOCK_TAGS.some(t => b.hasTag(t))) return null;
  return { type: 'fight', slot: slotOfIndex(b.battlerIndex), battlerIndex: b.battlerIndex, moveIndex: last?.moveIndex ?? 0, ...(last?.target !== undefined ? { target: last.target } : {}), ...(last?.calledMoveId != null ? { calledMoveId: last.calledMoveId } : {}) };
}

/**
 * Gen 1 Wrap / Bind / Clamp / Fire Spin user: FIGHT continues the attack, with no move choice
 * (pokered MainInBattleLoop skips MoveSelectionMenu while USING_TRAPPING_MOVE is set), but the
 * battle menu still offers switching and running. Returns that fight command, or null.
 * @param {import('../field/Battler.js').default} b
 */
export function bindingCommand(b) {
  const tag = b.generation === 1 ? b.getTag(VOLATILE.BINDING) : null;
  if (!tag) return null;
  const moveIndex = Math.max(0, b.moves.findIndex(m => m.id === tag.moveId));
  return { type: 'fight', slot: slotOfIndex(b.battlerIndex), battlerIndex: b.battlerIndex, moveIndex, target: tag.targetIndex };
}

/**
 * What keeps the player's battler in: data's escapeBlocker (pokeemerald IsRunningFromBattleImpossible).
 * Mean Look / Block, the binding moves and Ingrain stop both switching and running; so do a foe's
 * Shadow Tag, Arena Trap (not on Flying / Levitate) and Magnet Pull (Steel). Gen 3+ Smoke Ball and Run
 * Away still run, but don't switch.
 * @returns {{switch:(null|'fail'|object), run:(null|'fail'|object)}} each null, 'fail' or the trapper's view
 */
export function trapState(battle, b) {
  const v = battle.ctx.view(b);
  return { switch: escapeBlocker(battle.ctx, v, { switching: true }), run: escapeBlocker(battle.ctx, v) };
}

/** pokeemerald STRINGID_PREVENTSESCAPE: "X prevents escape with SHADOW TAG!" */
function preventsEscape(battle, by) {
  return `${battle.field.battler(by.battlerIndex).name} prevents escape with ${abilityName(by.ability)}!`;
}

const TRAP_ABILITIES = new Set(['SHADOW_TAG', 'ARENA_TRAP', 'MAGNET_PULL']);

/** A trapping ability's holder, for the request: `{ battlerIndex, ability }`, or null. */
function trapper(blocker) {
  if (!blocker || blocker === 'fail') return null;
  // The trapping one of its ability and its PokeRogue passive.
  const ability = [blocker.ability, blocker.passive].find(a => TRAP_ABILITIES.has(a)) ?? blocker.ability;
  return { battlerIndex: blocker.index, ability };
}

/**
 * Triples: an edge slot may Shift to the centre (Showdown `chooseShift`: not from the centre, and
 * trapping doesn't stop it).
 */
export function canShift(battle, slot) {
  const n = battle.field.player.slots.length;
  return battle.field.adjacency === 'line' && n === 3 && slot !== 1;
}

/** A move's type, as its user has it now: Tera Blast's Tera type, Ivy Cudgel's mask … (a Stellar one shows its own). */
function typeNow(battle, b, m) {
  const type = userMoveType(m.id, battle.ctx.view(b));
  return type && type !== 'STELLAR' ? type : m.def.type;
}

/** Hidden Power's type, power and category for a battler, for the request: `{ type, power, category }`, or null for another move. */
function hiddenPowerFor(battle, b, moveId) {
  const normalize = battle.generation >= 3 && battle.features.abilities && b.hasAbility('NORMALIZE');
  return hiddenPowerOf(moveId, battle.ctx.view(b).ivs, battle.rules, normalize ? 'NORMAL' : null);
}

/**
 * The commands request: one entry per human-played slot that chooses this turn. With several trainers on the
 * side each slot has its trainer's `bag` (and `owner` when trainers were given); otherwise the bag is `request.bag`.
 * @returns {{kind:'commands', turn:number, slots:object[], bag?:object[]}}
 */
export function buildCommandRequest(battle) {
  const side = battle.field.player;
  const slots = [];
  const perSlotBag = side.trainers.length > 1;
  side.slots.forEach((_, slot) => {
    const b = side.active(slot);
    if (!b || b.isFainted() || lockedCommand(b) || side.isAi(slot)) return;
    const trap = trapState(battle, b);
    const trappedBy = trapper(trap.switch) ?? trapper(trap.run);
    const moves = b.moves.map((m, moveIndex) => {
      const reason = moveRestriction(battle, b, moveIndex);
      const targets = choosableTargets(battle.field, b, m.def.target);
      const hidden = hiddenPowerFor(battle, b, m.id);
      return {
        moveIndex, id: m.id, name: m.name, type: typeNow(battle, b, m), category: m.def.category ?? null, pp: m.pp, maxPp: m.maxPp,
        target: m.def.target, disabled: reason !== null, reason,
        targets, targetPositions: targets.map(positionOf),
        ...(hidden ? { hiddenPower: hidden } : {}),
      };
    });
    const continuing = bindingCommand(b);
    slots.push({
      slot, battlerIndex: b.battlerIndex, side: side.index, name: b.name, ...side.ownerTag(slot),
      moves, struggle: !continuing && moves.every(m => m.disabled),
      ...(continuing ? { continuing: { moveIndex: continuing.moveIndex } } : {}),
      switchOptions: trap.switch ? [] : side.benchable(slot).map(p => p.partyIndex),
      canRun: !trap.run && battle.canRun(),
      ...(canShift(battle, slot) ? { canShift: true } : {}),
      ...(teraOption(battle, b) ? { canTerastallize: teraOption(battle, b) } : {}),
      ...(trappedBy ? { trappedBy } : {}),
      ...(perSlotBag ? { bag: bagOptions(battle, side.trainerOf(slot).id) } : {}),
    });
  });
  const ballTargets = ballTargetChoice(battle);
  return {
    kind: 'commands', turn: battle.turn, slots,
    ...(perSlotBag ? {} : { bag: bagOptions(battle) }),
    ...(ballTargets ? { ballTargets } : {}),
  };
}

/** Wild foes standing, in field order. */
const wildStanding = battle => (battle.type === 'wild' ? battle.field.enemy.activeBattlers().filter(b => !b.isFainted()) : []);

/**
 * Whether a ball may be thrown at any wild Pokémon of a horde, not just the last one standing (ruleset
 * `horde.catchWhenOneLeft` false).
 */
export const catchAnyInHorde = battle => battle.format === 'horde' && !battle.ruleset.horde.catchWhenOneLeft;

/**
 * The wild Pokémon a ball can be aimed at, for the request's `ballTargets` (battlerIndexes), or null when there
 * is no choice to make: only in a horde that allows catching any of them, with more than one standing.
 */
export function ballTargetChoice(battle) {
  const standing = wildStanding(battle);
  return catchAnyInHorde(battle) && standing.length > 1 ? standing.map(b => b.battlerIndex) : null;
}

/**
 * Bag items that can be used in this battle: `[{item, count, use, ppOne?}]` (`use: 'ball'` for Poké Balls;
 * `ppOne: true` for Ether-type items, which need a `moveIndex`).
 */
export function bagOptions(battle, owner = null) {
  const out = [];
  for (const [item, count] of Object.entries(bagCounts(battle.bagOf(owner)))) {
    if (count <= 0) continue;
    const ball = getBall(item, battle.generation);
    if (ball) {
      out.push({ item: ball.id, count, use: 'ball' });
      continue;
    }
    const effect = bagEffect(battle, item);
    if (effect && (effect.use !== 'escape' || battle.canFlee())) {
      out.push({ item: effect.id, count, use: effect.use, ...(effect.ppOne ? { ppOne: true } : {}) });
    }
  }
  return out;
}

/**
 * Check a ball command. Throws BattleError when the player has none left, it isn't a ball in this
 * generation, a wild battle has more than one foe standing (balls have no target choice: a horde is caught
 * from once one is left), or the foe is a boss with a shield left (boss segments; a Master Ball still works).
 * A horde whose ruleset has `horde.catchWhenOneLeft: false` takes a `target` (a battlerIndex from the request's
 * `ballTargets`) instead, needed while more than one is standing.
 */
function validateBall(battle, s, c, used) {
  const ball = getBall(c.item ?? c.itemId ?? '', battle.generation);
  if (!ball) throw new BattleError(`Slot ${s.slot}: ${c.item ?? c.itemId} is not a Poké Ball in generation ${battle.generation}`);
  const key = usedKey(battle, s, ball.id);
  if (battle.bagCount(ball.id, ownerOf(battle, s)) - (used.get(key) ?? 0) < 1) throw new BattleError(`No ${ball.id} left in the bag`);
  const standing = wildStanding(battle);
  const choice = ballTargetChoice(battle);
  let target = standing[0] ?? null;
  if (choice) {
    // A horde that allows catching any of them: the ball needs a target.
    if (!choice.includes(c.target)) {
      throw new BattleError(`Choose which wild Pokémon to throw the ball at (target: ${choice.join(', ')})`);
    }
    target = battle.field.battler(c.target);
  } else if (standing.length > 1) {
    throw new BattleError("Can't throw a ball while more than one wild Pokémon is out");
  }
  // Boss segments (PokeRogue): only a Master Ball catches a boss with a shield left.
  if (target?.boss?.segmentIndex > 0 && ball.id !== 'master_ball') {
    throw new BattleError('The target Pokémon is too strong to be caught! You need to weaken it first!');
  }
  used.set(key, (used.get(key) ?? 0) + 1);
  return { type: 'ball', slot: s.slot, battlerIndex: s.battlerIndex, item: ball.id, ...(choice ? { target: c.target } : {}) };
}

/** The trainer whose bag a slot's item comes from (several trainers), else null (the player's bag). */
const ownerOf = (battle, s) => (battle.field.player.trainers.length > 1 ? battle.field.player.trainerOf(s.slot).id : null);

/** Items chosen this turn are counted per bag. */
const usedKey = (battle, s, id) => `${ownerOf(battle, s) ?? ''}:${id}`;

/**
 * Check an item command and normalise it. Throws BattleError when the player has none left, it
 * can't be used here, or it "won't have any effect" (pokeemerald gText_WontHaveEffect: the item
 * is kept and nothing is chosen).
 */
function validateItem(battle, s, c, used) {
  const effect = bagEffect(battle, c.item ?? c.itemId ?? '');
  if (!effect) throw new BattleError(`Slot ${s.slot}: ${c.item ?? c.itemId} can't be used in battle`);
  const key = usedKey(battle, s, effect.id);
  if (battle.bagCount(effect.id, ownerOf(battle, s)) - (used.get(key) ?? 0) < 1) throw new BattleError(`No ${effect.id} left in the bag`);
  const user = battle.field.battler(s.battlerIndex);
  const cmd = { type: 'item', slot: s.slot, battlerIndex: s.battlerIndex, item: effect.id };
  if (effect.use === 'escape') {
    // Poké Doll / Fluffy Tail: wild battles only (pokeemerald ItemUseInBattle_Escape).
    if (!battle.canFlee()) {
      throw new BattleError(`Slot ${s.slot}: ${effect.id} can't be used ${battle.type === 'wild' ? 'in a boss battle' : 'against a Trainer'}`);
    }
  } else {
    let target = user;
    if (effect.use === 'medicine' || effect.use === 'pp') {
      const partyIndex = c.target ?? user.partyIndex;
      target = user.side.party[partyIndex];
      if (!target) throw new BattleError(`Slot ${s.slot}: no party member at index ${partyIndex}`);
      // Several trainers: an item is for the trainer's own Pokémon.
      if (ownerOf(battle, s) && target.owner !== user.owner) throw new BattleError(`Slot ${s.slot}: party index ${partyIndex} isn't your Pokémon`);
      cmd.target = partyIndex;
      if (effect.ppOne) {
        if (!target.moves[c.moveIndex]) throw new BattleError(`Slot ${s.slot}: ${effect.id} needs a moveIndex`);
        cmd.moveIndex = c.moveIndex;
      }
    }
    if (itemWouldFail(battle, effect, target, cmd.moveIndex)) throw new BattleError("It won't have any effect.");
  }
  used.set(key, (used.get(key) ?? 0) + 1);
  return cmd;
}

/**
 * Validate a commands response against the current state. Throws BattleError and changes
 * nothing when invalid.
 * @returns {object[]} normalised commands with battlerIndex attached
 */
export function validateCommands(battle, response) {
  const request = buildCommandRequest(battle);
  let list = response?.commands ?? (Array.isArray(response) ? response : [response]);
  if (!Array.isArray(list) || list.some(c => !c || typeof c !== 'object')) throw new BattleError('commands must be objects');

  const run = list.find(c => c.type === 'run');
  if (run) {
    if (!request.slots.length || !request.slots[0].canRun) {
      const by = battle.canRun() && request.slots[0]?.trappedBy;
      if (by) throw new BattleError(preventsEscape(battle, by));
      throw new BattleError(battle.type === 'wild' && battle.isBossBattle() ? "Can't run from a boss battle" : "Can't run from this battle");
    }
    const first = request.slots[0];
    return [{ type: 'run', slot: first.slot, battlerIndex: first.battlerIndex }];
  }

  // Singles: slot defaults to 0.
  if (request.slots.length === 1) list = list.map(c => ({ slot: request.slots[0].slot, ...c }));

  const out = [];
  const switchingTo = new Set();
  const itemsUsed = new Map();
  const terastallizing = new Set();
  for (const s of request.slots) {
    const c = list.find(x => x.slot === s.slot);
    if (!c) throw new BattleError(`Missing command for slot ${s.slot}`);
    if (c.terastallize && c.type !== 'fight') throw new BattleError(`Slot ${s.slot}: only a move can Terastallize`);
    if (c.type === 'fight') {
      const tera = !!c.terastallize;
      if (tera) {
        if (!s.canTerastallize) throw new BattleError(`Slot ${s.slot}: ${s.name} can't Terastallize`);
        const key = battle.field.battler(s.battlerIndex).owner ?? '';
        if (terastallizing.has(key)) throw new BattleError('Only one Pokémon can Terastallize');
        terastallizing.add(key);
      }
      const continuing = bindingCommand(battle.field.battler(s.battlerIndex));
      if (continuing) {
        out.push(continuing);
        continue;
      }
      if (s.struggle) {
        out.push({ type: 'fight', slot: s.slot, battlerIndex: s.battlerIndex, moveIndex: -1, ...(tera ? { terastallize: true } : {}) });
        continue;
      }
      const mv = s.moves[c.moveIndex];
      if (!mv) throw new BattleError(`Slot ${s.slot}: no move at index ${c.moveIndex}`);
      if (mv.disabled) throw new BattleError(`Slot ${s.slot}: ${mv.name} ${RESTRICTION_TEXT[mv.reason]}`);
      let target = c.target;
      if (mv.targets.length) {
        if (target === undefined) target = mv.targets.find(t => sideOfIndex(t) !== sideOfIndex(s.battlerIndex)) ?? mv.targets[0];
        if (!mv.targets.includes(target)) throw new BattleError(`Slot ${s.slot}: ${mv.name} can't target ${target}`);
      } else {
        target = undefined;
      }
      const cmd = { type: 'fight', slot: s.slot, battlerIndex: s.battlerIndex, moveIndex: c.moveIndex };
      if (target !== undefined) cmd.target = target;
      if (tera) cmd.terastallize = true;
      out.push(cmd);
    } else if (c.type === 'switch') {
      if (s.trappedBy && !s.switchOptions.length) throw new BattleError(preventsEscape(battle, s.trappedBy));
      if (!s.switchOptions.includes(c.partyIndex)) throw new BattleError(`Slot ${s.slot}: can't switch to party index ${c.partyIndex}`);
      if (switchingTo.has(c.partyIndex)) throw new BattleError(`Party index ${c.partyIndex} chosen twice`);
      switchingTo.add(c.partyIndex);
      out.push({ type: 'switch', slot: s.slot, battlerIndex: s.battlerIndex, partyIndex: c.partyIndex });
    } else if (c.type === 'shift') {
      if (!s.canShift) throw new BattleError(`Slot ${s.slot} can't shift`);
      out.push({ type: 'shift', slot: s.slot, battlerIndex: s.battlerIndex });
    } else if (c.type === 'item') {
      out.push(validateItem(battle, s, c, itemsUsed));
    } else if (c.type === 'ball') {
      out.push(validateBall(battle, s, c, itemsUsed));
    } else {
      throw new BattleError(`Unknown command type "${c.type}"`);
    }
  }
  return out;
}
