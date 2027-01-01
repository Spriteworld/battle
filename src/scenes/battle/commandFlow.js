/**
 * The player's side of a request, as a stack of menu screens: the scene shows `flow.screen`, calls
 * `flow.choose(value)` when the player picks something and `flow.back()` on cancel, and submits
 * `flow.response` once `flow.done`. Pure (no Phaser), so every path is tested against real engine requests.
 *
 *   commands  → per slot: command (FIGHT / BAG / POKéMON / RUN) → fight → target
 *                                                              → bag → party | ppMove | ballTarget
 *                                                              → party (switch)
 *   switch    → per slot: party (replace; no back from the first)
 *               reason `shift`: confirm (change POKéMON?) → party (replace); backing out of either keeps the
 *               Pokémon in (`{ switches: [] }`)
 *   learnMove → confirm (make room?) → learnMove; NO, or cancelling the list → confirm (give up?), whose NO asks again
 *   catch     → per trainer: catch (a ball, or pass)
 *   safari    → safari (BALL / BAIT / ROCK / RUN)
 */

/**
 * @typedef {object} Screen
 * @property {string} kind `command`, `fight`, `target`, `party`, `bag`, `ballTarget`, `ppMove`, `learnMove`,
 *   `confirm`, `catch`, `safari`
 * @property {boolean} canBack whether `back()` does anything here
 */

/** Command menu entries, in grid order (FIGHT, BAG / POKéMON, RUN). */
export const COMMANDS = ['fight', 'bag', 'pokemon', 'run'];

export default class CommandFlow {
  /**
   * @param {object} request the engine request (`commands`, `switch`, `learnMove`, `catch` or `safari`)
   * @param {object} [opts]
   * @param {object[]} [opts.party] the player side's party views (`battle.getState().sides[0].party`), for the
   *   party screen and item targets
   */
  constructor(request, { party = [] } = {}) {
    this.request = request;
    this.party = party;
    /** @type {Screen[]} */
    this._stack = [];
    /** Commands chosen so far (commands / switch / catch), one per slot or trainer. */
    this._chosen = [];
    this.response = null;
    this._start();
  }

  /** @returns {Screen|null} the screen to show (null once done) */
  get screen() {
    return this.done ? null : this._stack[this._stack.length - 1] ?? null;
  }

  get done() {
    return this.response !== null;
  }

  /**
   * Pick an option on the current screen.
   *
   * @param {*} value what the screen offers: a command id (or `{ ball: item }`, the quick ball button), moveIndex, battlerIndex, partyIndex, item id, or
   *   `true` / `false` on a confirm
   * @returns {{error?: string, response?: object}} `error` when the option can't be picked (the screen stays)
   */
  choose(value) {
    const screen = this.screen;
    if (!screen) return { error: 'done' };
    const handler = CHOOSE[screen.kind];
    const out = handler.call(this, screen, value) || {};
    return this.response ? { response: this.response } : out;
  }

  /**
   * Cancel the current screen. On a later slot's command menu this goes back to the previous slot and undoes
   * its choice.
   *
   * @returns {boolean} whether anything changed
   */
  back() {
    const screen = this.screen;
    if (!screen?.canBack) return false;
    if (this._isShiftOffer) {
      // Battle style SHIFT: NO, or cancelling the party screen, keeps the Pokémon in.
      this.response = { switches: [] };
      return true;
    }
    if (this.request.kind === 'learnMove') {
      this.choose(false); // B is NO to either question
      return true;
    }
    if (screen.kind === 'command' || (screen.kind === 'party' && screen.mode === 'replace') || screen.kind === 'catch') {
      // Back to the previous slot's first screen, undoing its choice.
      this._chosen.pop();
      this._stack = [];
      this._openUnit(this._chosen.length);
      return true;
    }
    this._stack.pop();
    return true;
  }

  // ─── Setup ────────────────────────────────────────────────────────────────

  _start() {
    const r = this.request;
    if (r.kind === 'learnMove') {
      this._askMakeRoom();
      return;
    }
    if (r.kind === 'safari') {
      this._push({ kind: 'safari', canBack: false, balls: r.balls, options: r.commands.map(id => ({ id })) });
      return;
    }
    this._openUnit(0);
  }

  /** A new move with four known: whether to delete one for it, before the moves are shown. */
  _askMakeRoom() {
    const { pokemon, moveName } = this.request;
    this._stack = [{ kind: 'confirm', canBack: true, question: 'makeRoom', moveName, pokemon }];
  }

  _askGiveUp() {
    const { pokemon, moveName } = this.request;
    this._push({ kind: 'confirm', canBack: true, question: 'giveUp', moveName, pokemon });
  }

  /** A battle style SHIFT offer: a `switch` request the player may decline. */
  get _isShiftOffer() {
    return this.request.kind === 'switch' && this.request.reason === 'shift';
  }

  /** The units that each need a choice: command slots, replacement slots or catching trainers. */
  get _units() {
    const r = this.request;
    if (r.kind === 'catch') return r.trainers;
    return r.slots || [];
  }

  /** Open the first screen for unit i (or finish when every unit has chosen). */
  _openUnit(i) {
    const units = this._units;
    if (i >= units.length) {
      this._finish();
      return;
    }
    const u = units[i];
    const canBack = i > 0;
    const r = this.request;
    if (r.kind === 'commands') {
      this._push({
        kind: 'command', canBack, slot: u.slot, battlerIndex: u.battlerIndex, name: u.name, unit: i,
        options: COMMANDS.map(id => ({ id, disabled: !this._commandEnabled(u, id, i) })),
        canShift: !!u.canShift, balls: this._bag(u).filter(e => e.use === 'ball'),
      });
    } else if (this._isShiftOffer) {
      this._push({ kind: 'confirm', canBack: true, question: 'shift', slot: u.slot, player: r.player,
        incoming: r.incoming });
    } else if (r.kind === 'switch') {
      this._push(this._partyScreen('replace', u, this._switchOptions(u), canBack, { reason: this.request.reason }));
    } else if (r.kind === 'catch') {
      this._push({ kind: 'catch', canBack, owner: u.owner, name: u.name, balls: u.balls, pokemon: r.pokemon, unit: i });
    }
  }

  _commandEnabled(slot, id, unit) {
    if (id === 'run') return unit === 0 && !!slot.canRun;
    if (id === 'pokemon') return this._switchOptions(slot).length > 0;
    if (id === 'bag') return this._bag(slot).length > 0;
    return true;
  }

  // ─── Choosing ─────────────────────────────────────────────────────────────

  /** Record a unit's choice and move to the next unit. */
  _commit(choice) {
    this._chosen.push(choice);
    this._stack = [];
    this._openUnit(this._chosen.length);
  }

  /** Throw a ball, asking at which Pokémon when there is a choice. */
  _throwBall(slot, item) {
    const targets = this.request.ballTargets;
    if (targets?.length > 1) this._push({ kind: 'ballTarget', canBack: true, slot: slot.slot, item, targets });
    else this._commit({ type: 'ball', slot: slot.slot, item });
  }

  _finish() {
    const r = this.request;
    if (r.kind === 'commands') this.response = { commands: this._chosen };
    else if (r.kind === 'switch') this.response = { switches: this._chosen };
    else if (r.kind === 'catch') this.response = { catches: this._chosen };
  }

  _push(screen) {
    this._stack.push(screen);
  }

  /** The commands-request slot for a screen. */
  _slot(screen) {
    return this.request.slots.find(s => s.slot === screen.slot);
  }

  /** Bench Pokémon a slot can switch to, minus those earlier slots already picked this turn. */
  _switchOptions(slot) {
    const taken = new Set(this._chosen.filter(c => c.type === 'switch' || c.partyIndex != null && c.type == null)
      .map(c => c.partyIndex));
    return (slot.switchOptions || slot.options || []).filter(p => !taken.has(p));
  }

  /** Bag entries left for a slot after earlier slots' item and ball picks. */
  _bag(slot) {
    const bag = slot.bag || this.request.bag || [];
    const used = new Map();
    for (const c of this._chosen) if (c.item) used.set(c.item, (used.get(c.item) ?? 0) + 1);
    return bag.map(e => ({ ...e, count: e.count - (used.get(e.item) ?? 0) })).filter(e => e.count > 0);
  }

  /** Party members this slot's trainer owns (all of them when there's one trainer). */
  _partyFor(slot) {
    return slot.owner == null ? this.party : this.party.filter(p => p.owner == null || p.owner === slot.owner);
  }

  _partyScreen(mode, slot, selectable, canBack, extra = {}) {
    const allowed = new Set(selectable);
    return {
      kind: 'party', mode, canBack, slot: slot.slot, unit: this._chosen.length,
      party: this._partyFor(slot).map(p => ({ ...p, selectable: allowed.has(p.partyIndex) })),
      ...extra,
    };
  }
}

/** choose() per screen kind; `this` is the flow. */
const CHOOSE = {
  safari(screen, id) {
    if (!screen.options.some(o => o.id === id)) return { error: `unknown command ${id}` };
    this.response = { type: id };
    return undefined;
  },
  command(screen, id) {
    const slot = this._slot(screen);
    if (id?.ball) return screen.balls.some(b => b.item === id.ball) ? this._throwBall(slot, id.ball) : { error: 'noItem' };
    const opt = screen.options.find(o => o.id === id);
    if (id === 'shift' && screen.canShift) return this._commit({ type: 'shift', slot: slot.slot });
    if (!opt) return { error: `unknown command ${id}` };
    if (opt.disabled) return { error: id === 'run' ? 'cantRun' : id === 'pokemon' ? 'cantSwitch' : 'empty' };
    if (id === 'run') {
      this.response = { commands: [{ type: 'run' }] };
      return undefined;
    }
    if (id === 'fight') {
      if (slot.continuing || slot.struggle) {
        return this._commit({ type: 'fight', slot: slot.slot, moveIndex: slot.continuing?.moveIndex ?? -1 });
      }
      this._push({ kind: 'fight', canBack: true, slot: slot.slot, battlerIndex: slot.battlerIndex, moves: slot.moves });
      return undefined;
    }
    if (id === 'pokemon') {
      this._push(this._partyScreen('switch', slot, this._switchOptions(slot), true));
      return undefined;
    }
    this._push({ kind: 'bag', canBack: true, slot: slot.slot, items: this._bag(slot) });
    return undefined;
  },

  fight(screen, moveIndex) {
    const slot = this._slot(screen);
    const mv = slot.moves[moveIndex];
    if (!mv) return { error: 'noMove' };
    if (mv.disabled) return { error: mv.reason || 'disabled' };
    if (mv.targets.length > 1) {
      this._push({
        kind: 'target', canBack: true, slot: slot.slot, battlerIndex: slot.battlerIndex, moveIndex, move: mv,
        targets: mv.targets.map((battlerIndex, i) => ({ battlerIndex, ...mv.targetPositions[i] })),
      });
      return undefined;
    }
    const cmd = { type: 'fight', slot: slot.slot, moveIndex };
    if (mv.targets.length === 1) cmd.target = mv.targets[0];
    return this._commit(cmd);
  },

  target(screen, battlerIndex) {
    if (!screen.targets.some(t => t.battlerIndex === battlerIndex)) return { error: 'badTarget' };
    return this._commit({ type: 'fight', slot: screen.slot, moveIndex: screen.moveIndex, target: battlerIndex });
  },

  party(screen, partyIndex) {
    const p = screen.party.find(m => m.partyIndex === partyIndex);
    if (!p) return { error: 'noPokemon' };
    if (screen.mode === 'item') {
      if (screen.ppOne) {
        this._push({ kind: 'ppMove', canBack: true, slot: screen.slot, item: screen.item, partyIndex,
          moves: p.moves.map((m, moveIndex) => ({ ...m, moveIndex })) });
        return undefined;
      }
      return this._commit({ type: 'item', slot: screen.slot, item: screen.item, target: partyIndex });
    }
    if (!p.selectable) return { error: p.hp <= 0 ? 'fainted' : 'inBattle' };
    if (screen.mode === 'replace') return this._commit({ slot: screen.slot, partyIndex });
    return this._commit({ type: 'switch', slot: screen.slot, partyIndex });
  },

  bag(screen, item) {
    const entry = screen.items.find(e => e.item === item);
    if (!entry) return { error: 'noItem' };
    const slot = this._slot(screen);
    if (entry.use === 'ball') return this._throwBall(slot, item);
    if (entry.use === 'medicine' || entry.use === 'pp') {
      const party = this._partyFor(slot).map(p => p.partyIndex);
      this._push(this._partyScreen('item', slot, party, true, { item, use: entry.use, ppOne: !!entry.ppOne }));
      return undefined;
    }
    // stat and escape items act on the slot's own Pokémon.
    return this._commit({ type: 'item', slot: slot.slot, item });
  },

  ballTarget(screen, battlerIndex) {
    if (!screen.targets.includes(battlerIndex)) return { error: 'badTarget' };
    return this._commit({ type: 'ball', slot: screen.slot, item: screen.item, target: battlerIndex });
  },

  ppMove(screen, moveIndex) {
    if (!screen.moves[moveIndex]) return { error: 'noMove' };
    return this._commit({ type: 'item', slot: screen.slot, item: screen.item, target: screen.partyIndex, moveIndex });
  },

  learnMove(screen, index) {
    if (index === null || index === undefined) {
      this._askGiveUp();
      return undefined;
    }
    const mv = screen.moves.find(m => m.index === index);
    if (!mv) return { error: 'noMove' };
    if (mv.forgettable === false) return { error: 'hm' };
    this.response = { forget: index };
    return undefined;
  },

  confirm(screen, yes) {
    if (screen.question === 'shift') {
      if (!yes) this.response = { switches: [] };
      else this._push(this._partyScreen('replace', this._units[0], this._switchOptions(this._units[0]), true));
      return undefined;
    }
    if (screen.question === 'makeRoom') {
      const r = this.request;
      if (yes) {
        this._push({ kind: 'learnMove', canBack: false, request: r, pokemon: r.pokemon, moveName: r.moveName,
          moveType: r.moveType, movePp: r.movePp, moves: r.moves });
      } else this._askGiveUp();
      return undefined;
    }
    if (screen.question === 'giveUp') {
      if (yes) this.response = { forget: null };
      else this._askMakeRoom();
    }
    return undefined;
  },

  catch(screen, item) {
    if (item != null && !screen.balls.some(b => b.item === item && b.count > 0)) return { error: 'noItem' };
    return this._commit({ owner: screen.owner, item: item ?? null });
  },
};
