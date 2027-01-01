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
 * With an Exp. Share that covers the whole party (`expShare` other than 'hold-item'), those that didn't take part are told
 * in one line, after the ones that did: "The rest of the team gained N EXP. Points!" (Gen 6 on). Their level-ups follow it.
 * The `levelCap` battle feature stops EXP and levels there; a Pokémon at the cap only gets its EVs / stat exp.
 * One that fights at another level (`battleLevel`) gains, grows and learns by its own.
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
      trainer: !foe.wild,
      expShareOn: battle.expShareOn,
      receivers: party.map(b => ({
        participant: this.participants.has(b.partyIndex),
        expShare: b.holdEffect === 'EXP_SHARE',
        luckyEgg: b.holdEffect === 'LUCKY_EGG',
        traded: !!b.spec.traded,
        fainted: b.isFainted(),
        level: b.ownLevel,
      })),
    }, battle.rules);

    const capped = b => b.levelCap < 100 && b.ownLevel >= b.levelCap;
    const rest = battle.features.expShare === 'hold-item' ? []
      : grants.filter(g => !this.participants.has(g.index) && !capped(party[g.index]));
    const together = rest.length > 1 ? new Set(rest) : new Set();
    const ordered = [...grants.filter(g => !together.has(g)), ...together];

    for (const grant of ordered) {
      const b = party[grant.index];
      if (capped(b)) {
        b.gainEffort(grant);
        continue;
      }
      if (!together.has(grant)) {
        battle.message('gainedExp', { pokemon: b.name, boosted: grant.boosted ? ' a boosted' : '', exp: grant.exp });
      } else if (grant === rest[0]) {
        // Boosts and level gaps can give each its own amount: then it's the most any of them got.
        const most = Math.max(...rest.map(g => g.exp));
        battle.message(rest.every(g => g.exp === most) ? 'restGainedExp' : 'restGainedExpUpTo', { exp: most });
      }
      b.gainEffort(grant);
      b.gainExp(grant.exp);
      battle.emit('exp:gain', {
        partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, amount: grant.exp, boosted: grant.boosted,
        exp: b.exp, level: b.ownLevel, expLevel: b.expView().expLevel, expNext: b.expView().expNext,
      });
      yield* this.levelUp(battle, b);
    }
  }

  *levelUp(battle, b) {
    if (b.ownLevel >= b.levelCap || b.expLevel <= b.ownLevel) return;
    if (battle.generation >= 3) {
      while (b.ownLevel < b.levelCap && b.expLevel > b.ownLevel) {
        this.grow(battle, b, b.ownLevel + 1);
        yield* this.learnMoves(battle, b, b.ownLevel);
      }
      return;
    }
    const from = b.ownLevel;
    this.grow(battle, b, b.expLevel);
    const levels = battle.generation === 2 ? range(from + 1, b.ownLevel) : [b.ownLevel];
    for (const level of levels) yield* this.learnMoves(battle, b, level);
  }

  grow(battle, b, level) {
    const oldLevel = b.ownLevel;
    const { oldStats, stats } = b.growTo(level);
    const { place } = battle.config.field;
    b.friendship = Mechanics.levelUpFriendship(b.friendship, {
      holdEffect: b.holdEffect, ball: b.spec.ball, atMetLocation: !!place && b.spec.metLocation === place,
    }, battle.rules);
    battle.message('grewToLevel', { pokemon: b.name, level: b.ownLevel });
    battle.emit('level:up', {
      partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, oldLevel, level: b.ownLevel,
      oldStats, stats, hp: b.hp, maxHp: b.battleLevel == null ? stats.hp : b.maxHp, ...b.expView(),
      ...(b.battleLevel == null ? {} : { battleLevel: b.battleLevel }),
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
      const { forget } = yield {
        kind: 'learnMove', partyIndex: b.partyIndex, battlerIndex: b.battlerIndex, pokemon: b.name, ...b.side.ownerTag(b),
        moveId, moveName: name, moveType: def.type, moveCategory: def.category, movePp: def.pp,
        moves: b.baseMoves.map((m, index) => ({
          index, id: m.id, name: moveName(m.def), type: m.def.type, category: m.def.category, pp: m.pp, maxPp: m.maxPp,
          forgettable: !isHmMove(m.id, battle.rules),
        })),
      };
      if (forget === null) {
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
