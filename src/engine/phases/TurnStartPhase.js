import { Mechanics, getMoveDef, Abilities, STATUS, VOLATILE, FIELD_CONDITION } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import Phase from '../core/Phase.js';
import MovePhase from './MovePhase.js';
import SwitchPhase from './SwitchPhase.js';
import AttemptRunPhase from './AttemptRunPhase.js';
import ItemPhase from './ItemPhase.js';
import CapturePhase from './CapturePhase.js';
import EndTurnPhase from './EndTurnPhase.js';
import ResidualPhase from './ResidualPhase.js';
import AbilityCheckPhase from './AbilityCheckPhase.js';
import ShiftPhase from './ShiftPhase.js';
import WildFleePhase from './WildFleePhase.js';
import TerastallizePhase from './TerastallizePhase.js';
import { byFieldOrder, slotOfIndex } from '../field/BattleField.js';

const STRUGGLE_ID = 165;
const RAGE_ID = 99;
/** Running, items, balls and switching all act before any move (pokeemerald: before priority). */
const NON_MOVE_PRIORITY = 100;

const GRASSY_GLIDE_ID = 803;
/** Move id → the tag it puts on its user before anyone moves. */
const TURN_TRAPS = {
  690: { tag: VOLATILE.BEAK_BLAST, text: 'heatedBeak' },
  704: { tag: VOLATILE.SHELL_TRAP, text: 'setShellTrap' },
};

/**
 * Orders the turn's commands and queues their phases.
 * Gen 1–7: order is fixed here at the start of the turn (no dynamic speed).
 * Before any action (pokeemerald CheckFocusPunch_ClearVarsBeforeTurnStarts): battlers about to
 * use Focus Punch tighten their focus (by battlerIndex, asleep ones excepted), then Rage ends for
 * battlers that did not choose Rage (Gen 2+; Gen 1 Rage locks the user in).
 * Gen 1/2 queue a ResidualPhase after every action.
 * A boss's extra actions (`battle.extraCommands`, actionsPerTurn) are ordered like any other
 * action; Focus Punch and Rage look at its first command only.
 * Fight commands with `terastallize` queue a TerastallizePhase each after the non-move actions and before the
 * first move (Showdown orders `terastallize` after `switch`), fastest first, ties in field order.
 */
export default class TurnStartPhase extends Phase {
  static key = 'TurnStart';

  /**
   * Quick Claw: Gen 2 rolls each holder (BattleRandom < 60), Gen 3 compares the turn's one
   * random number (gRandomTurnNumber, label `quickClaw`) against 0xFFFF·20/100. The number is
   * rolled only when someone holds a Quick Claw. No text in Gen 2–3.
   */
  rollQuickClaws(battle, actions) {
    const holders = actions.filter(a => a.battler.holdEffect === 'QUICK_CLAW');
    if (!holders.length) return;
    const rng = battle.rng.port('quickClaw');
    const turnRandom = battle.generation >= 3 ? rng.int(65536) : undefined;
    for (const a of holders) {
      a.quickClaw = Mechanics.rollQuickClaw(
        { holdEffect: a.battler.holdEffect, holdParam: a.battler.holdParam }, rng, battle.generation, turnRandom,
      );
    }
  }

  start(battle) {
    const field = { weather: battle.ctx.weather };
    const actions = [];
    const commands = [...battle.commands.values(), ...(battle.extraCommands ?? [])];
    for (const command of commands) {
      const { battlerIndex } = command;
      const battler = battle.field.battler(battlerIndex);
      if (!battler) continue;
      let priority = NON_MOVE_PRIORITY;
      if (command.type === 'fight') {
        const def = command.moveIndex < 0 ? getMoveDef(STRUGGLE_ID, battle.rules) : battler.moves[command.moveIndex].def;
        // Prankster (Gen 5): +1 for status moves.
        priority = (def.priority ?? 0) + (battle.features.abilities ? Mechanics.abilityPriority(battler.abilityKeys, def) : 0);
        // Grassy Glide: +1 for a user on the ground in Grassy Terrain.
        if (def.id === GRASSY_GLIDE_ID && battle.ctx.fieldTerrain === FIELD_CONDITION.GRASSY_TERRAIN
          && battle.ctx.isGrounded(viewOf(battler))) priority += 1;
      } else if (command.type === 'shift') {
        // Showdown orders a shift among the moves, at priority 0 (battle-queue.ts `shift: 200`).
        priority = 0;
      } else if (command.type === 'flee') {
        // A roamer flees among the moves, at priority 0 (pokefirered GetWhoStrikesFirst: no move chosen).
        priority = 0;
      }
      // Stall (Gen 4): moves after the rest of its priority bracket.
      const last = command.type === 'fight' && battle.features.abilities && battler.hasAbility('STALL');
      // Trick Room: the slowest goes first within a priority bracket.
      const speed = battler.effectiveSpeed(field) * (battle.field.conditions[FIELD_CONDITION.TRICK_ROOM] ? -1 : 1);
      actions.push({ battler, command, priority, speed, last });
    }
    this.rollQuickClaws(battle, actions);

    const ordered = Mechanics.orderActions(actions, battle.rng.port('turnOrder'));
    /** battlerIndexes in action order (pokeemerald gBattlerByTurnOrder; Snatch checks in this order) */
    battle.turnOrder = ordered.map(a => a.battler.battlerIndex);
    // A boss's actions: whichever comes first in turn order is its turn; the later ones are extras.
    const seen = new Set();
    for (const a of ordered) {
      if (seen.has(a.battler.battlerIndex)) a.command = { ...a.command, extra: true };
      else if (a.command.extra) a.command = { ...a.command, extra: false };
      seen.add(a.battler.battlerIndex);
    }
    const firstActions = actions.filter(a => !a.command.extra);
    this.focusPunch(battle, firstActions);
    this.setTraps(battle, firstActions);
    if (battle.generation >= 2) this.clearRage(battle, firstActions);
    const tera = actions.filter(a => a.command.type === 'fight' && a.command.terastallize && !a.command.extra)
      .sort((a, b) => b.speed - a.speed || byFieldOrder(a.battler, b.battler));
    const queueTera = () => {
      for (const { battler } of tera.splice(0)) battle.queue.add(new TerastallizePhase(battler));
    };
    for (const { battler, command, priority } of ordered) {
      if (priority < NON_MOVE_PRIORITY) queueTera();
      if (command.type === 'run') battle.queue.add(new AttemptRunPhase(battler));
      else if (command.type === 'item') battle.queue.add(new ItemPhase(battler, command));
      else if (command.type === 'ball') battle.queue.add(new CapturePhase(battler, command));
      else if (command.type === 'switch') battle.queue.add(new SwitchPhase(battler.side, command.slot, command.partyIndex));
      else if (command.type === 'flee') battle.queue.add(new WildFleePhase(battler));
      else if (command.type === 'shift') battle.queue.add(new ShiftPhase(battler));
      else battle.queue.add(new MovePhase(battler, command));
      // Gen 1/2: poison, burn, Leech Seed (Nightmare, Curse) after each side's action.
      if (battle.generation <= 2) battle.queue.add(new ResidualPhase(battler.side, slotOfIndex(battler.battlerIndex)));
      // Gen 3: pending Intimidate / Trace and Forecast after each action.
      else battle.queue.add(new AbilityCheckPhase());
    }
    queueTera();
    battle.queue.add(new EndTurnPhase());
  }

  /** The move a fight command will use, or null. */
  static chosenMove(battler, command) {
    if (command.type !== 'fight') return null;
    return command.moveIndex < 0 ? STRUGGLE_ID : battler.moves[command.moveIndex]?.id ?? null;
  }

  focusPunch(battle, actions) {
    const setUp = actions
      .filter(({ battler, command }) => (battler.status !== STATUS.SLEEP || battle.features.legendsStatus) && !Abilities.isLoafing(viewOf(battler))
        && getMoveDef(TurnStartPhase.chosenMove(battler, command) ?? STRUGGLE_ID, battle.rules).effect === 'FOCUS_PUNCH')
      .sort((a, b) => byFieldOrder(a.battler, b.battler));
    for (const { battler } of setUp) battle.ctx.message('tighteningFocus', { pokemon: viewOf(battler) });
  }

  /** Beak Blast heats up and Shell Trap is set before anyone moves; both last until the turn ends. */
  setTraps(battle, actions) {
    const setUp = actions
      .map(({ battler, command }) => ({ battler, trap: TURN_TRAPS[TurnStartPhase.chosenMove(battler, command)] }))
      .filter(({ battler, trap }) => trap && battler.status !== STATUS.SLEEP)
      .sort((a, b) => byFieldOrder(a.battler, b.battler));
    for (const { battler, trap } of setUp) {
      battle.ctx.addTag(viewOf(battler), trap.tag, {}, { silent: true });
      battle.ctx.message(trap.text, { pokemon: viewOf(battler) });
    }
  }

  clearRage(battle, actions) {
    for (const { battler, command } of actions) {
      if (battler.hasTag(VOLATILE.RAGE) && TurnStartPhase.chosenMove(battler, command) !== RAGE_ID) {
        battle.ctx.removeTag(viewOf(battler), VOLATILE.RAGE, { silent: true });
      }
    }
  }
}
