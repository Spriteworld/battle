import Battle from '../Battle.js';
import { TEST_RULESET } from './testRuleset.js';

/**
 * Test driver modelled on PokeRogue's GameManager.
 *
 *   const h = new BattleHarness({ player: [mon('bulbasaur', 10, ['tackle'])], enemy: [mon('pidgey', 5, ['tackle'])] });
 *   h.start();
 *   h.forceHit().forceRoll(0);
 *   h.fight(0);
 *   expect(h.events('damage')).toHaveLength(2);
 *
 * Any format works (`format: 'triple' | 'horde' | 'boss' | 'raid'`, see docs/BattleTypes.md): `fight` takes one
 * move per player slot, and `players()` / `enemies()` list each side's battlers by slot.
 *
 * Forcing helpers queue values for rng labels; each forced value is used by the next roll
 * with that label only.
 */
export default class BattleHarness {
  /**
   * @param {object} opts
   * @param {object[]} opts.player - Party specs
   * @param {object[]} opts.enemy  - Party specs
   * @param {object} [opts.playerSide] - Extra player side fields (name …)
   * @param {object} [opts.enemySide]  - Extra enemy side fields (name, ai …)
   * Any other field is passed to the BattleConfig (generation, format, type, seed, options …). The ruleset
   * defaults to one allowing every format (`TEST_RULESET`); pass `ruleset` to test a world's.
   */
  constructor({ player, enemy, playerSide = {}, enemySide = {}, ...config }) {
    this.battle = new Battle({
      seed: 1,
      ruleset: TEST_RULESET,
      ...config,
      // Several trainers: `playerSide.trainers` (each with its party) instead of `player`.
      player: playerSide.trainers ? { ...playerSide } : { ...playerSide, party: player },
      enemy: { ...enemySide, party: enemy },
    });
    this.request = null;
    /** Events from the last start/submit. */
    this.last = [];
  }

  get log() { return this.battle.log.all; }
  get rng() { return this.battle.rng; }

  start() {
    this._take(this.battle.start());
    return this;
  }

  submit(response) {
    this._take(this.battle.submit(response));
    return this;
  }

  /**
   * One command per player slot, in slot order: a move index, or an object (`{ moveIndex, target }`, or another command such as
   * `{ type: 'shift' }` or `{ type: 'switch', partyIndex }`).
   */
  fight(...moves) {
    const commands = moves.map((m, slot) => (typeof m === 'object' ? { type: 'fight', slot, ...m } : { type: 'fight', slot, moveIndex: m }));
    return this.submit({ commands });
  }

  switchTo(partyIndex, slot = 0) {
    if (this.request?.kind === 'switch') return this.submit({ switches: [{ slot, partyIndex }] });
    return this.submit({ commands: [{ type: 'switch', slot, partyIndex }] });
  }

  run() {
    return this.submit({ type: 'run' });
  }

  /**
   * Answer a `learnMove` request: forget the move in that slot (0–3) for the new one, or `null` to
   * give the new move up.
   * @param {number|null} forget
   */
  learnMove(forget) {
    return this.submit({ forget });
  }

  /**
   * Use a bag item from slot 0 (needs it in `playerSide.bag`).
   * @param {string} item
   * @param {{target?:number, moveIndex?:number, slot?:number}} [opts] - target = party index
   */
  useItem(item, opts = {}) {
    return this.submit({ commands: [{ type: 'item', slot: 0, item, ...opts }] });
  }

  /**
   * Throw a Poké Ball from slot 0 (needs it in `playerSide.bag`).
   * @param {string} [ball='poke_ball']
   */
  throwBall(ball = 'poke_ball', slot = 0) {
    return this.submit({ commands: [{ type: 'ball', slot, item: ball }] });
  }

  /**
   * Keep using the first usable move in every slot until the battle ends or `maxTurns` pass. Learns no moves;
   * a raid catch throws each trainer's first ball.
   */
  autoFight(maxTurns = 100) {
    for (let i = 0; i < maxTurns && this.request.kind !== 'end'; i++) {
      if (this.request.kind === 'catch') {
        this.submit({ catches: this.request.trainers.map(t => ({ owner: t.owner, item: t.balls[0].item })) });
        continue;
      }
      if (this.request.kind === 'switch' && this.request.reason === 'shift') {
        this.submit({ switches: [] }); // battle style SHIFT: keep fighting
        continue;
      }
      if (this.request.kind === 'switch') {
        this.submit({ switches: this.request.slots.map((s, k) => ({ slot: s.slot, partyIndex: s.options[k] })) });
        continue;
      }
      if (this.request.kind === 'learnMove') {
        this.submit({ forget: null });
        continue;
      }
      this.submit({
        commands: this.request.slots.map(s => ({
          type: 'fight', slot: s.slot, moveIndex: Math.max(0, s.moves.findIndex(m => !m.disabled)),
        })),
      });
    }
    return this;
  }

  // ─── Forcing ──────────────────────────────────────────────────────────────

  forceHit(times = 1) { this.rng.force('accuracy', ...Array(times).fill(0)); return this; }
  forceMiss(times = 1) { this.rng.force('accuracy', ...Array(times).fill(0xffff)); return this; }
  forceCrit(times = 1) { this.rng.force('crit', ...Array(times).fill(0)); return this; }
  forceNoCrit(times = 1) { this.rng.force('crit', ...Array(times).fill(0xffff)); return this; }
  /** Damage random factor (Gen 1/2: 217–255, Gen 3+: 0–15 where 0 = max damage). */
  forceRoll(...values) { this.rng.force('damageRoll', ...values); return this; }
  forceEscape(success = true) { this.rng.force('escape', success ? 0 : 255); return this; }
  /** Secondary effect chance (Body Slam's paralysis, Bite's flinch …). */
  forceEffect(success = true, times = 1) { this.rng.force('effectChance', ...Array(times).fill(success ? 0 : 0xffff)); return this; }
  /** Full paralysis roll. */
  forceParalysis(full = true) { this.rng.force('paralysis', full ? 0 : 255); return this; }
  /** Confusion self-hit roll (Gen 1/2 hit on rand(256) ≥ 128; Gen 3 on rand(2) = 0). */
  forceConfusion(selfHit = true) {
    const gen12 = this.battle.generation <= 2;
    this.rng.force('confusion', selfHit ? (gen12 ? 255 : 0) : (gen12 ? 0 : 1));
    return this;
  }
  /** Thaw roll for a frozen battler (Gen 2 end of turn, Gen 3 before moving). */
  forceThaw(thaw = true) { this.rng.force('thaw', thaw ? 0 : 255); return this; }
  /** Protect / Endure success roll for consecutive use. */
  forceProtect(success = true) { this.rng.force('protect', success ? 0 : 0xffff); return this; }
  /** Catch rolls (label `catch`): Gen 1/2 rand(256), Gen 3 rand(65536) per wobble check. */
  forceCatch(...values) { this.rng.force('catch', ...values); return this; }
  /** Critical capture roll(s), 0–255: below the chance is critical. */
  forceCriticalCatch(...values) { this.rng.force('criticalCatch', ...values); return this; }
  /** Any labelled roll: 'sleepTurns', 'confusionTurns', 'multiHit', 'bindTurns', 'rampageTurns', 'psywave', 'triAttack' … */
  force(label, ...values) { this.rng.force(label, ...values); return this; }

  // ─── Queries ──────────────────────────────────────────────────────────────

  /** All events so far, optionally of one type. */
  events(type) {
    return type ? this.log.filter(e => e.type === type) : this.log;
  }

  messages() {
    return this.events('message').map(e => e.text);
  }

  player(slot = 0) { return this.battle.field.player.active(slot); }
  enemy(slot = 0) { return this.battle.field.enemy.active(slot); }
  /** The player's battlers on the field, by slot (null for an empty slot). */
  players() { return this.battle.field.player.slots.map((_, s) => this.player(s)); }
  /** The enemy's battlers on the field, by slot (null for an empty slot). */
  enemies() { return this.battle.field.enemy.slots.map((_, s) => this.enemy(s)); }

  _take({ events, request }) {
    this.last = events;
    this.request = request;
  }
}

/** Shorthand battler spec. */
export { TEST_RULESET };

export const mon = (species, level, moves, extra = {}) => ({ species, level, moves, ...extra });
