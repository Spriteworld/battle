import { sendOutLine } from './field/trainerLines.js';
import { Mechanics, getHeldItem, getLevelUpEvolution } from '@spriteworld/data';
import BattleRng from './core/BattleRng.js';
import EventLog from './core/EventLog.js';
import PhaseQueue from './core/PhaseQueue.js';
import BattleContext from './core/BattleContext.js';
import BattleError from './core/BattleError.js';
import BattleSide from './field/BattleSide.js';
import BattleField, { slotOfIndex } from './field/BattleField.js';
import { initBossSegments, BOSS_FORMATS } from './field/bossSegments.js';
import { initPassives } from './field/passives.js';
import { normalizeConfig, CONTROLLERS } from './config.js';
import { bagPort, bagCounts, bagItemId } from './items/bag.js';
import { format, battlerName, LEGENDS_STATUS_TEXT } from './text/messages.js';
import { switchInAbility, switchOutAbility } from './abilities/abilities.js';
import { switchInItem } from './items/heldItems.js';
import EncounterPhase from './phases/EncounterPhase.js';
import TurnInitPhase from './phases/TurnInitPhase.js';
import BattleEndPhase from './phases/BattleEndPhase.js';
import RaidCatchPhase from './phases/RaidCatchPhase.js';
import { partyFaints } from './field/faintRecord.js';
import { raidRules } from './field/raid.js';
import { entryHazards } from './field/entryHazards.js';
import { withPositions } from './core/eventPositions.js';
import { buildCommandRequest } from './phases/CommandPhase.js';

/**
 * Headless battle. Synchronous and deterministic: the same config (seed included) and the
 * same responses always produce the same event log.
 *
 *   const battle = new Battle(config);
 *   let { events, request } = battle.start();
 *   while (request.kind !== 'end') ({ events, request } = battle.submit(response));
 *
 * Outcomes: 'win', 'lose', 'draw', 'run', 'fled', 'caught', 'noSafariBalls'.
 * Request kinds: 'commands', 'safari', 'switch', 'learnMove', 'catch', 'end' (docs/Integration.md).
 */
export default class Battle {
  /** @param {import('./config.js').BattleConfig} config */
  constructor(config) {
    this.config = normalizeConfig(config);
    // The config as it was at the start: bags are changed in place as items are used, so serialize() can't
    // copy them later. (A { list, remove } bag adapter has nothing to copy: it serializes as an empty bag.)
    this._startConfig = clone(this.config);
    const { generation, rules, format: fmt, layout, type, seed, player, enemy, field, trainers, ownersTagged } = this.config;
    /** The generation number; the engine's own per-gen branches read it. */
    this.generation = generation;
    /** The generation with its battle features (docs/BattleFeatures.md); data lookups take it. */
    this.rules = rules;
    /** The resolved battle features. */
    this.features = rules.features;
    /** The world's battle ruleset, resolved (data resolveRuleset): formats, option defaults, per-format settings. */
    this.ruleset = this.config.ruleset;
    this.format = fmt;
    this.type = type;
    this.rng = new BattleRng(seed);
    this.log = new EventLog();
    this.queue = new PhaseQueue();

    this.field = new BattleField([
      new BattleSide({
        ...player, index: 0, party: trainers.flatMap(t => t.party), tagOwners: ownersTagged,
        allowEmpty: !!this.config.safari,
        trainers: trainers.map(({ id, name, controller, ai, aiFlags, party }) => ({ id, name, controller, ai, aiFlags, size: party.length })),
      }, layout.player, rules),
      new BattleSide({ ...enemy, index: 1, wild: type === 'wild' }, layout.enemy, rules),
    ], { adjacency: layout.adjacency });
    initBossSegments(this);
    initPassives(this); // after the boss segments: bosses always have their passive
    /** One boost per owned badge stat (player.badges, badgeBoosts feature); null with none. */
    this.badgeBoostBase = Mechanics.badgeBoostCounts(player.badges, rules);
    if (this.badgeBoostBase) for (const b of this.field.sides[0].party) b.badgeBoostBase = this.badgeBoostBase;
    this.field.weather = field.weather ?? null;
    /** The map's weather: strong winds from it need no Pokémon to keep them up (tryClearPrimalWeather). */
    this.field.mapWeather = this.field.weather;
    this.field.terrain = field.terrain ?? null;
    /** Each player-side trainer's real bag by trainer id; items are taken out of it as they are used. */
    this.bags = new Map(trainers.map(t => [t.id, bagPort(t.bag)]));
    /** The first trainer's bag (player.bag with one trainer). */
    this.bag = this.bags.get(trainers[0].id);
    /** Pay Day coins scattered so far (picked up, ×prizeMultiplier, after a win). */
    this.money = 0;
    /** Set by BattleEndPhase on a win: the prize (enemy.prizeMoney) and Pay Day money given, each after the multiplier. */
    this.prizeMoney = 0;
    this.payDayMoney = 0;
    /**
     * A Safari Zone battle (config.safari): the balls left, whether there's room for a catch, and data's encounter
     * state (`Mechanics.safariEncounter`); null in any other.
     */
    this.safari = this.config.safari ? startSafari(this.config.safari, this.field.enemy.party[0]) : null;
    /** A Pokémon Tower ghost (config.ghost): `{ unveiled }`; null in any other battle. The disguise is the Battler's. */
    this.ghost = this.config.ghost ?? null;
    if (this.ghost) this.field.enemy.party[0].disguised = true;
    /** Prize money multiplier (Amulet Coin: 2). */
    this.prizeMultiplier = 1;
    /** Last damage any move dealt (pokered wDamage; Gen 1 Counter). */
    this.lastMoveDamage = 0;

    this.field.onRelease = (b, tag) => this.emit('volatile:remove', { battlerIndex: b.battlerIndex, tag });
    /** data/'s ctx port: the only way attrs change battle state. */
    this.ctx = new BattleContext(this);
    this.turn = 0;
    /** @type {Map<number, object>} commands for the current turn by battlerIndex */
    this.commands = new Map();
    /** @type {object[]} a boss's extra fight commands this turn (actionsPerTurn; EnemyCommandPhase) */
    this.extraCommands = [];
    /** Every accepted response, in order (for replay). */
    this.commandLog = [];
    this.pending = null;
    this.started = false;
    this.ended = false;
    this.outcome = null;
    this.result = null;
    /** Set by CapturePhase: `{spec, ball, metLevel}`. */
    this.caught = null;
    /** Every catch this battle, in order (several in a horde that allows catching any of them). */
    this.catches = [];
    /** The enemy trainer's mid-battle lines already said (field/trainerLines.js). */
    this.trainerLinesSaid = new Set();
  }

  get playerName() {
    return this.config.player.name;
  }

  /** Whether the foe is a ghost nobody can identify: no fighting it (pokefirered IS_BATTLE_TYPE_GHOST_WITHOUT_SCOPE). */
  get ghostVeiled() {
    return !!this.ghost && !this.ghost.unveiled;
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /** Run until the first request. */
  start() {
    if (this.started) throw new BattleError('Battle already started');
    this.started = true;
    this.queue.add(new EncounterPhase());
    return this._run();
  }

  /**
   * Answer the pending request. Throws BattleError (and changes nothing) when the response
   * is invalid.
   */
  submit(response) {
    if (!this.pending) throw new BattleError(this.ended ? 'Battle is over' : 'No request is pending');
    const { phase } = this.pending;
    const out = phase.resume(this, response);
    this.commandLog.push(clone(response));
    this.pending = null;
    if (out?.request) return this._suspend(phase, out.request);
    return this._run();
  }

  /** The request waiting for an answer, or null. */
  get request() {
    return this.pending?.request ?? (this.ended && this.result ? { kind: 'end', result: this.result } : null);
  }

  /** Plain snapshot of the battle. */
  getState() {
    return {
      turn: this.turn, generation: this.generation, format: this.format, type: this.type,
      ended: this.ended, outcome: this.outcome,
      ...(this.features.legendsStatus ? { legendsStatus: true } : {}),
      ...(this.safari ? { safari: { balls: this.safari.balls } } : {}),
      ...(this.ghost ? { ghost: { ...this.ghost } } : {}),
      field: {
        weather: this.field.weather, terrain: this.field.terrain,
        conditions: this.field.sides.map(sd => clone(sd.conditions)),
        fieldConditions: clone(this.field.conditions),
      },
      sides: this.field.sides.map(s => ({
        index: s.index, name: s.name, wild: s.wild, slots: [...s.slots],
        party: s.party.map(b => ({ ...b.view(), ...s.ownerTag(b), ...(b.reviveTurn != null ? { reviveTurn: b.reviveTurn } : {}) })),
        ...(s.tagOwners ? { trainers: s.trainers.map(({ id, name, controller }) => ({ id, name, controller })) } : {}),
      })),
    };
  }

  /** Config plus responses: enough to rebuild the battle with `Battle.replay`. */
  serialize() {
    return { config: clone(this._startConfig), commandLog: clone(this.commandLog) };
  }

  /**
   * Rebuild a battle by feeding the same responses again.
   * @returns {Battle}
   */
  static replay(config, commandLog) {
    const battle = new Battle(config);
    battle.start();
    for (const response of commandLog) {
      if (response?.setController) battle.setController(response.setController.trainer, response.setController.controller);
      else if (response?.swapMoves) battle.swapMoves(response.swapMoves.partyIndex, response.swapMoves.a, response.swapMoves.b);
      else battle.submit(response);
    }
    return battle;
  }

  // ─── Helpers used by phases ───────────────────────────────────────────────

  emit(type, payload) {
    return this.log.emit(type, withPositions(payload));
  }

  /** Emit a `message` event from a template key. */
  message(name, params) {
    const key = (this.features.legendsStatus && LEGENDS_STATUS_TEXT[name]) || name;
    return this.log.emit('message', { key, text: format(key, params) });
  }

  nameOf(battler) {
    return battlerName(battler);
  }

  /**
   * Whether the player's Exp. Share is on, for the `expShare` battle feature's 'key-item' (the Exp. Share is in the
   * bag) and 'toggle' modes; `player.expShare: false` switches it off. Ignored by 'hold-item' and 'always-on'.
   */
  get expShareOn() {
    if (this.config.player.expShare === false) return false;
    return this.features.expShare !== 'key-item' || this.bagCount('exp_share') > 0;
  }

  /** A trainer's bag port by id (player side), the first trainer's for null or an unknown id. */
  bagOf(owner = null) {
    return (owner != null && this.bags.get(owner)) || this.bag;
  }

  /** How many of a bag item the player (or the trainer `owner`) has left. */
  bagCount(item, owner = null) {
    return bagCounts(this.bagOf(owner))[bagItemId(item)] ?? 0;
  }

  /** Take one item out of the player's (or the trainer `owner`'s) bag: an `item` or `ball` command was carried out. */
  takeBagItem(item, owner = null) {
    this.bagOf(owner).remove(bagItemId(item));
  }

  /**
   * Hand a player-side trainer to a person ('human') or the engine ('ai'), as when someone drops out of a raid
   * and the AI takes over their Pokémon, or joins back. Emits `trainer:controller` and is recorded in the
   * command log (Battle.replay plays it back). A pending request is rebuilt for the human slots left; when there
   * are none the battle carries on at once. Throws BattleError for an unknown trainer or controller.
   * @param {string} trainerId
   * @param {'human'|'ai'} controller
   * @returns {{events:object[], request:object|null}}
   */
  setController(trainerId, controller) {
    if (!this.started) throw new BattleError('Battle has not started');
    if (this.ended && !this.pending) throw new BattleError('Battle is over');
    const trainer = this.field.player.trainer(trainerId);
    if (!trainer) throw new BattleError(`No trainer "${trainerId}" on the player's side`);
    if (!CONTROLLERS.includes(controller)) throw new BattleError(`controller must be ${CONTROLLERS.join(' or ')}`);
    if (trainer.controller === controller) return { events: this.log.drain(), request: this.request };
    trainer.controller = controller;
    this.commandLog.push({ setController: { trainer: trainerId, controller } });
    this.emit('trainer:controller', { trainer: trainerId, controller });
    if (!this.pending) return { events: this.log.drain(), request: this.request };
    const { phase } = this.pending;
    if (typeof phase.refreshRequest !== 'function') return { events: this.log.drain(), request: this.request };
    const out = phase.refreshRequest(this);
    this.pending = null;
    if (out?.request) return this._suspend(phase, out.request);
    return this._run();
  }

  /**
   * Swap two moves of a player-side party Pokémon (the summary's MOVES page), while the player chooses commands:
   * see Battler.swapMoves. Takes no turn. The pending request's move lists are updated in place, so a menu already
   * holding the request shows the new order; a fight command already set for the battler (a locked-in move)
   * follows its move. Throws BattleError (and changes nothing) when the swap isn't allowed.
   * @param {number} partyIndex
   * @param {number} a
   * @param {number} b
   * @returns {{events:object[], request:object|null}}
   */
  swapMoves(partyIndex, a, b) {
    if (this.pending?.request?.kind !== 'commands') throw new BattleError('Moves can only be reordered while choosing commands');
    const mon = this.field.player.party[partyIndex];
    if (!mon) throw new BattleError(`No Pokémon at party index ${partyIndex}`);
    mon.swapMoves(a, b);
    const set = mon.isActive() ? this.commands.get(mon.battlerIndex) : null;
    if (set?.type === 'fight' && Number.isInteger(set.moveIndex) && set.moveIndex >= 0) {
      set.moveIndex = set.moveIndex === a ? b : set.moveIndex === b ? a : set.moveIndex;
    }
    this.commandLog.push({ swapMoves: { partyIndex, a, b } });
    const fresh = buildCommandRequest(this);
    for (const slot of this.pending.request.slots) {
      const now = fresh.slots.find(s => s.slot === slot.slot);
      if (!now) continue;
      slot.moves = now.moves;
      slot.struggle = now.struggle;
      if (now.continuing) slot.continuing = now.continuing;
    }
    return { events: this.log.drain(), request: this.request };
  }

  /**
   * A boss battle: the `boss` or `raid` format, or an enemy party with a boss (boss segments). Like a
   * trainer battle there is no escaping it (see canFlee).
   */
  isBossBattle() {
    return BOSS_FORMATS.has(this.format) || this.field.enemy.party.some(b => b.boss);
  }

  /**
   * Whether a battle can end by someone leaving it: a wild battle that isn't a boss battle. Off,
   * the RUN command, escape items (Poké Doll), Teleport, and Roar / Whirlwind ending the battle are
   * all refused, as against a trainer.
   */
  canFlee() {
    return this.type === 'wild' && !this.isBossBattle();
  }

  /**
   * Whether RUN is offered. A raid has its own rule (ruleset `raid.canRun`, default off; `options.canRun`
   * overrides it): running leaves the raid, so it always works.
   */
  canRun() {
    if (this.format === 'raid') return this.config.options.canRun === true;
    return this.canFlee() && this.config.options.canRun !== false;
  }

  /**
   * Place a party member in a slot, with text and a `switch:in` event, then entry hazards.
   * `silent`: no "Go! X!" (Roar prints its own); `batonPass`: see BattleField.place.
   */
  sendOut(side, slot, partyIndex, { silent = false, batonPass = false, substitute = null, deferAbilities = false } = {}) {
    sendOutLine(this, side, partyIndex);
    switchOutAbility(this, side.active(slot));
    const b = this.field.place(side, slot, partyIndex, { batonPass, substitute });
    b.battleData.participated = true;
    if (!silent) {
      if (side.isPlayer) this.message('playerSentOut', { pokemon: b.name });
      else this.message('trainerSentOut', { trainer: side.name ?? 'TRAINER', pokemon: b.name });
    }
    this.emit('switch:in', { ...b.view(), slot });
    this.entryHazards(b);
    if (!deferAbilities) {
      switchInAbility(this, b);
      switchInItem(this, b);
    }
    return b;
  }

  /**
   * Move a battler to another slot of its side (a triple's Shift, and auto-centring), swapping with
   * whoever is there: "X moved to the center!" and `switch:shift`. This turn's order follows the
   * Pokémon. Nothing comes in or leaves, so there are no switch-in effects.
   * @param {import('./field/Battler.js').default} battler
   * @param {number} slot - the slot it moves to
   */
  shift(battler, slot) {
    this.swapPlaces(battler, slot, 'movedToCenter');
  }

  /**
   * Swap a battler with whoever stands in another slot of its side (Shift, Ally Switch), with `text`.
   * Attacks still to come this turn hit whoever now stands where they were aimed.
   */
  swapPlaces(battler, slot, text, params = {}) {
    const side = battler.side;
    const from = battler.battlerIndex;
    const other = side.active(slot);
    const { a, b } = this.field.swapSlots(side, slotOfIndex(from), slot);
    const swap = i => (i === a ? b : i === b ? a : i);
    this.turnOrder = (this.turnOrder ?? []).map(swap);
    this.message(text, { pokemon: this.nameOf(battler), ...params });
    this.emit('switch:shift', {
      battlerIndex: battler.battlerIndex, from, partyIndex: battler.partyIndex,
      otherPartyIndex: other && !other.isFainted() ? other.partyIndex : null,
    });
  }

  /**
   * What a newcomer meets (field/entryHazards.js): Healing Wish, then Spikes, Stealth Rock, Toxic Spikes and
   * Sticky Web.
   */
  entryHazards(b) {
    entryHazards(this, b);
  }

  /** End the battle if a side has no Pokémon left. */
  checkEnd() {
    const playerOut = !this.field.player.hasUsable();
    const enemyOut = !this.field.enemy.hasUsable();
    if (playerOut && enemyOut) this.end('draw');
    else if (playerOut) this.end('lose');
    else if (enemyOut) this.end('win');
  }

  /**
   * Stop the battle: drop queued phases and queue BattleEndPhase. A won wild raid with `raid.catchOnWin` first
   * gives everyone a throw at the boss (RaidCatchPhase).
   */
  end(outcome) {
    if (this.ended) return;
    this.ended = true;
    this.outcome = outcome;
    this.queue.clear();
    if (outcome === 'win' && this.type === 'wild' && raidRules(this)?.catchOnWin) this.queue.add(new RaidCatchPhase());
    this.queue.add(new BattleEndPhase(outcome));
  }

  /** What a roaming Pokémon keeps between meetings (pokefirered UpdateRoamerHPStatus): HP and status, not PP. */
  roamerLeft() {
    const { hp, status, statusTurns } = this.field.enemy.party[0].toSpec();
    return { hp, status, ...(statusTurns != null ? { statusTurns } : {}) };
  }

  buildResult(outcome) {
    const side = this.field.player;
    const won = outcome === 'win';
    // Level-up evolutions after a win, or after a catch (catch EXP; pokeemerald-expansion evolves on B_OUTCOME_CAUGHT too).
    const evolutions = won || outcome === 'caught' ? this.pendingEvolutions() : [];
    // Several trainers (player.trainers): each one's share, party indexes counted within its own party.
    const trainers = this.config.ownersTagged ? side.trainers.map(t => {
      const own = side.party.filter(b => b.owner === t.id);
      const local = new Map(own.map((b, i) => [b.partyIndex, i]));
      return {
        id: t.id, name: t.name, controller: t.controller,
        party: own.map(b => b.toSpec()),
        expGained: own.map(b => b.battleData.expGained),
        faints: partyFaints(own),
        pendingEvolutions: evolutions.filter(e => local.has(e.partyIndex)).map(e => ({ ...e, partyIndex: local.get(e.partyIndex) })),
        caught: this.catches.filter(c => c.owner === t.id),
      };
    }) : null;
    const left = {
      // A Safari Zone battle: how many SAFARI BALLs are left.
      ...(this.safari ? { safariBalls: this.safari.balls } : {}),
      // A roaming Pokémon: how it left, for the next time it is met.
      ...(this.config.roamer ? { roamer: this.roamerLeft() } : {}),
    };
    if (trainers) {
      // The top-level party / EXP / evolutions are the first human trainer's (the one playing this game).
      const me = trainers.find(t => t.controller === 'human') ?? trainers[0];
      return {
        outcome, turns: this.turn, seed: this.config.seed,
        party: me.party,
        caught: outcome === 'caught' ? this.caught : null,
        catches: [...this.catches],
        money: won ? this.prizeMoney + this.payDayMoney : 0,
        prizeMoney: won ? this.prizeMoney : 0,
        payDayMoney: won ? this.payDayMoney : 0,
        prizeMultiplier: this.prizeMultiplier,
        expGained: me.expGained,
        faints: me.faints,
        pendingEvolutions: me.pendingEvolutions,
        ...left,
        trainers,
      };
    }
    return {
      outcome,
      turns: this.turn,
      seed: this.config.seed,
      party: this.field.player.party.map(b => b.toSpec()),
      caught: outcome === 'caught' ? this.caught : null,
      // Every Pokémon caught, whatever the outcome: a horde catch can come before a win or a run.
      catches: [...this.catches],
      // What the game adds to the player's money: prize + Pay Day, both ×prizeMultiplier (BattleEndPhase).
      money: outcome === 'win' ? this.prizeMoney + this.payDayMoney : 0,
      prizeMoney: outcome === 'win' ? this.prizeMoney : 0,
      payDayMoney: outcome === 'win' ? this.payDayMoney : 0,
      prizeMultiplier: this.prizeMultiplier,
      expGained: this.field.player.party.map(b => b.battleData.expGained),
      // How each one still down went down.
      faints: partyFaints(this.field.player.party),
      pendingEvolutions: evolutions,
      ...left,
    };
  }

  /**
   * Party Pokémon that levelled up in this battle and now meet a level-up evolution (all three games
   * evolve only after a win: pokered EvolutionAfterBattle, pokecrystal EvolveAfterBattle, pokeemerald
   * battle_main.c). The consumer plays the evolution; the engine doesn't change the species.
   * @returns {Array<{partyIndex:number, species:number, into:number, method:string, alsoCreates?:number}>}
   */
  pendingEvolutions() {
    const out = [];
    for (const b of this.field.player.party) {
      if (!b.battleData.leveledUp) continue;
      const own = b.ownStats();
      const evo = getLevelUpEvolution(b.baseSpecies.id, {
        level: b.ownLevel, friendship: b.friendship, attack: own.attack, defense: own.defense,
        personality: b.spec.personality, beauty: b.spec.beauty,
        holdEffect: getHeldItem(b.partyItem, this.generation)?.holdEffect ?? null,
        timeOfDay: this.config.field.timeOfDay,
      }, this.rules);
      if (evo) {
        out.push({
          partyIndex: b.partyIndex, species: b.baseSpecies.id, into: evo.target, method: evo.method,
          ...(evo.alsoCreates ? { alsoCreates: evo.alsoCreates } : {}),
        });
      }
    }
    return out;
  }

  // ─── Loop ─────────────────────────────────────────────────────────────────

  _run() {
    const request = this._advance();
    return { events: this.log.drain(), request };
  }

  _suspend(phase, request) {
    this.pending = { phase, request };
    this.emit('request', { kind: request.kind });
    return { events: this.log.drain(), request };
  }

  _advance() {
    for (;;) {
      const phase = this.queue.next();
      if (!phase) {
        if (this.ended) return { kind: 'end', result: this.result };
        if (this.turn >= this.config.options.maxTurns) {
          this.end('draw');
          continue;
        }
        this.queue.add(new TurnInitPhase());
        continue;
      }
      const out = phase.start(this);
      if (out?.request) {
        this.pending = { phase, request: out.request };
        this.emit('request', { kind: out.request.kind });
        return out.request;
      }
    }
  }
}

/** The state of a Safari battle against `wild`, from the config's `safari`. */
function startSafari({ balls, fleeRate, noRoom }, wild) {
  const { id, catchRate = 255 } = wild.species;
  return {
    balls, noRoom,
    encounter: Mechanics.safariEncounter({ catchRate, fleeRate: fleeRate ?? Mechanics.SAFARI_FLEE_RATES[id] ?? 0 }),
  };
}

const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
