import { Mechanics } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { genKey } from '../items/bagItems.js';
import { format } from '../text/messages.js';
import { criticalCapture } from './CapturePhase.js';

/** What the player can do in a Safari turn, in menu order (BALL, BAIT / ROCK, RUN). */
export const SAFARI_COMMANDS = Object.freeze(['ball', 'bait', 'rock', 'run']);

/** The ball the zone lends out. It isn't an item of any generation's bag, so it has no `getBall` entry. */
const SAFARI_BALL = Object.freeze({ id: 'safari_ball', name: 'SAFARI BALL' });

/**
 * One turn of a Safari Zone battle (`config.safari`), in place of the command, move and end-of-turn phases: no
 * Pokémon of the player's is out. Asks for `{ kind: 'safari', balls, pokemon, commands }`, answered with
 * `{ type: 'ball' | 'bait' | 'rock' | 'run' }`, then the wild Pokémon flees or stays (pokefirered
 * battle_main.c, HandleAction_SafariZoneBallThrow … HandleAction_WatchesCarefully; the numbers are data's
 * `Mechanics.safari*`).
 *
 * The wild Pokémon decides whether to flee as the turn opens, before the player's choice (the opponent's controller
 * picks its action while the menu is up), so bait or a rock changes the odds from the next turn on.
 *
 * Running always works and says nothing. Missing with the last ball ends the battle at once (outcome `noSafariBalls`).
 */
export default class SafariPhase extends Phase {
  static key = 'Safari';

  start(battle) {
    const { safari } = battle;
    const wild = battle.field.enemy.active(0);
    this.flees = Mechanics.rollSafariFlee(safari.encounter, battle.rng.port('safariFlee'));
    return {
      request: { kind: 'safari', turn: battle.turn, balls: safari.balls, pokemon: wild.name, commands: [...SAFARI_COMMANDS] },
    };
  }

  resume(battle, response) {
    const type = response?.type;
    if (!SAFARI_COMMANDS.includes(type)) throw new BattleError(`A Safari turn takes ${SAFARI_COMMANDS.join(', ')} (got ${type})`);
    const wild = battle.field.enemy.active(0);
    if (type === 'run') {
      battle.emit('run:success', { battlerIndex: 0 });
      battle.end('run');
      return;
    }
    if (type === 'ball') {
      if (battle.safari.noRoom) throw new BattleError(format('safariBoxFull'));
      this.throwBall(battle, wild);
    } else {
      this.throwFood(battle, wild, type);
    }
    if (battle.ended) return;
    this.wildTurn(battle, wild);
  }

  /** A SAFARI BALL: the catch roll at the rate bait and rocks have made it. */
  throwBall(battle, wild) {
    const { safari } = battle;
    const gen = battle.generation;
    const ball = SAFARI_BALL.id;
    safari.balls -= 1;
    battle.emit('safari:balls', { balls: safari.balls });
    battle.message('ballUsed', { player: battle.playerName, item: SAFARI_BALL.name });
    const { caught, shakes, critical = false } = battle.config.options.alwaysCatch ? { caught: true, shakes: 4 } : Mechanics.rollCatch({
      catchRate: Mechanics.safariCatchRate(safari.encounter),
      ball,
      hp: wild.hp,
      maxHp: wild.maxHp,
      status: wild.status,
      criticalCapture: criticalCapture(battle),
    }, battle.rng.port('catch'), battle.rules, battle.rng.port('criticalCatch'));
    const target = wild.battlerIndex;
    battle.emit('catch:throw', { battlerIndex: 0, ball, target, critical });
    for (let shake = 1; shake <= Math.min(3, shakes); shake++) battle.emit('catch:shake', { target, shake });
    if (caught) {
      battle.caught = { spec: wild.toSpec(), ball, metLevel: wild.level };
      battle.catches.push(battle.caught);
      battle.emit('catch:success', { target, ball, species: battle.caught.spec.species, critical });
      battle.message(genKey('ballCaught', gen), { pokemon: wild.name });
      battle.end('caught');
      return;
    }
    battle.emit('catch:fail', { target, ball, shakes, critical });
    battle.message(genKey(`ballShakes${shakes}`, gen));
    if (safari.balls > 0) return;
    battle.message('safariOutOfBalls');
    battle.end('noSafariBalls');
  }

  /** Bait or a rock: text, then the throw. */
  throwFood(battle, wild, type) {
    const { safari } = battle;
    const change = type === 'bait' ? Mechanics.throwBait : Mechanics.throwRock;
    safari.encounter = change(safari.encounter, battle.rng.port('safariTurns'));
    battle.message(type === 'bait' ? 'safariThrewBait' : 'safariThrewRock', { player: battle.playerName, pokemon: wild.name });
    battle.emit('safari:throw', { battlerIndex: 0, target: wild.battlerIndex, thrown: type });
  }

  /** The wild Pokémon flees, as it decided at the start of the turn, or stays and reacts. */
  wildTurn(battle, wild) {
    if (this.flees) {
      battle.emit('run:success', { battlerIndex: wild.battlerIndex });
      battle.message('wildFled', { pokemon: wild.name });
      battle.end('fled');
      return;
    }
    const { state, reaction } = Mechanics.safariReaction(battle.safari.encounter);
    battle.safari.encounter = state;
    battle.message(REACTION_TEXT[reaction], { pokemon: wild.name });
    battle.emit('safari:reaction', { battlerIndex: wild.battlerIndex, reaction });
    battle.emit('turn:end', {});
  }
}

const REACTION_TEXT = { watching: 'safariWatching', angry: 'safariAngry', eating: 'safariEating' };
