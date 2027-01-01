import Phaser from 'phaser';
import { getMoveDef } from '@spriteworld/data';
import Battle from '../engine/Battle.js';
import BattleError from '../engine/core/BattleError.js';
import { clipToScreen, screenSize, clampFov } from './ui/screen.js';
import { resolveTheme } from './ui/themes.js';
import InputController from './input/InputController.js';
import { isCancelPress, inRect } from './input/pointer.js';
import { battlerRect } from './battle/fieldFx.js';
import MessageBox from './ui/MessageBox.js';
import Menu from './ui/Menu.js';
import BackButton from './ui/BackButton.js';
import BallButton from './battle/BallButton.js';
import { battleLayout, compactInfos } from './battle/layout.js';
import { createView, applyEvent, seedView } from './battle/viewState.js';
import { stepsForEvent, SOUNDS } from './battle/eventSteps.js';
import CommandFlow from './battle/commandFlow.js';
import { preloadBattle, musicFor, playBattleTheme, CAUGHT_FANFARE, bagBalls, trainerSprite } from './battle/assets.js';
import { playCry, cryModeFor } from './audio/cry.js';
import { resolveVolume, VOLUME_KEY } from './audio/volume.js';
import BattleFieldView from './battle/BattleFieldView.js';
import MoveAnimLoader from './battle/MoveAnimLoader.js';
import { planMoveAnims } from './battle/moveAnimPlan.js';
import BattleInfo from './battle/BattleInfo.js';
import { showsCaught } from './battle/infoBox.js';
import AbilityBar from './battle/AbilityBar.js';
import PartyScreen, { BATTLE_PARTY_MENU } from './party/PartyScreen.js';
import LearnMoveScreen from './party/LearnMoveScreen.js';
import { battlerToMonView } from './party/monView.js';
import BagScreen from './battle/BagScreen.js';
import FightMenu from './battle/FightMenu.js';
import SideHud from './battle/SideHud.js';
import SafariBox from './battle/SafariBox.js';
import LevelUpBox from './battle/LevelUpBox.js';
import WeatherView from './battle/WeatherView.js';
import SideEffectsView from './battle/SideEffectsView.js';
import DamageNumbers from './battle/DamageNumbers.js';
import Tooltip from './ui/Tooltip.js';
import { trayBalls, conditionChips, fieldChips, sideSlotEffects } from './battle/indicators.js';
import { itemName } from '../engine/text/messages.js';
import { commandItems, commandPrompt, errorText, moveDetails, confirmPrompt, withCancel, hasBackButton,
  safariPrompt, BACK_LABEL, moveEffectiveness, targetPrompt } from './battle/labels.js';

/** Default scene key; consumers may register the class under another key. */
export const SCENE_KEY = 'BattleScene';

/** A level-up page stays this many message delays before it turns by itself (nobody may be at the keys: a replay). */
const LEVEL_UP_PAGE_DELAYS = 5;

/** Returned by a screen when the player backs out of it. */
const BACK = Symbol('back');

/** The music's level under a cry (pokefirered's 85/256), and how far apart the cries of Pokémon sent out together are. */
const DUCKED = 1 / 3;
const CRY_GAP_MS = 480;

/** How long a move waits for an animation still loading before it goes without (real milliseconds). */
const ANIM_LOAD_MS = 2500;

/** Substitute's move id: its animation drops the doll in. */
const SUBSTITUTE_MOVE = 164;

const PARTY_PROMPTS = {
  switch: 'Choose a POKéMON.',
  replace: 'Bring out which POKéMON?',
  item: 'Use on which POKéMON?',
  revive: 'Revive which POKéMON?',
};

/**
 * The battle screen. It owns a headless engine Battle (or any driver with `start` / `submit` / `getState`),
 * plays the engine's events one by one as presentation steps (text, HP bars, sprites), and turns each request
 * into menus through CommandFlow. Everything is laid out on a 384×216 logical screen the camera zooms to fit.
 *
 * Launch data (see docs/Scene.md):
 * ```js
 * scene.scene.start('BattleScene', {
 *   battle: config,                     // a BattleConfig, or a driver {start, submit, getState}
 *   assets: { basePath: '/', background: 'field' },
 *   theme: 'light',                     // a theme key, 'auto' (per generation), a theme object, or omitted ('dark')
 *   speed: 1,                           // animation and text speed multiplier (setSpeed changes it mid-battle)
 *   textDelay: 900,                     // ms a battle message stays before moving on (null = wait for a key)
 *   music: { battle: 'battle-trainer', won: 'battle-trainer-won' } | false,
 *   bgm: sound,                         // the battle track, already playing (startBattleMusic), to carry on with
 *   volume: { music: 0.6, sfx: 1 },     // omitted: the game registry's `volume`, live (setVolume)
 *   formatText: (text) => text,         // applied to every message and the trainer's name (the game's placeholders)
 *   effectiveness: true,                // rate each move against the foes in the fight menu; or (species) => boolean
 *   moveInfo: false,                    // say more about moves (priority, contact…) in the fight menu and summaries
 *   ballButton: null,                   // {last, onThrow}: the quick ball button in wild battles (_ballsToThrow)
 *   moveAnimations: true,               // play each move's animation; false: the user only lunges
 *   playerName: null,                   // a name to lead the player's ball tray (the replay viewer's); null = none
 *   onCatch: async (entry, ui) => {},   // after a catch, before the end, with the scene still up (_offerCatches)
 *   onComplete: (result) => {},         // also emitted as game.events 'battle-complete'
 * });
 * ```
 */
export default class BattleScene extends Phaser.Scene {
  constructor(key = SCENE_KEY) {
    super({ key });
  }

  /** @param {object} data */
  init(data = {}) {
    this._data = data;
    this._assets = { basePath: '/', background: 'field', ...(data.assets || {}) };
    this.speed = data.speed ?? 1;
    /** FOV step (0 … 10, see screen.js): the logical screen's size. `setFov` changes it mid-battle. */
    this.fov = clampFov(data.fov);
    /** The last ball thrown, which the quick ball button starts on: from the launch data, then this battle's. */
    this._lastBall = data.ballButton?.last ?? null;
    /** Where the command menu's cursor was left, by unit: kept between turns, and on FIGHT again in the next battle. */
    this._commandIndex = {};
    this._pendingFov = null;
    this.textDelay = data.textDelay === undefined ? 900 : data.textDelay;
    /** Launch data `damageNumbers`: splash the HP lost and gained on the Pokémon (on unless `false`). */
    this.showDamageNumbers = data.damageNumbers !== false;
    /** Launch data `moveAnimations`: play each move's own animation (on unless `false`; then the user just lunges). */
    this.moveAnimations = data.moveAnimations !== false;
    /** The last `move:hit` on each battler: its damage number's crit and effectiveness. */
    this._lastHit = {};
    /** Launch data `formatText`: the game's text placeholders (`{rival}`, `{player}`, …), or null. */
    this._formatText = typeof data.formatText === 'function' ? data.formatText : null;
    const b = data.battle;
    this.driver = b && typeof b.start === 'function' && typeof b.submit === 'function' ? b : new Battle(b || {});
    const state = this.driver.getState();
    this.generation = state.generation ?? 3;
    this.theme = resolveTheme(data.theme, { generation: this.generation });
    /** `{music, sfx}`, 0–1: launch data, else the game registry's `volume` (see setVolume). */
    this.volume = resolveVolume(data.volume ?? this.registry.get(VOLUME_KEY));
    /** The enemy trainer's battle sprite (`enemy.sprite`), shown until their first Pokémon comes out. */
    this._trainerSprite = state.type === 'trainer' ? trainerSprite(b?.enemy?.sprite) : null;
    /** The player's back sprite (`player.sprite`), on the field in a Safari Zone battle, where no Pokémon of theirs is. */
    this._playerSprite = state.safari ? trainerSprite(b?.player?.sprite) : null;
    this._music = data.music === false ? null
      : musicFor({ type: state.type, trainerClass: b?.enemy?.trainerClass ?? null }, data.music || {});
    this._bgm = null;
    /** Whether the victory music has started (a catch starts it before the end). */
    this._wonPlaying = false;
    this._fadingMusic = false;
    /** For tests and tools: where the scene is (`loading`, `playing`, `input`, `ended`) and on which screen. */
    this.status = { phase: 'loading', screen: null, result: null, error: null };
    this._battleType = state.type;
    /** The enemy trainer's name over their info boxes (trainer battles; the engine's own fallback otherwise). */
    this._enemyName = state.type === 'trainer' ? this._format(state.sides?.[1]?.name ?? 'TRAINER') : null;
    /** Launch data `playerName`: shown before the player's balls, as the trainer's is before theirs (off by default). */
    this._playerName = data.playerName ? this._format(String(data.playerName)) : null;
    /** The replayed battle; seeded with what the battle starts with (parties, set weather, conditions). */
    this.view = seedView(createView(), state);
  }

  preload() {
    preloadBattle(this, {
      basePath: this._assets.basePath, background: this._assets.background, state: this.driver.getState(),
      theme: this.theme, music: this._music, balls: bagBalls(this.driver.bags?.values?.()),
      trainer: this._trainerSprite, player: this._playerSprite, moveAnims: this.moveAnimations,
      ballIcons: !!this._data.ballButton,
    });
  }

  create() {
    // A restart keeps the clock's and tweens' scale: setSpeed's change belongs to the battle it was made in.
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    /** The logical screen for the FOV on this canvas; it keeps its size if the canvas is resized (setFov redoes it). */
    this.screen = screenSize(this.scale.width, this.scale.height, this.fov);
    this._fit();
    this.scale.on('resize', this._fit, this);
    this.controls = new InputController(this);
    // A right click is cancel in the menus, so the browser's own menu stays shut.
    this.input?.mouse?.disableContextMenu?.();
    this.layout = null;
    this.infos = {};
    this.abilityBars = {};
    this.huds = {};
    this.message = new MessageBox(this, battleLayout('single', { player: 1, enemy: 1 }, this.screen).message, {
      theme: this.theme, input: this.controls, charDelay: Math.round(20 / this.speed),
      format: this._formatText,
    });
    this._adoptBgm(this._data.bgm);
    this._moveAnims = this.moveAnimations ? new MoveAnimLoader(this, { basePath: this._assets.basePath }) : null;
    this._loadMoveAnims();
    this.events.once('shutdown', () => this._teardown());
    if (this._data.volume == null) this.registry.events.on(`changedata-${VOLUME_KEY}`, this._onVolume, this);
    this._ready().then(() => this._run()).catch((err) => {
      this.status.phase = 'error';
      this.status.error = String(err?.stack || err);
      console.error(err); // eslint-disable-line no-console
    });
  }

  /** `text` through launch data `formatText` (a string; anything else, or a throwing format, is left alone). */
  _format(text) {
    if (!this._formatText || typeof text !== 'string') return text;
    try {
      const out = this._formatText(text);
      return typeof out === 'string' ? out : text;
    } catch {
      return text;
    }
  }

  /** Wait for the theme's web font so the first text isn't drawn in a fallback. */
  async _ready() {
    const fonts = typeof document !== 'undefined' ? document.fonts : null;
    if (fonts?.load) {
      try {
        await fonts.load(`10px "${this.theme.font.family}"`);
      } catch {
        // The fallback font is fine.
      }
    }
  }

  _fit() {
    clipToScreen(this.cameras.main, this.scale.width, this.scale.height, { screen: this.screen });
  }

  // ─── Main loop ────────────────────────────────────────────────────────────

  async _run() {
    this.status.phase = 'playing';
    let out = this.driver.start();
    for (;;) {
      await this._play(out.events);
      const req = out.request;
      // Not `driver.ended`: a won raid ends first, then asks for the catch throws (RaidCatchPhase).
      if (!req || req.kind === 'end') {
        await this._finish(req?.result ?? null);
        return;
      }
      out = await this._answer(req);
      this.status.phase = 'playing';
    }
  }

  /**
   * Play a batch of events: each one's steps against the view, then the view moves on. A run of wild send-outs
   * (a horde's five, a wild double's two) slides in together rather than one after another.
   */
  async _play(events = []) {
    const cues = this._moveAnims ? planMoveAnims(events) : new Map();
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      let n = 0;
      while (this._isWildSendOut(events[i + n])) n++;
      if (n > 1) {
        const steps = events.slice(i, i + n).flatMap((ev) => {
          const evSteps = stepsForEvent(ev, this.view);
          applyEvent(this.view, ev);
          return evSteps;
        });
        await this._sendOutTogether(steps);
        this._applyFov();
        this._syncIndicators();
        i += n - 1;
        continue;
      }
      const steps = stepsForEvent(e, this.view);
      applyEvent(this.view, e);
      if (cues.has(i)) {
        await this._moveAnim(cues.get(i));
        this._applyFov();
      }
      this._goAway(e);
      for (const step of steps) {
        await this._step(step);
        this._applyFov(); // a setFov during the animation
      }
      this._syncIndicators();
    }
  }

  // ─── Move animations ──────────────────────────────────────────────────────

  /** Start loading the animations of every move the Pokémon in the battle know, so they are there when used. */
  _loadMoveAnims() {
    if (!this._moveAnims) return;
    const { sides = [] } = this.driver.getState();
    const ids = new Set(sides.flatMap(s => s.party ?? []).flatMap(p => p.moves ?? []).map(m => m?.id ?? m));
    for (const id of ids) {
      const def = this._moveDef(id);
      if (!def) continue;
      this._moveAnims.load(this._moveAnims.nameFor(def, { self: def.target === 'USER' }));
      this._moveAnims.load(this._moveAnims.nameFor(def, { charging: true }));
    }
  }

  _moveDef(id) {
    try {
      return getMoveDef(id, this.generation);
    } catch {
      return null;
    }
  }

  /**
   * Play a move's animation (`planMoveAnims`). One that isn't loaded is waited for, but not for long; without it the
   * user lunges, as it does with animations off.
   */
  async _moveAnim({ moveId, charging, user, targets, gone }) {
    const def = this._moveDef(moveId);
    const self = targets.length === 1 && targets[0] === user;
    const loading = this._moveAnims.load(this._moveAnims.nameFor(def, { charging, self }));
    let timer;
    const late = new Promise((resolve) => { timer = this.time.delayedCall(ANIM_LOAD_MS, () => resolve(null)); });
    const anims = await Promise.race([loading, late]);
    timer.remove();
    if (!anims) return charging ? undefined : this.field.attackWith(user, () => this.field.lunge(user));
    // A charging turn doesn't say whom it is aimed at: it faces the first foe there is.
    const side = this.view.battlers[user]?.side;
    const foe = Object.values(this.view.battlers).find(b => b?.active && b.side !== side
      && !b.tags?.includes('SEMI_INVULNERABLE'));
    return this.field.attackWith(user, () => this.field.moveAnim(anims, {
      user, targets: targets.length ? targets : [foe?.battlerIndex ?? user], gone, volume: this.volume.sfx,
      onCry: () => this._cry(this.view.battlers[user]),
      // Its doll stays from here: the HP it costs drains first.
      onShown: moveId === SUBSTITUTE_MOVE ? () => this.field.substitute(user, true, { landed: true }) : null,
    }));
  }

  /** A Pokémon up in the air, underground or underwater is out of sight until it comes back. */
  _goAway(e) {
    if (!this._moveAnims || e.tag !== 'SEMI_INVULNERABLE' || !this.view.battlers[e.battlerIndex]?.active) return;
    this.field?.setAway(e.battlerIndex, e.type === 'volatile:add');
  }

  /** A wild Pokémon coming onto the field (it slides in; there is no trainer or ball). */
  _isWildSendOut(e) {
    return e?.type === 'switch:in' && e.side === 1 && this.view.battleType === 'wild';
  }

  /** Several `sendOut` steps at once: their boxes take their places, then the Pokémon come in side by side. */
  async _sendOutTogether(steps) {
    const field = this.field;
    const battlers = steps.filter(st => st.kind === 'sendOut')
      .map(st => [st, this.view.battlers[st.battlerIndex]]).filter(([, b]) => b);
    for (const [, b] of battlers) this.infos[b.battlerIndex]?.setBattler(b);
    await this._reflowInfos(battlers.map(([, b]) => b.battlerIndex));
    await Promise.all(battlers.map(async ([st, b], i) => {
      await field.sendOut(b, { ball: st.ball, ballId: b.ball });
      // One after another, all but the last cut short.
      const cried = new Promise(resolve => this.time.delayedCall(i * CRY_GAP_MS, () => {
        this._cry(b, { short: i < battlers.length - 1 });
        resolve();
      }));
      await Promise.all([cried, this.infos[b.battlerIndex]?.show()]);
    }));
  }

  /**
   * Bring the field's indicators up to the view after an event's steps: weather, screens and hazards, both HUD rows
   * (ball trays, condition chips) and each shown box's type icons and pills. Each part skips work when nothing
   * changed.
   */
  _syncIndicators() {
    if (!this.layout) return;
    const v = this.view;
    this.weatherView.set(v.weather, v.weatherTurns);
    this.sideFx.sync(v);
    if (v.safari) this.safariBox?.setBalls(v.safari.balls);
    for (const [side, hud] of Object.entries(this.huds)) {
      hud.setBalls(trayBalls(v.parties[side], { own: Number(side) === 0 }));
      // What covers the whole field is shown once, on the player's side.
      hud.setChips([...(Number(side) === 0 ? fieldChips(v.fieldConditions) : []),
        ...conditionChips(v.sideConditions[side], sideSlotEffects(v.slotEffects, Number(side)))]);
    }
    for (const [bi, info] of Object.entries(this.infos)) {
      const b = v.battlers[bi];
      if (b?.active && info.visible) info.setIndicators(b);
    }
  }

  /** Collect a response to a request through the menus and submit it; an engine refusal asks again. */
  async _answer(req) {
    for (;;) {
      const party = this.driver.getState().sides[0]?.party ?? [];
      const flow = new CommandFlow(req, { party });
      const response = await this._runFlow(flow);
      try {
        return this.driver.submit(response);
      } catch (err) {
        if (!(err instanceof BattleError) && err?.name !== 'BattleError') throw err;
        await this._say(err.message);
      }
    }
  }

  async _runFlow(flow) {
    this._flow = flow;
    this.status.phase = 'input';
    this._applyFov();
    while (!flow.done) {
      const screen = flow.screen;
      this.status.screen = screen.kind;
      this.backButton.setVisible(hasBackButton(screen));
      const value = await this._showScreen(screen);
      this.backButton.setVisible(false);
      if (value === BACK) {
        flow.back();
        continue;
      }
      const res = flow.choose(value);
      if (res.error) await this._explain(screen, value, res.error);
    }
    this._hideMenus();
    this.status.screen = null;
    this._flow = null;
    for (const c of flow.response.commands ?? []) {
      if (c.type !== 'ball') continue;
      this._lastBall = c.item;
      this._data.ballButton?.onThrow?.(c.item);
    }
    return flow.response;
  }

  /**
   * The party screen's move reordering (the summary's MOVES page) while the player chooses commands: the driver's
   * `swapMoves` (Battle.swapMoves), then the flow's party views take the new order. Null when it can't (another
   * request, or a driver without it).
   * @param {object} screen the flow's party screen
   * @param {object[]} party its mon views
   */
  _moveSwapper(screen, party) {
    const flow = this._flow;
    if (flow?.request?.kind !== 'commands' || typeof this.driver.swapMoves !== 'function') return null;
    return (index, a, b) => {
      try {
        this.driver.swapMoves(party[index]?.partyIndex, a, b);
      } catch (err) {
        if (!(err instanceof BattleError) && err?.name !== 'BattleError') throw err;
        return false;
      }
      const fresh = this.driver.getState().sides[0]?.party ?? [];
      const withMoves = p => ({ ...p, moves: fresh.find(f => f.partyIndex === p.partyIndex)?.moves ?? p.moves });
      flow.party = flow.party.map(withMoves);
      screen.party = screen.party.map(withMoves);
      return true;
    };
  }

  async _finish(result) {
    this._hideMenus();
    if (result?.outcome === 'win') this._playWon();
    await this._offerCatches(result);
    this.status.phase = 'ended';
    this.status.result = result;
    this.game.events.emit('battle-complete', result);
    this._data.onComplete?.(result);
  }

  /** Carry on with a battle track that started before the scene (launch data `bgm`); stop one that isn't ours. */
  _adoptBgm(sound) {
    if (!sound?.isPlaying) return;
    if (sound.key !== `bgm-${this._music?.battle}`) {
      sound.stop();
      return;
    }
    this._bgm = sound;
    sound.setVolume(this.volume.music);
  }

  /** A catch that ends the battle: the fanfare, then the music for it; the victory music without those. */
  _playCaught() {
    const loaded = name => !!name && this.cache.audio.exists(`bgm-${name}`);
    const next = this._music?.caught;
    if (this._wonPlaying || !loaded(CAUGHT_FANFARE) || !loaded(next)) {
      this._playWon();
      return;
    }
    this._wonPlaying = true;
    this._bgm?.stop();
    const fanfare = this.sound.add(`bgm-${CAUGHT_FANFARE}`, { volume: this.volume.music });
    this._bgm = fanfare;
    fanfare.once('complete', () => {
      if (this._bgm === fanfare && !this._fadingMusic) this._bgm = playBattleTheme(this, next, this.volume.music);
    });
    fanfare.play();
  }

  /** The victory music, until the scene goes: at a win, or as soon as a catch ends the battle. */
  _playWon() {
    const key = `bgm-${this._music?.won}`;
    if (this._wonPlaying || !this._music?.won || !this.cache.audio.exists(key)) return;
    this._wonPlaying = true;
    this._bgm?.stop();
    this._bgm = playBattleTheme(this, this._music.won, this.volume.music);
  }

  /**
   * Launch data `onCatch`: the game's word on each Pokémon caught (its nickname), with the battle still on screen.
   * It gets the `result.catches` entry, which it may change, and `{ scene, say, confirm, away }`: `say(text)` shows a
   * message, `confirm(text)` asks YES / NO (cancel is NO), `away(fn)` awaits `fn()` with this scene's input off, for
   * a screen of the game's over it. A scripted battle's catch isn't kept, so it isn't asked.
   */
  async _offerCatches(result) {
    const { onCatch } = this._data;
    if (typeof onCatch !== 'function' || result?.scripted) return;
    const ui = {
      scene: this,
      say: text => this._say(text),
      confirm: async (text) => {
        this.status.phase = 'input';
        this.status.screen = 'caught';
        try {
          return await this._yesNo(text) === true;
        } finally {
          this.status.phase = 'playing';
          this.status.screen = null;
        }
      },
      away: async (fn) => {
        this.controls.enabled = false;
        try {
          return await fn();
        } finally {
          this.controls.enabled = true;
        }
      },
    };
    for (const entry of result?.catches ?? []) {
      try {
        await onCatch(entry, ui);
      } catch (err) {
        console.error(err); // eslint-disable-line no-console
      }
    }
  }

  // ─── Steps ────────────────────────────────────────────────────────────────

  async _step(step) {
    const v = this.view;
    const field = this.field;
    const info = this.infos[step.battlerIndex];
    switch (step.kind) {
      case 'intro': return this._intro();
      case 'text': {
        // Only text on screen: a setFov can apply while it waits.
        this._quiet = true;
        try {
          return await this._say(step.text, { auto: true });
        } finally {
          this._quiet = false;
        }
      }
      case 'sendOut': {
        const b = v.battlers[step.battlerIndex];
        if (!b) return undefined;
        // The enemy trainer steps aside for their first Pokémon.
        if (step.side === 1) await field.trainerOut();
        info?.setBattler(b);
        await this._reflowInfos(step.battlerIndex);
        await field.sendOut(b, { ball: step.ball, ballId: b.ball });
        this._cry(b);
        await info?.show();
        return b.substitute ? field.substitute(step.battlerIndex, true) : undefined;
      }
      case 'shift':
        await field.shift(step.battlerIndex, step.from);
        for (const bi of [step.battlerIndex, step.from]) {
          const b = v.battlers[bi];
          if (b?.active) this.infos[bi]?.setBattler(b).setVisible(true);
          else this.infos[bi]?.hide();
        }
        return this._reflowInfos();
      case 'recall':
        info?.hide();
        return field.recall(step.battlerIndex);
      case 'faint':
        this._cry(v.battlers[step.battlerIndex], { mode: 'faint' });
        await field.faint(step.battlerIndex);
        info?.hide();
        return this._reflowInfos();
      case 'flee':
        info?.hide();
        await field.flee(step.battlerIndex);
        return this._reflowInfos();
      case 'sound': return this._sound(step.key);
      case 'moveUse': // _moveAnim plays it
        return this._moveAnims ? undefined : field.attackWith(step.battlerIndex, () => field.lunge(step.battlerIndex));
      case 'hit':
        this._sound(step.sound);
        if (!step.substitute) this._lastHit[step.battlerIndex] = { crit: step.crit, effectiveness: step.effectiveness };
        return field.hit(step.battlerIndex, { substitute: step.substitute });
      case 'damageNumber': {
        // An attack's number takes its crit and effectiveness from the hit just before it.
        let hit = {};
        if (step.style === 'attack') {
          hit = this._lastHit[step.battlerIndex] ?? {};
          delete this._lastHit[step.battlerIndex];
        }
        if (this.showDamageNumbers) {
          this.damageNumbers?.pop(step.battlerIndex,
            (step.substitute && field.dollOf(step.battlerIndex)) || field.sprites[step.battlerIndex],
            { amount: step.amount, style: step.style, ...hit });
        }
        return undefined; // the HP bar drains while it shows
      }
      case 'hp': return info?.setHp(step.to, { maxHp: step.maxHp, instant: step.instant });
      case 'substitute': return field.substitute(step.battlerIndex, step.on);
      case 'status':
        info?.refresh(v.battlers[step.battlerIndex]);
        return undefined;
      case 'stat':
        this._sound(step.sound);
        return field.statChange(step.battlerIndex, step.up);
      case 'tera':
        await field.terastallize(step.battlerIndex, step.teraType);
        info?.refresh(v.battlers[step.battlerIndex]);
        return undefined;
      case 'ability': return this.abilityBars?.[step.side]?.show(step);
      case 'refresh':
      case 'boss':
        info?.refresh(v.battlers[step.battlerIndex]);
        return undefined;
      case 'sprite':
        if (!v.battlers[step.battlerIndex]) return undefined;
        this._sound(step.sound);
        return field.changeForm(v.battlers[step.battlerIndex]);
      case 'unveil':
        await field.unveil(v.battlers[step.battlerIndex]);
        info?.setBattler(v.battlers[step.battlerIndex]);
        return undefined;
      case 'throw': return field.throwBall(step.ball, step.target);
      case 'blocked': return field.throwBall(step.ball, step.target, { blocked: step.blocked });
      case 'safariThrow':
        await field.throwSafariItem(step.thrown, step.target);
        if (step.thrown !== 'rock') return undefined;
        this._sound('hit');
        return field.hit(step.target);
      case 'safariReaction': return field.safariReaction(step.battlerIndex, step.reaction);
      case 'shake': return field.shake();
      case 'breakFree': return field.breakFree(step.target);
      case 'caught':
        this.infos[step.target]?.hide();
        await field.caught();
        if (!step.remaining) this._playCaught();
        return this._reflowInfos();
      case 'exp': return info?.setExp(step.from, step.to, step.expLevel, step.expNext);
      case 'levelUp':
        this._sound(step.sound);
        info?.refresh(v.battlers[step.battlerIndex]);
        return undefined;
      case 'levelStats':
        this._quiet = true; // waits on a press, so a setFov can apply
        try {
          return await this.levelUpBox.show({ oldStats: step.oldStats, stats: step.stats, level: step.level,
            member: step.onField ? null : v.parties[0].find(p => p.partyIndex === step.partyIndex) ?? null,
            autoAdvance: this.textDelay != null ? Math.round((this.textDelay * LEVEL_UP_PAGE_DELAYS) / this.speed) : null });
        } finally {
          this._quiet = false;
        }
      case 'weather':
        this.weatherView.set(step.weather, step.weather ? v.weatherTurns : null);
        return undefined;
      case 'trainerIn':
        for (const bi of Object.keys(this.infos)) if (Number(bi) % 2 === 1) this.infos[bi]?.hide();
        // Mid-battle (a trainer line): the enemy's Pokémon step back while the trainer talks.
        return field.trainerIn({ mid: step.mid });
      case 'trainerOut':
        await field.trainerOut();
        for (const [bi, info] of Object.entries(this.infos)) {
          if (Number(bi) % 2 === 1 && v.battlers[bi]?.active) info?.setBattler(v.battlers[bi]).setVisible(true);
        }
        return this._reflowInfos();
      default: return undefined;
    }
  }

  /**
   * Close up the info boxes in a multi-battle: each shown box (and `showing`, about to slide in) moves to its
   * compacted spot (`compactInfos`), so a fainted teammate leaves no gap. A recall doesn't reflow: its replacement
   * takes the same spot.
   *
   * @param {number|number[]|null} [showing] the battlerIndex (or several) whose box is about to be shown
   */
  _reflowInfos(showing = null) {
    const show = new Set([].concat(showing ?? []));
    const active = Object.entries(this.infos)
      .filter(([bi, box]) => box.visible || show.has(Number(bi))).map(([bi]) => Number(bi));
    const spots = compactInfos(this.layout, active);
    return Promise.all(active.map(bi => this.infos[bi].moveTo(spots[bi])));
  }

  /** The layout for the battle's format and the screen (a trainer's name and tray go above the enemy's boxes). */
  _battleLayout() {
    return battleLayout(this.view.format, this.view.layout, this.screen, { trainer: this._battleType === 'trainer' });
  }

  /** Build the field for the battle's format (from `battle:start`) and start the music. */
  async _intro() {
    this.layout = this._battleLayout();
    this.field = new BattleFieldView(this, this.layout, { background: this._assets.background, speed: this.speed,
      playSound: key => this._sound(key) });
    this.tooltip = new Tooltip(this, { theme: this.theme, bounds: this.layout.full });
    this.weatherView = new WeatherView(this, this.layout, { theme: this.theme, tooltip: this.tooltip });
    this.sideFx = new SideEffectsView(this, this.layout, { theme: this.theme, speed: this.speed });
    this.damageNumbers = new DamageNumbers(this, this.theme, { speed: this.speed });
    for (const [bi, spot] of Object.entries(this.layout.infos)) {
      this.infos[bi] = new BattleInfo(this, spot, { theme: this.theme, speed: this.speed, generation: this.generation,
        tooltip: this.tooltip,
        caught: b => showsCaught(b, { type: this._battleType, caughtSpecies: this._data.battle?.player?.caughtSpecies }) });
    }
    // The ball trays: the player's always (with `playerName` when given), the enemy's in a trainer battle (with the
    // trainer's name).
    for (const side of [0, 1]) {
      this.huds[side] = new SideHud(this, this.layout.huds[side], { theme: this.theme, tooltip: this.tooltip,
        speed: this.speed, showTray: side === 0 ? !this.view.safari : this._battleType === 'trainer',
        name: side === 1 ? this._enemyName : this._playerName });
    }
    this.safariBox = this.view.safari
      ? new SafariBox(this, this.layout.infos[0], { theme: this.theme, balls: this.view.safari.balls }) : null;
    this._syncIndicators();
    for (const hud of Object.values(this.huds)) hud.slideIn();
    this.abilityBars = Object.fromEntries(Object.entries(this.layout.abilityBars)
      .map(([side, spot]) => [side, new AbilityBar(this, spot, { theme: this.theme, speed: this.speed })]));
    this.backButton = new BackButton(this, this.layout.back, { theme: this.theme, input: this.controls, label: BACK_LABEL });
    this.fight = new FightMenu(this, this.layout, { theme: this.theme, input: this.controls, generation: this.generation, moveInfo: !!this._data.moveInfo,
      tooltip: this.tooltip, back: this.backButton });
    this.commandMenu = new Menu(this, this.layout.command, {
      theme: this.theme, input: this.controls, columns: 2, columnWidths: [58], textSize: 11, above: this.backButton,
      onAction: (action) => {
        if (action !== 'tabRight' || !this.ballButton.visible) return false;
        this.ballButton.hold();
        return true;
      },
    });
    this.ballButton = new BallButton(this, this.layout.ball, { theme: this.theme, input: this.controls,
      onThrow: item => this.commandMenu.finish({ ball: item }),
      onChange: ball => this.message.prompt(ball ? `${itemName(ball.item, this.generation)}\n×${ball.count}` : this._commandText) });
    this.commandMenu.setVisible(false);
    this.listMenu = new Menu(this, this.layout.list, { theme: this.theme, input: this.controls, textSize: 10 });
    this.listMenu.setVisible(false);
    this.yesNo = new Menu(this, this.layout.yesNo, { theme: this.theme, input: this.controls, textSize: 11,
      items: [{ label: 'YES', value: true }, { label: 'NO', value: false }] });
    this.yesNo.setVisible(false);
    this.party = new PartyScreen(this, { theme: this.theme, input: this.controls, screen: this.screen,
      generation: this.generation, basePath: this._assets.basePath,
      onShowMon: mon => playCry(this, mon.species, { mode: cryModeFor(mon), volume: this.volume.sfx,
        basePath: this._assets.basePath, onStart: ms => this._duck(ms) }) });
    this.levelUpBox = new LevelUpBox(this, this._levelUpSpot(), { theme: this.theme, input: this.controls, speed: this.speed,
      basePath: this._assets.basePath, onPage: () => this._sound(SOUNDS.select) });
    this.bag = new BagScreen(this, { theme: this.theme, input: this.controls, screen: this.screen,
      generation: this.generation, basePath: this._assets.basePath });
    this.learnMove = new LearnMoveScreen(this, { theme: this.theme, input: this.controls, screen: this.screen });
    if (this._trainerSprite && this.textures.exists(this._trainerSprite.key)) this.field.showTrainer(this._trainerSprite.key);
    if (this._playerSprite && this.textures.exists(this._playerSprite.key)) this.field.showPlayer(this._playerSprite.key);
    if (!this._bgm?.isPlaying && this._music?.battle && this.cache.audio.exists(`bgm-${this._music.battle}`)) {
      this._bgm = playBattleTheme(this, this._music.battle, this.volume.music);
    }
    this.cameras.main.fadeIn(Math.round(300 / this.speed));
  }

  _levelUpSpot() {
    return { width: this.layout.full.width, bottom: this.layout.message.y };
  }

  _sound(key) {
    if (key && this.volume.sfx > 0 && this.cache.audio.exists(`se-${key}`)) {
      this.sound.play(`se-${key}`, { volume: this.volume.sfx });
    }
  }

  /**
   * A battler's cry, from its side of the field, with the music turned down under it (pokefirered's
   * `PlayCry_ByMode`). An unidentified ghost has none.
   *
   * @param {object} b the battler's view
   * @param {{mode?: string, short?: boolean}} [opts] default mode: how well it is; `short` cuts it off
   */
  _cry(b, { mode = cryModeFor(b), short = false } = {}) {
    if (!b || b.ghost) return;
    playCry(this, b.species, {
      mode: short ? (mode === 'weak' ? 'weakDoubles' : 'doubles') : mode,
      volume: this.volume.sfx,
      pan: b.side === 1 ? 0.2 : -0.2,
      basePath: this._assets.basePath,
      onStart: ms => this._duck(ms),
    });
  }

  /** Turn the music down to a third for `ms`. */
  _duck(ms) {
    if (!this._bgm || this._fadingMusic) return;
    this._duckTimer?.remove();
    this._bgm.setVolume(this.volume.music * DUCKED);
    this._duckTimer = this.time.delayedCall(ms, () => {
      this._duckTimer = null;
      this._bgm?.setVolume(this.volume.music);
    });
  }

  /**
   * Change the music and sound-effect volume (0–1 each; a missing part stays). The music playing now follows at
   * once. Setting the game registry's `volume` does the same for a scene launched without its own `volume`.
   *
   * @param {{music?: number, sfx?: number}} volume
   */
  setVolume(volume) {
    this.volume = resolveVolume(volume, this.volume);
    if (!this._fadingMusic) this._bgm?.setVolume(this.volume.music);
    return this;
  }

  /**
   * Fade the battle's music out and stop it. The scene plays it to the end and past it, so whoever takes the battle off
   * the screen calls this as the screen starts to go dark.
   *
   * @param {number} ms
   */
  fadeMusic(ms) {
    if (!this._bgm || this._fadingMusic) return;
    this._fadingMusic = true;
    this._duckTimer?.remove();
    const bgm = this._bgm;
    this.tweens.add({ targets: bgm, volume: 0, duration: ms, onComplete: () => bgm.stop() });
  }

  /**
   * Change the animation and text speed mid-battle. The widgets keep the launch `speed` they were built with; the
   * scene's clock and tweens run at the ratio of the two, so a message typing out or a tween under way changes
   * at once. The next launch starts from its own `speed`.
   *
   * @param {number} speed the multiplier, as launch data's `speed` (1 = normal)
   */
  setSpeed(speed) {
    const next = Number(speed);
    if (!(next > 0) || !Number.isFinite(next)) return this;
    const scale = next / this.speed;
    this.time.timeScale = scale;
    this.tweens.timeScale = scale;
    return this;
  }

  /**
   * Pause or resume the battle where it is. A paused scene's clock, tweens and input stop (Phaser's scene pause), so
   * a message typing out, an animation or a wait holds still and goes on from there on resume; the sound pauses
   * with it. The scene keeps drawing. Starting the scene again unpauses it.
   *
   * @param {boolean} paused
   */
  setPaused(paused) {
    if (!!paused === this.paused) return this;
    if (paused) {
      this.sys.pause();
      this.sound.pauseAll();
      // The sound manager is the game's: a battle stopped or restarted while paused gives the sound back.
      this.events.once('shutdown', this._resumeSound, this);
    } else {
      this.sys.resume();
      this._resumeSound();
    }
    return this;
  }

  _resumeSound() {
    this.events.off('shutdown', this._resumeSound, this);
    this.sound.resumeAll();
  }

  /** Whether `setPaused` has the battle paused. */
  get paused() {
    return !!this.sys?.isPaused?.();
  }

  /** The speed the battle runs at now: launch `speed`, or the last `setSpeed`. */
  get currentSpeed() {
    return this.speed * (this.time?.timeScale ?? 1);
  }

  _onVolume(_parent, value) {
    this.setVolume(value);
  }

  /** Show battle text; `auto` moves on after `textDelay` (any key skips). */
  _say(text, { auto = false } = {}) {
    const delay = auto && this.textDelay != null ? Math.round(this.textDelay / this.speed) : null;
    return this.message.show(text, { autoAdvance: delay });
  }

  // ─── Screens ──────────────────────────────────────────────────────────────

  /**
   * Show a CommandFlow screen and wait for the player.
   *
   * @returns {Promise<*>} the value to `choose`, or BACK
   */
  async _showScreen(screen) {
    this._hideMenus(screen.kind);
    switch (screen.kind) {
      case 'command': return this._commandScreen(screen);
      case 'safari': return this._safariScreen(screen);
      case 'fight': {
        this.message.clear();
        const index = await this.fight.select(screen.moves, this._ratedFoes());
        return index ?? BACK;
      }
      case 'target':
      case 'ballTarget': return this._targetScreen(screen);
      case 'party': {
        this.message.clear();
        // Switching asks SHIFT / SUMMARY / CANCEL; an item picks its target straight away.
        const party = screen.party.map(p => battlerToMonView(p, this.generation, { moveInfo: !!this._data.moveInfo, legendsStatus: this.view.legendsStatus }));
        const picked = await this.party.select(party, { prompt: PARTY_PROMPTS[screen.reason === 'revive' ? 'revive' : screen.mode], canBack: screen.canBack,
          menu: screen.mode === 'item' ? null : BATTLE_PARTY_MENU, onSwapMoves: this._moveSwapper(screen, party) });
        this.party.hide();
        return picked ? party[picked.index].partyIndex : BACK;
      }
      case 'bag': {
        this.message.clear();
        const picked = await this.bag.select(screen.items);
        this.bag.hide();
        return picked ?? BACK;
      }
      case 'ppMove': {
        this.message.prompt('Restore which move?');
        const picked = await this._list(withCancel(screen.moves.map(m => ({ label: m.name.toUpperCase(),
          detail: `${m.pp}/${m.maxPp}`, value: m.moveIndex }))));
        return picked ? picked.value : BACK;
      }
      case 'learnMove': {
        this.message.clear();
        const { moveId, moveName, moveType, moveCategory, movePp } = screen.request;
        const moves = screen.moves.map(m => ({ ...moveDetails(m, this.generation), forgettable: m.forgettable }));
        const fresh = moveDetails({ id: moveId, name: moveName, type: moveType, category: moveCategory, pp: movePp, maxPp: movePp }, this.generation);
        const picked = await this.learnMove.select(moves, fresh, { name: screen.pokemon });
        this.learnMove.hide();
        return picked == null ? null : screen.moves[picked].index;
      }
      case 'confirm': {
        return this._yesNo(confirmPrompt(screen));
      }
      case 'catch': {
        this.message.prompt(`${screen.name}, throw a BALL?`);
        const items = screen.balls.filter(b => b.count > 0)
          .map(b => ({ label: itemName(b.item, this.generation), detail: `×${b.count}`, value: b.item }));
        items.push({ label: 'DON\'T THROW', value: null });
        const picked = await this._list(items);
        if (!picked) return screen.canBack ? BACK : null;
        return picked.value;
      }
      default:
        throw new Error(`BattleScene: no UI for screen ${screen.kind}`);
    }
  }

  async _commandScreen(screen) {
    const info = this.infos[screen.battlerIndex];
    info?.bob(true);
    const name = this.view.battlers[screen.battlerIndex]?.name ?? screen.name;
    this.message.setWrapWidth(this._commandWrap());
    this._commandText = commandPrompt(name);
    this.message.prompt(this._commandText);
    this.ballButton.show(this._ballsToThrow(screen), this._lastBall);
    this.commandMenu.setItems(commandItems(screen), this._commandIndex[screen.unit] ?? 0);
    for (;;) {
      const picked = await this.commandMenu.select();
      if (!picked) {
        if (!screen.canBack) {
          this._cursorToRun(screen);
          continue;
        }
        info?.bob(false);
        this.message.setWrapWidth(null);
        return BACK;
      }
      this._commandIndex = { ...this._commandIndex, [screen.unit]: picked.index };
      info?.bob(false);
      this.commandMenu.hide();
      this.ballButton.hide();
      this.message.setWrapWidth(null);
      return picked.item.value;
    }
  }

  /**
   * The balls the quick ball button offers: with launch data `ballButton`, those in the bag, in a wild battle with one
   * foe standing or a choice of them.
   */
  _ballsToThrow(screen) {
    if (!this._data.ballButton || this._battleType !== 'wild') return [];
    const standing = Object.values(this.view.battlers).filter(b => b?.side === 1 && b.hp > 0).length;
    return standing === 1 || this._flow.request.ballTargets ? screen.balls : [];
  }

  /** Cancel with nothing to go back to puts the cursor on RUN in a wild battle, so B then A runs. */
  _cursorToRun(screen) {
    const run = commandItems(screen).findIndex(item => item.value === 'run');
    if (run >= 0 && this._battleType === 'wild') this.commandMenu.setIndex(run);
  }

  /** BALL / BAIT / ROCK / RUN. There is nothing to back out to, so cancel moves to RUN and asks again. */
  async _safariScreen(screen) {
    this.message.setWrapWidth(this._commandWrap());
    this.message.prompt(safariPrompt(this.view.sides?.[0]?.name ?? 'PLAYER'));
    this.commandMenu.setItems(commandItems(screen), this._commandIndex.safari ?? 0);
    let picked = null;
    while (!picked) {
      picked = await this.commandMenu.select();
      if (!picked) this._cursorToRun(screen);
    }
    this._commandIndex = { ...this._commandIndex, safari: picked.index };
    this.commandMenu.hide();
    this.message.setWrapWidth(null);
    return picked.item.value;
  }

  /**
   * Pick a battler: left / right (and up / down) cycle through the candidates, which blink; up / down stop at the
   * BACK button on the way round. The pointer works
   * too: hovering a candidate (its Pokémon or its info box) moves to it, clicking picks it, a right click goes back.
   */
  _targetScreen(screen) {
    const targets = screen.kind === 'target' ? screen.targets.map(t => t.battlerIndex) : screen.targets;
    let i = 0;
    let onBack = false;
    const show = () => {
      this.backButton.setFocus(onBack);
      if (onBack) {
        this.message.clear();
        this.field.stopBlink();
        for (const box of Object.values(this.infos)) box.bob(false);
        return;
      }
      this.field.blink(targets[i]);
      for (const [bi, box] of Object.entries(this.infos)) box.bob(Number(bi) === targets[i]);
      const b = this.view.battlers[targets[i]];
      // Each foe by itself, so a move that does differently against them says so here (an ally isn't rated).
      const rated = screen.move && b?.side === 1 && this._rates(b) ? [b] : [];
      this.message.prompt(targetPrompt(b, moveEffectiveness(screen.move ?? {}, rated, this.generation)));
    };
    show();
    return new Promise((resolve) => {
      const under = pointer => targets.findIndex(bi => this._battlerAt(bi, pointer.worldX, pointer.worldY));
      const onMove = (pointer) => {
        const k = under(pointer);
        if (k < 0 || (k === i && !onBack) || !this.controls.isActive(handler)) return;
        i = k;
        onBack = false;
        show();
      };
      const onDown = (pointer) => {
        if (!this.controls.isActive(handler)) return;
        if (isCancelPress(pointer)) {
          handler('cancel');
          return;
        }
        const k = under(pointer);
        if (k < 0) return;
        i = k;
        onBack = false;
        handler('confirm');
      };
      const handler = (action) => {
        if (action === 'confirm' || action === 'cancel') {
          remove();
          this.input?.off?.('pointermove', onMove);
          this.input?.off?.('pointerdown', onDown);
          this.field.stopBlink();
          for (const box of Object.values(this.infos)) box.bob(false);
          resolve(action === 'confirm' && !onBack ? targets[i] : BACK);
          return;
        }
        if (action === 'tabLeft' || action === 'tabRight') return;
        const d = action === 'left' || action === 'up' ? -1 : 1;
        const vertical = action === 'up' || action === 'down';
        if (onBack) {
          onBack = false; // left / right come back to the one it was on
          if (vertical) i = d > 0 ? 0 : targets.length - 1;
        } else if (vertical && (i + d < 0 || i + d >= targets.length)) {
          onBack = true;
        } else {
          i = (i + d + targets.length) % targets.length;
        }
        show();
      };
      const remove = this.controls.push(handler);
      this.input?.on?.('pointermove', onMove);
      this.input?.on?.('pointerdown', onDown);
    });
  }

  /** Whether a point (logical px) is on a battler: its Pokémon on the field or its shown info box. */
  _battlerAt(battlerIndex, x, y) {
    const box = this.infos[battlerIndex];
    if (box?.visible && inRect({ x: box.x, y: box.y, width: box.spot.width, height: box.spot.height }, x, y)) return true;
    const spot = this.layout.battlers[battlerIndex];
    return !!spot && inRect(battlerRect(spot), x, y);
  }

  /** Ask YES / NO: true, false, or BACK. */
  async _yesNo(text) {
    this.message.prompt(text);
    this.yesNo.setItems(this.yesNo.items, 0);
    const picked = await this.yesNo.select();
    this.yesNo.hide();
    return picked ? picked.item.value : BACK;
  }

  /** A single-column list (PP move, balls). */
  async _list(items) {
    this.listMenu.setItems(items, 0);
    const picked = await this.listMenu.select();
    this.listMenu.hide();
    return picked ? picked.item : null;
  }

  /** Whether the player is told how moves do against a foe (the launch data's `effectiveness`). */
  _rates(foe) {
    const { effectiveness } = this._data;
    return typeof effectiveness === 'function' ? !!effectiveness(foe.species) : effectiveness !== false;
  }

  /** The foes the fight menu rates the moves against (none when `effectiveness` is off, or says no to one of them). */
  _ratedFoes() {
    const foes = Object.values(this.view.battlers).filter(b => b.side === 1 && b.active);
    return foes.every(b => this._rates(b)) ? foes : [];
  }

  /** Say why an option can't be picked. */
  async _explain(screen, value, error) {
    let ctx = {};
    if (screen.kind === 'fight') ctx = { move: String(screen.moves[value]?.name ?? '').toUpperCase() };
    if (screen.kind === 'party') ctx = { name: screen.party.find(p => p.partyIndex === value)?.name ?? '' };
    const text = errorText(error, ctx);
    if (!text) return;
    this._hideMenus();
    this.party?.hide();
    this.learnMove?.hide();
    this.bag?.hide();
    await this._say(text);
  }

  _hideMenus(keep) {
    if (keep !== 'fight') this.fight?.hide();
    this.commandMenu?.hide();
    this.ballButton?.hide();
    this.listMenu?.hide();
    this.yesNo?.hide();
    if (keep === undefined) this.backButton?.setVisible(false); // a screen starting (keep = its kind) has just set it
  }

  /** The message text's width beside the command menu. */
  _commandWrap() {
    return this.layout.command.x - this.layout.message.x - this.message.inner.x - 4;
  }

  // ─── Field of view ────────────────────────────────────────────────────────

  /**
   * Change the field of view (0 … 10) while the battle runs. On a menu or a message (or before the field is drawn) it
   * applies at once; during an animation, as soon as that step ends, so nothing is caught mid-tween.
   *
   * @param {number} fov
   */
  setFov(fov) {
    this._pendingFov = clampFov(fov);
    if (!this.message || this.status.phase !== 'playing' || this._quiet) this._applyFov();
  }

  /** Apply a pending `setFov`: resize the logical screen, re-zoom, and move everything to the new layout. */
  _applyFov() {
    if (this._pendingFov == null) return;
    this.fov = this._pendingFov;
    this._pendingFov = null;
    if (!this.message) return; // not created yet: create() sizes the screen for this.fov
    this.screen = screenSize(this.scale.width, this.scale.height, this.fov);
    this._fit();
    if (!this.layout) {
      this.message.setRect(battleLayout('single', { player: 1, enemy: 1 }, this.screen).message);
      return;
    }
    this.layout = this._battleLayout();
    this.field.setLayout(this.layout);
    this.damageNumbers?.clear(); // they were placed on the old layout's sprites
    this.tooltip.hide().setBounds(this.layout.full);
    this.weatherView.setLayout(this.layout);
    this.sideFx.setLayout(this.layout);
    for (const [side, hud] of Object.entries(this.huds)) hud.place(this.layout.huds[side]);
    const shown = Object.entries(this.infos).filter(([, box]) => box.visible).map(([bi]) => Number(bi));
    const spots = compactInfos(this.layout, shown);
    for (const [bi, box] of Object.entries(this.infos)) box.place(spots[bi] ?? this.layout.infos[bi]);
    for (const [side, bar] of Object.entries(this.abilityBars)) bar.place(this.layout.abilityBars[side]);
    this.safariBox?.place(this.layout.infos[0]);
    this.message.setRect(this.layout.message);
    if (this.commandMenu.visible) this.message.setWrapWidth(this._commandWrap());
    this.commandMenu.setRect(this.layout.command);
    this.fight.setLayout(this.layout);
    this.listMenu.setRect(this.layout.list);
    this.yesNo.setRect(this.layout.yesNo);
    this.backButton.setRect(this.layout.back);
    this.ballButton.setRect(this.layout.ball);
    this.party.setScreen(this.screen);
    this.learnMove.setScreen(this.screen);
    this.bag.setScreen(this.screen);
    this.levelUpBox.setSpot(this._levelUpSpot());
  }

  // ─── Theme ────────────────────────────────────────────────────────────────

  /** Swap the theme while the battle runs. */
  setTheme(theme) {
    this.theme = resolveTheme(theme, { generation: this.generation });
    this.message.setTheme(this.theme);
    for (const box of Object.values(this.infos)) box.setTheme(this.theme);
    for (const bar of Object.values(this.abilityBars ?? {})) bar.setTheme(this.theme);
    for (const hud of Object.values(this.huds ?? {})) hud.setTheme(this.theme);
    this.safariBox?.setTheme(this.theme);
    this.tooltip?.setTheme(this.theme);
    this.weatherView?.setTheme(this.theme);
    this.sideFx?.setTheme(this.theme);
    if (this.damageNumbers) this.damageNumbers.theme = this.theme;
    for (const m of [this.commandMenu, this.listMenu, this.yesNo]) m?.setTheme(this.theme);
    this.backButton?.setTheme(this.theme);
    this.ballButton?.setTheme(this.theme);
    this.party?.setTheme(this.theme);
    this.learnMove?.setTheme(this.theme);
    this.bag?.setTheme(this.theme);
    this.levelUpBox?.setTheme(this.theme);
  }

  _teardown() {
    this.registry.events.off(`changedata-${VOLUME_KEY}`, this._onVolume, this);
    this._bgm?.stop();
    this.controls?.destroy();
    this.scale.off('resize', this._fit, this);
    this.damageNumbers?.destroy();
    this._moveAnims?.destroy();
  }
}
