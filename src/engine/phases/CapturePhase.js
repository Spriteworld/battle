import { Mechanics, getBall } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import { genKey } from '../items/bagItems.js';
import { slotOfIndex } from '../field/BattleField.js';
import ExpPhase from './ExpPhase.js';

const DITTO = 132;

/**
 * The player throws a Poké Ball (`{type:'ball'}` command). Runs with items, switching and
 * running, before any move. The ball is used up whatever happens (pokered, pokecrystal and
 * pokeemerald all take it out of the bag before the throw).
 *
 * - Trainer battle: "The TRAINER blocked the BALL!" / "Don't be a thief!" (`catch:blocked`).
 * - `options.canCatch === false`: the Pokémon dodges (pokered's ghost text; `catch:blocked`).
 * - `options.alwaysCatch`: every ball catches with full wobbles and no roll (pokefirered's
 *   BATTLE_TYPE_OLD_MAN_TUTORIAL / Pokédude battles, in Cmd_handleballthrow).
 * - Otherwise data's `Mechanics.rollCatch` (Gen 1 pokered ItemUseBall, Gen 2 pokecrystal
 *   PokeBallEffect, Gen 3 pokeemerald Cmd_handleballthrow) gives the wobbles: one `catch:shake`
 *   each, then `catch:success` (battle ends, outcome `caught`) or `catch:fail` with its text.
 *
 * Critical capture (the `criticalCapture` battle feature, default Gen 5+): rolled on the
 * `criticalCatch` stream before the shake checks; `catch:throw` says `critical: true` and one
 * shake check decides the catch (one wobble either way). The chance grows with
 * `player.caughtCount` and doubles with `player.catchingCharm`. Mainline shows no text for it.
 *
 * Catch EXP (the `catchExp` battle feature, default Gen 6+; pokeemerald-expansion B_EXP_CATCH): after
 * "Gotcha!", the Pokémon that faced the caught one get its EXP as for a knock-out (ExpPhase, before the battle's
 * end). Not with `options.exp: false`, and not for a raid catch (the boss's knock-out already gave it).
 *
 * The caught Pokémon keeps its HP, status and held item. Gen 1/2 bug: a transformed Pokémon is
 * caught as a Ditto.
 *
 * A horde whose ruleset allows catching any of them (`horde.catchWhenOneLeft: false`): the ball goes to the
 * command's `target` (the first wild Pokémon standing if that one is gone). Caught while others are still
 * standing, the Pokémon leaves the field (`battler.caught`, its slot empty) and the battle goes on; every catch
 * is in `result.catches`.
 */
export default class CapturePhase extends Phase {
  static key = 'Capture';

  constructor(battler, command) {
    super();
    this.battler = battler;
    this.command = command;
  }

  start(battle) {
    if (this.battler.isFainted() || !this.battler.isActive()) return;
    const gen = battle.generation;
    const ball = getBall(this.command.item, gen);
    const thrower = this.battler.battlerIndex;
    battle.takeBagItem(ball.id, this.battler.owner);
    battle.message('ballUsed', { player: battle.playerName, item: ball.name });

    const standing = battle.field.enemy.activeBattlers().filter(b => !b.isFainted());
    const chosen = this.command.target != null ? battle.field.battler(this.command.target) : null;
    const target = standing.includes(chosen) ? chosen : standing[0];
    const wild = battle.field.enemy.wild;
    const canCatch = wild && target && battle.config.options.canCatch !== false;
    // The roll comes first so `catch:throw` can say whether the throw is critical.
    const roll = !canCatch ? null : battle.config.options.alwaysCatch ? { caught: true, shakes: 4, critical: false } : Mechanics.rollCatch({
      catchRate: target.species.catchRate ?? 255,
      ball: ball.id,
      hp: target.hp,
      maxHp: target.maxHp,
      status: target.status,
      ballContext: ballContext(battle, this.battler, target),
      criticalCapture: criticalCapture(battle),
    }, battle.rng.port('catch'), battle.rules, battle.rng.port('criticalCatch'));
    const critical = roll?.critical ?? false;
    // A ball that won't reach the Pokémon says so on the throw (`blocked`), so a scene bounces it off instead of
    // drawing the Pokémon in; `catch:blocked` (with its reason and text) follows.
    const blocked = !wild ? 'trainer' : target && battle.config.options.canCatch === false ? 'dodged' : null;
    battle.emit('catch:throw', {
      battlerIndex: thrower, ball: ball.id, target: target?.battlerIndex ?? -1, critical, ...(blocked ? { blocked } : {}),
    });

    if (!wild) {
      battle.emit('catch:blocked', { ball: ball.id, reason: 'trainer' });
      battle.message(genKey('ballBlocked', gen));
      battle.message('ballDontBeAThief');
      return;
    }
    if (!target) return;
    if (battle.config.options.canCatch === false) {
      battle.emit('catch:blocked', { ball: ball.id, reason: 'dodged', target: target.battlerIndex });
      battle.message('ballDodged');
      return;
    }

    const { caught, shakes } = roll;
    for (let shake = 1; shake <= Math.min(3, shakes); shake++) battle.emit('catch:shake', { target: target.battlerIndex, shake });

    if (!caught) {
      battle.emit('catch:fail', { target: target.battlerIndex, ball: ball.id, shakes, critical });
      battle.message(genKey(`ballShakes${shakes}`, gen));
      return;
    }

    const spec = target.toSpec();
    // Gen 1/2 bug: the species byte of a transformed Pokémon reads as Ditto (pokered / pokecrystal),
    // with the faithfulBugsGen1 or faithfulBugsGen2 battle feature.
    const dittoBug = Mechanics.feature(battle.rules, 'faithfulBugsGen1') || Mechanics.feature(battle.rules, 'faithfulBugsGen2');
    if (dittoBug && target.summon.saved?.species) {
      spec.species = DITTO;
      delete spec.forme;
    }
    battle.caught = { spec, ball: ball.id, metLevel: target.level, ...this.battler.side.ownerTag(this.battler) };
    battle.catches.push(battle.caught);
    const others = standing.filter(b => b !== target).length;
    battle.emit('catch:success', {
      target: target.battlerIndex, ball: ball.id, species: spec.species, critical, ...(others ? { remaining: others } : {}),
    });
    battle.message(genKey('ballCaught', gen), { pokemon: target.name });
    const exp = Mechanics.feature(battle.rules, 'catchExp') && battle.config.options.exp !== false
      ? new ExpPhase(target, [...target.summon.participants]) : null;
    if (!others) {
      battle.end('caught');
      if (exp) battle.queue.addFirst(exp); // before BattleEndPhase
      return;
    }
    // A horde catch with others still standing: the caught Pokémon leaves the field; the battle goes on.
    target.caught = true;
    battle.field.vacate(target.side, slotOfIndex(target.battlerIndex));
    if (exp) battle.queue.add(exp);
  }
}

/**
 * Critical capture params for data's rollCatch, or undefined when the battle has none.
 * @param {import('../Battle.js').default} battle
 */
export function criticalCapture(battle) {
  const { player } = battle.config;
  // The criticalCapture battle feature (default Gen 5+; any generation can turn it on).
  if (!Mechanics.hasCriticalCapture(battle.rules)) return undefined;
  return {
    caughtCount: player.caughtCount ?? player.caughtSpecies?.length ?? 0,
    catchingCharm: player.catchingCharm === true,
  };
}

/**
 * What the special balls look at (data's BallContext).
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} thrower - The player's Pokémon in the throwing slot
 * @param {import('../field/Battler.js').default} target
 */
export function ballContext(battle, thrower, target) {
  const { player, field } = battle.config;
  const species = target.species;
  const caughtSpecies = (player.caughtSpecies ?? []).map(s => String(s).toLowerCase());
  return {
    types: target.types,
    level: target.level,
    // pokeemerald battleTurnCounter: 0 on the first turn.
    turn: Math.max(0, battle.turn - 1),
    caughtBefore: caughtSpecies.includes(String(species.id)) || caughtSpecies.includes(String(species.species).toLowerCase()),
    underwater: battle.field.terrain === 'UNDERWATER',
    fishing: field.fishing === true,
    weight: species.weight ?? 0,
    species: species.id,
    gender: target.gender,
    playerLevel: thrower.level,
    playerSpecies: thrower.species.id,
    playerGender: thrower.gender,
  };
}
