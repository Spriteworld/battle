import { Mechanics, getBall } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { bagCounts } from '../items/bag.js';
import { genKey } from '../items/bagItems.js';
import { ballContext, criticalCapture } from './CapturePhase.js';

/**
 * A won raid (ruleset `raid.catchOnWin`, wild raids): every trainer on the player's side who has a Poké Ball
 * gets one throw at the beaten boss. Queued by Battle.end('win') before BattleEndPhase; the outcome stays 'win'.
 *
 * Request: `{ kind: 'catch', pokemon: {species, name, level}, trainers: [{ owner, name, balls: [{item, count}] }] }`,
 * one entry per human-played trainer with a ball. Response: `{ catches: [{ owner, item }] }` (`item: null` to
 * pass), or `{ item }` when one trainer is asked. AI-played trainers throw their first ball. With nobody to ask
 * the throws happen at once.
 *
 * Throws go in trainer order, each rolled by data's rollCatch as if the boss had 1 HP and no status (rng
 * `catch`), or caught for certain with `options.alwaysCatch`. Each one emits `catch:throw`, `catch:shake`s and `catch:success` or `catch:fail`, all with `owner`
 * and the boss's `side` / `partyIndex` (it has left the field). Each success is a catch for that trainer
 * (`result.catches`, `result.trainers[].caught`): the boss's spec with full HP, no status and no boss settings.
 */
export default class RaidCatchPhase extends Phase {
  static key = 'RaidCatch';

  start(battle) {
    /** The beaten boss. */
    this.boss = battle.field.enemy.party[0];
    battle.message('raidCatchChance', { pokemon: this.boss.name });
    return this.refreshRequest(battle);
  }

  /** Trainers with at least one ball: `[{trainer, balls}]`. */
  throwers(battle) {
    const gen = battle.generation;
    return battle.field.player.trainers.map(trainer => {
      const balls = Object.entries(bagCounts(battle.bagOf(trainer.id)))
        .filter(([item, count]) => count > 0 && getBall(item, gen))
        .map(([item, count]) => ({ item: getBall(item, gen).id, count }));
      return { trainer, balls };
    }).filter(t => t.balls.length);
  }

  refreshRequest(battle) {
    const humans = this.throwers(battle).filter(t => t.trainer.controller === 'human');
    if (!humans.length) {
      this.throwAll(battle, new Map());
      return undefined;
    }
    const { boss } = this;
    return {
      request: {
        kind: 'catch',
        pokemon: { species: boss.species.id, name: boss.name, level: boss.level },
        trainers: humans.map(({ trainer, balls }) => ({ owner: trainer.id, name: trainer.name, balls })),
      },
    };
  }

  resume(battle, response) {
    const humans = this.throwers(battle).filter(t => t.trainer.controller === 'human');
    let list = response?.catches;
    if (!list && humans.length === 1 && response && 'item' in response) list = [{ owner: humans[0].trainer.id, item: response.item }];
    if (!Array.isArray(list)) throw new BattleError('catch response needs `catches: [{ owner, item }]` (item null to pass)');
    const picks = new Map();
    for (const { trainer, balls } of humans) {
      const c = list.find(x => x?.owner === trainer.id);
      if (!c || !('item' in c)) throw new BattleError(`Missing a choice for ${trainer.id} (item, or null to pass)`);
      if (c.item === null) {
        picks.set(trainer.id, null);
        continue;
      }
      const ball = getBall(c.item, battle.generation);
      if (!ball || !balls.some(b => b.item === ball.id)) throw new BattleError(`${trainer.id} has no ${c.item}`);
      picks.set(trainer.id, ball.id);
    }
    this.throwAll(battle, picks);
  }

  /** Every trainer with a ball throws (humans as `picks` says, AI its first ball). */
  throwAll(battle, picks) {
    let caught = 0;
    for (const { trainer, balls } of this.throwers(battle)) {
      const item = trainer.controller === 'human' ? picks.get(trainer.id) ?? null : balls[0].item;
      if (item && this.throwBall(battle, trainer, item)) caught++;
    }
    if (!caught) battle.message('raidCatchNone', { pokemon: this.boss.name });
  }

  /** @returns {boolean} caught */
  throwBall(battle, trainer, item) {
    const gen = battle.generation;
    const { boss } = this;
    const side = battle.field.player;
    const ball = getBall(item, gen);
    const owner = { owner: trainer.id };
    const at = { side: boss.side.index, partyIndex: boss.partyIndex };
    battle.takeBagItem(ball.id, trainer.id);
    battle.message('ballUsed', { player: trainer.name, item: ball.name });
    const thrower = side.party.find(b => b.owner === trainer.id) ?? side.party[0];
    const roll = battle.config.options.alwaysCatch ? { caught: true, shakes: 4, critical: false } : Mechanics.rollCatch({
      catchRate: boss.species.catchRate ?? 255,
      ball: ball.id,
      hp: 1,
      maxHp: boss.maxHp,
      status: null,
      ballContext: ballContext(battle, thrower, boss),
      criticalCapture: criticalCapture(battle),
    }, battle.rng.port('catch'), battle.rules, battle.rng.port('criticalCatch'));
    const { caught, shakes, critical = false } = roll;
    battle.emit('catch:throw', { ...owner, battlerIndex: -1, ball: ball.id, target: -1, ...at, critical });
    for (let shake = 1; shake <= Math.min(3, shakes); shake++) battle.emit('catch:shake', { ...owner, target: -1, ...at, shake });
    if (!caught) {
      battle.emit('catch:fail', { ...owner, target: -1, ...at, ball: ball.id, shakes, critical });
      battle.message(genKey(`ballShakes${shakes}`, gen));
      return false;
    }
    const spec = boss.toSpec();
    spec.hp = boss.maxHp;
    spec.status = null;
    delete spec.statusTurns;
    delete spec.boss;
    const entry = { spec, ball: ball.id, metLevel: boss.level, owner: trainer.id };
    battle.catches.push(entry);
    battle.emit('catch:success', { ...owner, target: -1, ...at, ball: ball.id, species: spec.species, critical });
    battle.message(genKey('ballCaught', gen), { pokemon: boss.name });
    return true;
  }
}
