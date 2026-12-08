import Battle from './Battle.js';
import BattleError from './core/BattleError.js';

/**
 * A battle that plays itself: a driver (`start` / `submit` / `getState`, what BattleScene takes in place of a
 * config) that answers the player's requests from a script, so the scene shows a demonstration with no menus.
 * pokefirered's Old Man catching tutorial (BATTLE_TYPE_OLD_MAN_TUTORIAL) is the model: the game owns nothing in it,
 * so the result says `scripted: true` and a game writes none of it back (no party, money, catches or Pokédex).
 *
 * ```js
 * const driver = new ScriptedBattle({
 *   type: 'wild', seed: 1,
 *   player: { name: 'OLD MAN', party: [{ species: 'RATTATA', level: 5, moves: ['TACKLE'] }], bag: { poke_ball: 1 } },
 *   enemy: { party: [{ species: 'WEEDLE', level: 5, moves: ['POISON_STING'] }] },
 *   options: { alwaysCatch: true, exp: false, pokerus: false },
 * }, { script: [{ type: 'ball', item: 'poke_ball' }] });
 * scene.scene.start(SCENE_KEY, { battle: driver });
 * ```
 *
 * The script answers player requests in order: each entry is a response (as `Battle.submit` takes it; a bare
 * command is wrapped as `{ commands: [command] }` for a commands request) or a function `(request, state) =>
 * response`. When the script runs out, `then` decides: `'player'` hands the rest to the player (the scene shows its
 * menus), `'first'` keeps answering with the first usable move (or the first choice offered). A refused entry
 * throws: a script must be valid for the battle it drives.
 */
export default class ScriptedBattle {
  /**
   * @param {object} config - a BattleConfig
   * @param {object} opts
   * @param {Array<object|function(object, object): object>} [opts.script]
   * @param {'player'|'first'} [opts.then='first']
   * @param {Object.<string, number[]>} [opts.rolls] - forced rolls by label (`BattleRng.force`), for a fixed outcome
   */
  constructor(config, { script = [], then = 'first', rolls = {} } = {}) {
    if (!['player', 'first'].includes(then)) throw new BattleError(`ScriptedBattle: then must be 'player' or 'first'`);
    this.battle = config instanceof Battle ? config : new Battle(config);
    this.script = [...script];
    this.then = then;
    for (const [label, values] of Object.entries(rolls)) this.battle.rng.force(label, ...[values].flat());
  }

  /** The bags, for the scene's ball sprites. */
  get bags() {
    return this.battle.bags;
  }

  get ended() {
    return this.battle.ended;
  }

  /** The result once ended, marked `scripted: true`. */
  get result() {
    return this.battle.result ? { ...this.battle.result, scripted: true } : null;
  }

  getState() {
    return { ...this.battle.getState(), scripted: true };
  }

  start() {
    return this._pump(this.battle.start());
  }

  /** Answer a request the script left to the player (`then: 'player'`). */
  submit(response) {
    return this._pump(this.battle.submit(response));
  }

  /** Answer requests from the script until it runs out (or the battle ends); collect the events. */
  _pump(out) {
    const events = [...(out.events ?? [])];
    let request = out.request;
    while (request && request.kind !== 'end') {
      const response = this._next(request);
      if (response === undefined) break;
      const step = this.battle.submit(response);
      events.push(...(step.events ?? []));
      request = step.request;
    }
    if (request?.kind === 'end') request = { ...request, result: this.result };
    return { events, request };
  }

  /** The next scripted response, or undefined to leave the request to the player. */
  _next(request) {
    if (this.script.length) {
      const entry = this.script.shift();
      const response = typeof entry === 'function' ? entry(request, this.battle.getState()) : entry;
      return request.kind === 'commands' && response?.type ? { commands: [response] } : response;
    }
    return this.then === 'first' ? firstChoice(request) : undefined;
  }
}

/**
 * The plainest answer to a request: each slot's first usable move (else Struggle), the first Pokémon that can come in,
 * no new move learned, no raid throw.
 * @param {object} request
 * @returns {object|undefined}
 */
export function firstChoice(request) {
  if (request.kind === 'commands') {
    return {
      commands: request.slots.map((s) => {
        const move = s.moves.find(m => !m.disabled);
        if (!move) return { type: 'fight', slot: s.slot, moveIndex: -1 };
        return { type: 'fight', slot: s.slot, moveIndex: move.moveIndex, ...(move.targets?.length ? { target: move.targets[0] } : {}) };
      }),
    };
  }
  if (request.kind === 'switch') return { switches: request.slots.map(s => ({ slot: s.slot, partyIndex: s.options[0] })) };
  if (request.kind === 'learnMove') return { forget: null };
  if (request.kind === 'catch') return { catches: request.trainers.map(t => ({ owner: t.owner, item: null })) };
  return undefined;
}
