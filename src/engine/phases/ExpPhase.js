import { Mechanics, getLevelUpMoves, getMoveDef, isHmMove } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { moveName } from '../text/messages.js';

/**
 * EXP for a fainted foe, then level-ups and level-up moves (pokeemerald Cmd_getexp + BattleScript_LevelUp,
 * pokecrystal GiveExperiencePoints, pokered GainExperience). Queued by FaintPhase, and by CapturePhase for a
 * caught Pokémon (the `catchExp` battle feature).
 *
 * For each grant (data splitExp, in the game's order): "X gained N EXP. Points!", EVs / stat exp, then
 * - Gen 3: one level at a time, each with "grew to LV. N!" and that level's moves;
 * - Gen 2: one "grew to" for the final level, then the moves of every level passed;
 * - Gen 1: one "grew to", then the final level's moves only (pokered's skipped-levels quirk).
 * The `levelCap` battle feature stops EXP and levels there; a Pokémon at the cap only gets its EVs / stat exp.
 * A move it already knows is skipped. With four moves the battle suspends with a `learnMove` request:
 * `{ forget: 0–3 }` replaces that move, `{ forget: null }` gives up the new one.
 *
 * A Pokémon of an AI-played trainer (`player.trainers`) isn't asked: it gives up the new move. The request has
 * `owner` when trainers were given.
 *
 * Once no FaintPhase / ExpPhase is left in the queue it checks for the battle's end (as FaintPhase does).
 */
export default class ExpPhase extends Phase {
  static key = 'Exp';

  /**
   * @param {import('../field/Battler.js').default} foe - The fainted (or caught) enemy battler
   * @param {Set<number>|number[]} participants - Player party indexes that faced it (taken before it left the field)
   */
  constructor(foe, participants) {
    super();
    this.foe = foe;
    this.participants = new Set(participants);
    this.request = null;
  }

  start(battle) {
    this.it = this.run(battle);
    return this.drive(battle, undefined);
  }

  resume(battle, response) {
    const req = this.request;
    if (!req) throw new BattleError('No move to learn');
    if (!response || !('forget' in response)) throw new BattleError('learnMove response needs `forget` (a move index, or null)');
    const { forget } = response;
    if (forget !== null) {
      const move = req.moves.find(m => m.index === forget);
      if (!move) throw new BattleError(`No move in slot ${forget}`);
      if (!move.forgettable) throw new BattleError("HM moves can't be forgotten now");
    }
    return this.drive(battle, response);
  }

  /** setController: a pending question whose Pokémon is now AI-played is answered (it gives up the move). */
  refreshRequest(battle) {
    if (this.request && this.aiOwned(battle, this.request)) return this.drive(battle, { forget: null });
    return { request: this.request };
  }

  aiOwned(battle, req) {
    const side = battle.field.player;
    return side.isAiOwned(side.party[req.partyIndex]);
  }

  drive(battle, input) {
    let { value, done } = this.it.next(input);
    while (!done && this.aiOwned(battle, value)) ({ value, done } = this.it.next({ forget: null }));
    if (!done) {
      this.request = value;
      return { request: value };
    }
    this.request = null;
    if (battle.queue.find(p => p.key === 'Faint' || p.key === 'Exp')) return undefined;
    battle.checkEnd();
    return undefined;
  }

  // ─── Steps ────────────────────────────────────────────────────────────────

  *run(battle) {
    const foe = this.foe;
    const party = battle.field.player.party;
    const grants = Mechanics.splitExp({
      baseExp: foe.species.baseExp ?? 0,
      level: foe.level,
      baseStats: foe.species.baseStats,
      evYield: foe.species.evYield,
      trainer: battle.type === 'trainer',
      expShareOn: battle.expShareOn,
      receivers: party.map(b => ({
        participant: this.participants.has(b.partyIndex),
        expShare: b.holdEffect === 'EXP_SHARE',
        luckyEgg: b.holdEffect === 'LUCKY_EGG',
        traded: !!b.spec.traded,
        fainted: b.isFainted(),
        level: b.level,
      })),
    }, battle.rules);

    for (const grant of grants) {
      const b = party[grant.index];
      if (b.levelCap < 100 && b.level >= b.levelCap) {
        b.gainEffort(grant);
        continue;
      }
      battle.message('gainedExp', { pokemon: b.name, boosted: grant.boosted ? ' a boosted' : '', exp: grant.exp });
      b.gainEffort(grant);
      b.gainExp(grant.exp);
      battle.emit('exp:gain', {
        partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, amount: grant.exp, boosted: grant.boosted,
        exp: b.exp, level: b.level, expLevel: b.expView().expLevel, expNext: b.expView().expNext,
      });
      yield* this.levelUp(battle, b);
    }
  }

  *levelUp(battle, b) {
    if (b.level >= b.levelCap || b.expLevel <= b.level) return;
    if (battle.generation >= 3) {
      while (b.level < b.levelCap && b.expLevel > b.level) {
        this.grow(battle, b, b.level + 1);
        yield* this.learnMoves(battle, b, b.level);
      }
      return;
    }
    const from = b.level;
    this.grow(battle, b, b.expLevel);
    const levels = battle.generation === 2 ? range(from + 1, b.level) : [b.level];
    for (const level of levels) yield* this.learnMoves(battle, b, level);
  }

  grow(battle, b, level) {
    const oldLevel = b.level;
    const { oldStats, stats } = b.setLevel(level);
    b.friendship = Mechanics.levelUpFriendship(b.friendship, { holdEffect: b.holdEffect, ball: b.spec.ball }, battle.rules);
    battle.message('grewToLevel', { pokemon: b.name, level: b.level });
    battle.emit('level:up', {
      partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, oldLevel, level: b.level,
      oldStats, stats, hp: b.hp, maxHp: stats.hp, ...b.expView(),
    });
  }

  *learnMoves(battle, b, level) {
    for (const moveId of getLevelUpMoves(b.baseSpecies.id, level, battle.rules)) {
      if (b.knowsMove(moveId)) continue;
      const def = getMoveDef(moveId, battle.rules);
      if (!def) continue;
      const name = moveName(def);
      if (b.baseMoves.length < 4) {
        const { slot } = b.learnMove(moveId);
        battle.message('learnedMove', { pokemon: b.name, move: name });
        this.learned(battle, b, def, slot, null);
        continue;
      }
      battle.message('tryToLearnMove1', { pokemon: b.name, move: name });
      battle.message('tryToLearnMove2', { pokemon: b.name });
      battle.message('tryToLearnMove3', { move: name });
      const { forget } = yield {
        kind: 'learnMove', partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, pokemon: b.name, ...b.side.ownerTag(b),
        moveId, moveName: name, moveType: def.type, movePp: def.pp,
        moves: b.baseMoves.map((m, index) => ({
          index, id: m.id, name: moveName(m.def), type: m.def.type, pp: m.pp, maxPp: m.maxPp,
          forgettable: !isHmMove(m.id, battle.rules),
        })),
      };
      if (forget === null) {
        battle.message('stopLearningMove', { move: name });
        battle.message('didNotLearnMove', { pokemon: b.name, move: name });
        battle.emit('move:not-learned', { partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, moveId, moveName: name });
        continue;
      }
      const { forgot } = b.learnMove(moveId, forget);
      battle.message('poof');
      battle.message('forgotMove', { pokemon: b.name, move: moveName(forgot.def) });
      battle.message('andEllipsis');
      battle.message('learnedMove', { pokemon: b.name, move: name });
      this.learned(battle, b, def, forget, forgot);
    }
  }

  learned(battle, b, def, slot, forgot) {
    battle.emit('move:learned', {
      partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, moveId: def.id, moveName: moveName(def), moveSlot: slot,
      forgotMoveId: forgot?.id ?? null, moves: b.baseMoves.map(m => ({ id: m.id, name: m.name, pp: m.pp, maxPp: m.maxPp })),
    });
  }
}

const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
