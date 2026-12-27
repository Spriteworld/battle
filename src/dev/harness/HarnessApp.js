import HarnessSession, { FORCES } from './HarnessSession.js';
import { PRESETS, CATEGORIES, presetById } from './presets.js';
import { parseTeam, formatTeam } from './showdownTeam.js';
import { FORMAT_LAYOUT, Mechanics } from '@spriteworld/data';
import { battlerIndexOf, sideOfIndex, slotOfIndex } from '../../engine/field/BattleField.js';
import { TEST_RULESET } from '../../engine/testing/testRuleset.js';
import { AI_PRESETS } from '../../engine/ai/presets.js';
import { TRAINER_SPRITE_DIR, trainerSpritePath, playerSpritePath, pokemonSprite, pokemonIcon } from '../../scenes/battle/assets.js';

// ─── Battle test harness (DOM) ──────────────────────────────────────────────
// A plain-DOM page for driving the headless engine by hand: set up a battle, answer its
// requests, force rolls, undo, read the message and event logs, and export or import exact
// replays. Every interactive element has a `data-testid` (used by the jsdom and Playwright
// tests; see docs/TestHarness.md).

export const STORAGE_KEY = 'battle:harness:replay';

/** Where "Open in Phaser" leaves the battle config for index.html (?from=harness). */
export const PHASER_CONFIG_KEY = 'battle:phaser:config';

/**
 * Tiny element builder: h('button', { class: 'x', onclick }, 'Text', child …).
 * `testid` becomes `data-testid`; `null`/`false` children are skipped.
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'testid') el.dataset.testid = v;
    else if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/**
 * Build a BattleConfig from the setup form's values.
 * @param {{generation:number|string, format:string, type:string, seed:number|string,
 *   player:string, enemy:string, enemyName?:string, weather?:string, bag?:string, dexCaught?:string,
 *   catchingCharm?:string}} setup - parties as Showdown team text; weather: a WEATHER key that lasts the whole battle
 *   ('' = none); bag: `item: count` list (default DEFAULT_BAG, '' = empty); dexCaught: species caught, which turns on
 *   critical captures (the `criticalCapture` battle feature; '' = off); catchingCharm: '1' = the player has the charm;
 *   hordeCatch: 'any' = a ball can be aimed at any of a horde (ruleset `horde.catchWhenOneLeft: false`; '' = the last one);
 *   passives: '1' = PokeRogue passives for everyone (`options.extras.passives`; '' = bosses only; `Passive:` team lines set one);
 *   catchExp: '1' = EXP for a catch (the `catchExp` battle feature; '' = the generation's own: off in Gen 1–3);
 *   abilityGen: '3'–'5' = the `abilityGen` battle feature, which generation's ability versions apply ('' = the battle's own);
 *   trainers: controllers for `player.trainers`, one per trainer ('human, ai, ai, ai'; '' = the plain party). The
 *   player team is dealt out in turn (trainer 1 gets Pokémon 1, 5 …) and each trainer gets the bag;
 *   enemyAi: the enemy's AI preset ('' = the engine default); enemyAiFlags: flags to add or, with '-', remove
 *   ('switching, -items'); enemyItems: the enemy trainer's items ('hyper_potion, x_attack'; trainer battles);
 *   safari: SAFARI BALLs left, for a Safari Zone battle ('' = not one);
 *   ghost: 'veiled' or 'unveiled', a Pokémon Tower ghost without or with the SILPH SCOPE ('' = not one);
 *   enemySprite: the trainer's battle sprite, a name from characters/trainer ('youngster') or a path (spriteFromSetup)
 */
export function configFromSetup(setup) {
  const generation = Number(setup.generation);
  const weather = setup.weather || null;
  const allowed = WEATHER_BY_GEN[generation] ?? [];
  if (weather && !allowed.includes(weather)) {
    throw new Error(`Gen ${generation} has no ${WEATHER_NAMES[weather] ?? weather.toLowerCase()} weather`);
  }
  const enemy = { party: parseTeam(setup.enemy, { generation }) };
  if (setup.enemyName) enemy.name = setup.enemyName;
  if (setup.enemySprite) enemy.sprite = spriteFromSetup(setup.enemySprite);
  if (setup.enemyAi) enemy.ai = setup.enemyAi;
  const aiFlags = parseList(setup.enemyAiFlags);
  if (aiFlags.length) enemy.aiFlags = aiFlags;
  const items = parseList(setup.enemyItems);
  if (items.length) enemy.items = items;
  const config = {
    generation,
    format: setup.format,
    // A dev tool, not a world: every format in any generation (a world's ruleset decides what its battles may be).
    ruleset: setup.hordeCatch === 'any' ? { ...TEST_RULESET, horde: { catchWhenOneLeft: false } } : TEST_RULESET,
    type: setup.type,
    seed: Number(setup.seed) >>> 0,
    player: { party: parseTeam(setup.player, { generation }) },
    enemy,
  };
  const bag = parseBag(setup.bag ?? DEFAULT_BAG);
  const controllers = parseTrainers(setup.trainers);
  if (controllers) {
    const team = config.player.party;
    const n = controllers.length;
    if (team.length < n) throw new Error(`Trainers: ${n} trainers need at least ${n} Pokémon in the player team`);
    config.player = {
      trainers: controllers.map((controller, i) => ({
        id: `p${i + 1}`, name: `P${i + 1}`, controller,
        party: team.filter((_, j) => j % n === i),
        ...(Object.keys(bag).length ? { bag: { ...bag } } : {}),
      })),
    };
  } else if (Object.keys(bag).length) config.player.bag = bag;
  if (weather) config.field = { weather };
  if (setup.passives === '1') config.options = { extras: { passives: true } };
  if (String(setup.safari ?? '').trim() !== '') {
    config.safari = { balls: Number(setup.safari) };
    config.player.sprite = playerSpritePath('red');
  }
  if (setup.ghost) config.ghost = { unveiled: setup.ghost === 'unveiled' };
  if (setup.catchExp === '1') config.features = { ...config.features, catchExp: true };
  if (setup.abilityGen) config.features = { ...config.features, abilityGen: Number(setup.abilityGen) };
  if (setup.tera) config.features = { ...config.features, terastallization: setup.tera === '1' };
  if (String(setup.dexCaught ?? '').trim() !== '') {
    const caughtCount = Number(setup.dexCaught);
    if (!Number.isInteger(caughtCount) || caughtCount < 0) throw new Error(`Dex caught: "${setup.dexCaught}" is not a whole number`);
    config.player.caughtCount = caughtCount;
    if (setup.catchingCharm === '1') config.player.catchingCharm = true;
    config.features = { ...config.features, criticalCapture: true };
  }
  return config;
}

/** enemySprite: a trainer sprite name ('youngster' → characters/trainer/youngster.png); a path or URL as it is. */
export function spriteFromSetup(text) {
  const t = String(text).trim();
  return /[/.]/.test(t) ? t : trainerSpritePath(t);
}

/** Inverse of spriteFromSetup. */
function setupSprite(sprite) {
  if (!sprite) return '';
  const m = String(sprite).match(new RegExp(`^${TRAINER_SPRITE_DIR}/([\\w-]+)\\.png$`));
  return m ? m[1] : sprite;
}

/** Bag the setup form starts with (any preset without its own `bag`). */
export const DEFAULT_BAG = 'poke_ball: 10, great_ball: 10, ultra_ball: 10, master_ball: 1';

/** `'poke_ball: 10, great_ball: 5'` → `{ poke_ball: 10, great_ball: 5 }` (commas or new lines). */
export function parseBag(text) {
  const bag = {};
  for (const part of String(text ?? '').split(/[,\n]/).map(t => t.trim()).filter(Boolean)) {
    const m = part.match(/^(.+?)\s*[:x×]\s*(\d+)$/i);
    if (!m) throw new Error(`Bag: "${part}" is not "item: count"`);
    bag[m[1].trim()] = Number(m[2]);
  }
  return bag;
}

/** `'switching, -items'` → `['switching', '-items']` (commas, spaces or new lines). */
export function parseList(text) {
  return String(text ?? '').split(/[\s,]+/).map(t => t.trim()).filter(Boolean);
}

/** `'human, ai, ai, ai'` → `['human', 'ai', 'ai', 'ai']`; '' → null (no `player.trainers`). */
export function parseTrainers(text) {
  const list = String(text ?? '').split(/[\s,]+/).map(t => t.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return null;
  const bad = list.find(c => c !== 'human' && c !== 'ai');
  if (bad) throw new Error(`Trainers: "${bad}" is not human or ai`);
  return list;
}

/** Inverse of parseBag. */
export function formatBag(bag) {
  return Object.entries(bag ?? {}).map(([item, n]) => `${item}: ${n}`).join(', ');
}

/** Inverse of configFromSetup, for loading a replay into the form. */
export function setupFromConfig(config) {
  const generation = config.generation ?? 3;
  const { trainers } = config.player;
  // Deal the trainers' parties back into one team, in the order configFromSetup dealt them out.
  const playerParty = trainers
    ? Array.from({ length: Math.max(...trainers.map(t => t.party.length)) }, (_, j) => trainers.map(t => t.party[j]))
      .flat().filter(Boolean)
    : config.player.party;
  return {
    generation,
    format: config.format ?? 'single',
    type: config.type ?? 'wild',
    seed: config.seed ?? 0,
    player: formatTeam(playerParty, { generation }),
    enemy: formatTeam(config.enemy.party, { generation }),
    enemyName: config.enemy.name ?? '',
    enemySprite: setupSprite(config.enemy.sprite),
    enemyAi: config.enemy.ai ?? '',
    enemyAiFlags: (config.enemy.aiFlags ?? []).join(', '),
    enemyItems: (config.enemy.items ?? []).join(', '),
    weather: config.field?.weather ?? '',
    bag: formatBag(trainers ? trainers[0].bag : config.player.bag),
    trainers: trainers ? trainers.map(t => t.controller ?? 'human').join(', ') : '',
    dexCaught: config.features?.criticalCapture ? String(config.player.caughtCount ?? 0) : '',
    catchingCharm: config.player.catchingCharm ? '1' : '',
    hordeCatch: config.ruleset?.horde?.catchWhenOneLeft === false ? 'any' : '',
    passives: config.options?.extras?.passives ? '1' : '',
    safari: config.safari ? String(config.safari.balls ?? '') : '',
    ghost: config.ghost ? (config.ghost.unveiled ? 'unveiled' : 'veiled') : '',
    catchExp: config.features?.catchExp ? '1' : '',
    abilityGen: config.features?.abilityGen ? String(config.features.abilityGen) : '',
    tera: config.features?.terastallization === undefined ? '' : config.features.terastallization ? '1' : '0',
  };
}

const GEN3_WEATHER = ['RAIN', 'SUN', 'SANDSTORM', 'HAIL'];
const PRIMAL_WEATHER = ['HARSH_SUN', 'HEAVY_RAIN', 'STRONG_WINDS'];
/**
 * Weather the setup form offers per generation: Gen 1 has none, hail is Gen 3+, fog Gen 4+, the primal weathers
 * Gen 6+ and snow Gen 9 (which has no hail).
 */
export const WEATHER_BY_GEN = {
  1: [],
  2: ['RAIN', 'SUN', 'SANDSTORM'],
  3: GEN3_WEATHER,
  4: [...GEN3_WEATHER, 'FOG'],
  5: [...GEN3_WEATHER, 'FOG'],
  6: [...GEN3_WEATHER, 'FOG', ...PRIMAL_WEATHER],
  7: [...GEN3_WEATHER, 'FOG', ...PRIMAL_WEATHER],
  8: [...GEN3_WEATHER, 'FOG', ...PRIMAL_WEATHER],
  9: ['RAIN', 'SUN', 'SANDSTORM', 'SNOW', 'FOG', ...PRIMAL_WEATHER],
};
const WEATHER_NAMES = {
  RAIN: 'rain', SUN: 'harsh sun', SANDSTORM: 'sandstorm', HAIL: 'hail', SNOW: 'snow', FOG: 'fog',
  HARSH_SUN: 'extremely harsh sun', HEAVY_RAIN: 'heavy rain', STRONG_WINDS: 'strong winds',
};

/** Format menu: every data FORMAT_LAYOUT, labelled with its slots per side. */
export const FORMAT_OPTIONS = Object.entries(FORMAT_LAYOUT).map(([id, l]) => [id, `${id} (${l.player}v${l.enemy})`]);

const hpClass = (hp, max) => (hp * 5 <= max ? 'low' : hp * 2 <= max ? 'mid' : 'high');

/**
 * A boss's HP as one bar per segment (boss segments), lowest segment first: bar i holds the HP between data's
 * boundaries i and i+1. `broken`: a shield that has broken (bars above the shields left); healing can refill it,
 * but the shield stays broken.
 * @param {number} hp
 * @param {number} maxHp
 * @param {{segments:number, segmentIndex:number}} boss
 * @returns {Array<{pct:number, broken:boolean}>}
 */
export function bossBars(hp, maxHp, { segments, segmentIndex }) {
  return Array.from({ length: segments }, (_, i) => {
    const lo = Mechanics.bossSegmentBoundary(maxHp, segments, i);
    const hi = Mechanics.bossSegmentBoundary(maxHp, segments, i + 1);
    const pct = hi > lo ? Math.round(Math.max(0, Math.min(1, (hp - lo) / (hi - lo))) * 100) : 0;
    return { pct, broken: i > segmentIndex };
  });
}

export default class HarnessApp {
  /**
   * @param {HTMLElement} root
   * @param {{basePath?: string, storage?: Storage|null, preset?: string}} [opts]
   *   storage: where the current replay is autosaved (default localStorage; null = off)
   */
  /**
   * @param {HTMLElement} root
   * @param {object} [opts]
   * @param {string[]} [opts.trainerSprites] - trainer sprite names to offer (characters/trainer; harness main.js)
   */
  constructor(root, { basePath = './', storage, preset = PRESETS[0].id, trainerSprites = [] } = {}) {
    this.trainerSprites = trainerSprites;
    this.root = root;
    this.basePath = basePath.endsWith('/') ? basePath : `${basePath}/`;
    this.storage = storage === undefined ? (globalThis.localStorage ?? null) : storage;
    /** @type {HarnessSession|null} */
    this.session = null;
    /** Slot commands chosen so far for a multi-slot request. */
    this.pending = new Map();
    /** The open command screen: `{view: 'main'|'fight'|'target'|'pokemon'|'bag'|'ballTarget'|'itemTarget'|'itemMove', …}`. */
    this.menu = { view: 'main' };
    this.eventFilter = '';
    /** Open log tab: 'messages' | 'events' | 'replay'. */
    this.logTab = 'messages';
    this.error = '';
    this.setup = { ...setupFromConfig(configFromSetup(presetById(preset) ?? PRESETS[0])) };
    this.presetId = preset;
  }

  /** Build the page; restores the autosaved replay when there is one. */
  mount() {
    const saved = this.storage?.getItem(STORAGE_KEY);
    if (saved) {
      try {
        this.loadReplay(saved, { save: false });
      } catch {
        this.storage.removeItem(STORAGE_KEY);
      }
    }
    this.render();
    return this;
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  /** Start a battle from the setup form. */
  start() {
    return this._guard(() => {
      this.session = new HarnessSession(configFromSetup(this.setup));
      this._resetChoice();
    });
  }

  applyPreset(id) {
    const p = presetById(id);
    if (!p) return;
    this.presetId = id;
    this.setup = setupFromConfig(configFromSetup(p));
    this.render();
  }

  submit(response) {
    return this._guard(() => {
      this.session.submit(response);
      this._resetChoice();
    });
  }

  /** Pick a fight/switch command for one slot; submits once every slot has one. */
  choose(slot, command) {
    this.pending.set(slot, { slot, ...command });
    this.menu = { view: 'main' };
    const slots = this.session.request.slots.map(s => s.slot);
    if (slots.every(s => this.pending.has(s))) {
      return this.submit({ commands: slots.map(s => this.pending.get(s)) });
    }
    return this.render();
  }

  /** A raid catch: one trainer's ball (`null` = no throw); submits once every trainer asked has chosen. */
  chooseCatch(owner, item) {
    this.pending.set(owner, { owner, item });
    const owners = this.session.request.trainers.map(t => t.owner);
    if (owners.every(o => this.pending.has(o))) {
      return this.submit({ catches: owners.map(o => this.pending.get(o)) });
    }
    return this.render();
  }

  /** Hand a trainer to a person or the AI (a raid player dropping out or joining back). */
  setController(trainer, controller) {
    return this._guard(() => {
      this.session.setController(trainer, controller);
      this._resetChoice();
    });
  }

  /** Pick a replacement for one slot of a switch request. */
  chooseSwitch(slot, partyIndex) {
    this.pending.set(slot, { slot, partyIndex });
    const slots = this.session.request.slots.map(s => s.slot);
    if (slots.every(s => this.pending.has(s))) {
      return this.submit({ switches: slots.map(s => this.pending.get(s)) });
    }
    return this.render();
  }

  force(label, ...values) {
    return this._guard(() => this.session.force(label, ...values));
  }

  quickForce(id) {
    return this._guard(() => this.session.quickForce(id));
  }

  clearForces() {
    return this._guard(() => this.session.clearForces());
  }

  undo() {
    return this._guard(() => {
      this.session.undo();
      this._resetChoice();
    });
  }

  restart() {
    return this._guard(() => {
      this.session.restart();
      this._resetChoice();
    });
  }

  /** Back to the setup form (the battle is kept until a new one starts). */
  newBattle() {
    this.session = null;
    this.logTab = 'messages';
    this.storage?.removeItem(STORAGE_KEY);
    this.error = '';
    this.render();
  }

  /** Load a replay (object or JSON text); the setup form follows its config. */
  loadReplay(replay, { save = true } = {}) {
    this.session = HarnessSession.fromReplay(replay);
    this.setup = setupFromConfig(this.session.config);
    this._resetChoice();
    if (save) this._save();
  }

  replayJson() {
    return this.session ? JSON.stringify(this.session.toReplay(), null, 2) : '';
  }

  _resetChoice() {
    this.pending.clear();
    this.menu = { view: 'main' };
  }

  /** Run an action; a thrown error is shown instead of breaking the page. */
  _guard(fn) {
    try {
      fn();
      this.error = '';
      this._save();
    } catch (err) {
      this.error = err?.message ?? String(err);
    }
    this.render();
    return this;
  }

  _save() {
    if (!this.storage) return;
    if (this.session) this.storage.setItem(STORAGE_KEY, JSON.stringify(this.session.toReplay()));
  }

  // ─── Rendering ────────────────────────────────────────────────────────────

  render() {
    const messages = this.root.querySelector('[data-testid="messages"]');
    const keepScroll = messages && messages.scrollTop + messages.clientHeight < messages.scrollHeight - 4;
    const top = messages?.scrollTop;
    this.root.replaceChildren(h('div', { class: 'hx', testid: 'harness' },
      this.renderToolbar(),
      this.error ? h('div', { class: 'hx-error', testid: 'error', role: 'alert' }, this.error) : null,
      this.session ? this.renderBattle() : this.renderSetup(),
    ));
    const next = this.root.querySelector('[data-testid="messages"]');
    if (next) next.scrollTop = keepScroll && top != null ? top : next.scrollHeight;
    return this;
  }

  /**
   * Hand the battle (the running one's config, else the setup form's) to the Phaser page: it's stored under
   * PHASER_CONFIG_KEY and index.html?from=harness picks it up.
   */
  openInPhaser() {
    const config = this.session ? this.session.config : configFromSetup(this.setup);
    this.storage?.setItem(PHASER_CONFIG_KEY, JSON.stringify(config));
    const url = './index.html?from=harness';
    if (typeof window !== 'undefined' && window.open) window.open(url, '_blank');
    return url;
  }

  renderToolbar() {
    const s = this.session;
    const canUndo = !!s?.steps.some(HarnessSession.isAction);
    return h('header', { class: 'hx-toolbar' },
      h('strong', {}, 'battle test harness'),
      s ? h('span', { class: 'hx-meta', testid: 'meta' },
        `Gen ${s.generation} · ${s.battle.format} · ${s.battle.type} · seed ${s.battle.config.seed} · turn ${s.battle.turn}`) : null,
      h('span', { class: 'hx-spacer' }),
      h('button', { testid: 'open-phaser', title: 'Play this battle in the Phaser BattleScene (index.html)',
        onclick: () => this._guard(() => this.openInPhaser()) }, 'Open in Phaser'),
      s ? h('button', { testid: 'undo', disabled: !canUndo, onclick: () => this.undo() }, 'Undo') : null,
      s ? h('button', { testid: 'restart', onclick: () => this.restart() }, 'Restart') : null,
      s ? h('button', { testid: 'new-battle', onclick: () => this.newBattle() }, 'New battle') : null,
    );
  }

  // ─── Setup ────────────────────────────────────────────────────────────────

  renderSetup() {
    const set = key => e => { this.setup[key] = e.target.value; };
    const select = (key, options, testid) => h('select', { testid, onchange: set(key) },
      options.map(([v, label]) => h('option', { value: v, selected: String(this.setup[key]) === String(v) }, label)));
    let replayText = '';
    return h('section', { class: 'hx-setup', testid: 'setup' },
      h('div', { class: 'hx-row' },
        h('label', {}, 'Preset ', h('select', { testid: 'preset', onchange: e => this.applyPreset(e.target.value) },
          CATEGORIES.map(c => h('optgroup', { label: c.name },
            PRESETS.filter(p => p.category === c.id).map(p =>
              h('option', { value: p.id, selected: p.id === this.presetId, title: p.description ?? '' }, p.name)))))),
        h('label', {}, 'Gen ', select('generation', Object.keys(WEATHER_BY_GEN).map(g => [Number(g), g]), 'generation')),
        h('label', {}, 'Format ', select('format', FORMAT_OPTIONS, 'format')),
        h('label', {}, 'Type ', select('type', [['wild', 'wild'], ['trainer', 'trainer']], 'type')),
        h('label', {}, 'Seed ', h('input', { testid: 'seed', type: 'number', value: this.setup.seed, oninput: set('seed') })),
        h('label', {}, 'Weather ', select('weather', [['', 'none'],
          ...Object.entries(WEATHER_NAMES)], 'weather')),
        h('label', {}, 'Trainer ', h('input', { testid: 'enemy-name', value: this.setup.enemyName ?? '', placeholder: 'TRAINER', oninput: set('enemyName') })),
        h('label', { title: 'The trainer\'s battle sprite: a name from characters/trainer (character\'s worlds/_base), or a path' }, 'Sprite ',
          h('input', { testid: 'enemy-sprite', list: 'hx-trainer-sprites', value: this.setup.enemySprite ?? '', placeholder: 'none',
            oninput: e => { set('enemySprite')(e); this._spritePreview(e.target.value); } }),
          h('datalist', { id: 'hx-trainer-sprites' }, this.trainerSprites.map(n => h('option', { value: n }))),
          h('img', { testid: 'enemy-sprite-preview', class: 'hx-trainer-preview', alt: '',
            src: this.setup.enemySprite ? this._spriteUrl(this.setup.enemySprite) : null, hidden: !this.setup.enemySprite })),
        h('label', { title: 'The enemy AI preset (docs/AI.md). Default = random' }, 'Enemy AI ',
          select('enemyAi', [['', 'default'], ...Object.keys(AI_PRESETS).map(k => [k, k])], 'enemy-ai')),
        h('label', { title: 'AI flags to add, or with a leading - remove (switching, items, checkBadMove, tryToFaint, boss …)' }, 'AI flags ',
          h('input', { testid: 'enemy-ai-flags', value: this.setup.enemyAiFlags ?? '', placeholder: 'switching, -items', oninput: set('enemyAiFlags') })),
        h('label', { title: 'The enemy trainer\'s items (up to 4; trainer battles, used with the items flag)' }, 'Enemy items ',
          h('input', { testid: 'enemy-items', value: this.setup.enemyItems ?? '', placeholder: 'hyper_potion, x_attack', oninput: set('enemyItems') })),
        h('label', {}, 'Bag ', h('input', { testid: 'bag', class: 'hx-bag-input', value: this.setup.bag ?? '', placeholder: 'poke_ball: 10', oninput: set('bag') })),
        h('label', { title: 'Species caught: turns on critical captures (Gen 3; a PokeRogue extra). Empty = off' }, 'Dex caught ',
          h('input', { testid: 'dex-caught', class: 'hx-num-input', value: this.setup.dexCaught ?? '', placeholder: 'off', oninput: set('dexCaught') })),
        h('label', {}, 'Catching Charm ', select('catchingCharm', [['', 'no'], ['1', 'yes']], 'catching-charm')),
        h('label', { title: 'SAFARI BALLs left: a Safari Zone battle (wild singles). Empty = not one' }, 'Safari balls ',
          h('input', { testid: 'safari', class: 'hx-num-input', value: this.setup.safari ?? '', placeholder: 'off', oninput: set('safari') })),
        h('label', { title: 'A Pokémon Tower ghost (wild singles), without or with the SILPH SCOPE' }, 'Ghost ',
          select('ghost', [['', 'no'], ['veiled', 'unidentified'], ['unveiled', 'Silph Scope']], 'ghost')),
        h('label', { title: 'The catchExp battle feature: a catch gives EXP as a knock-out does (Gen 6+ games)' }, 'Catch EXP ', select('catchExp', [['', 'off'], ['1', 'on']], 'catch-exp')),
        h('label', { title: 'The abilityGen battle feature: which generation\'s version of each ability applies (Sturdy, Static, Sand Veil …)' }, 'Ability gen ',
          select('abilityGen', [['', 'the battle\'s'], ['3', 'Gen 3'], ['4', 'Gen 4'], ['5', 'Gen 5']], 'ability-gen')),
        h('label', { title: 'The terastallization battle feature: once a battle each trainer can Terastallize a Pokémon into its Tera Type (the team line `Tera Type: Fire`; default its first type) as it picks a move' }, 'Tera ',
          select('tera', [['', 'Gen 9+'], ['1', 'on'], ['0', 'off']], 'tera')),
        h('label', { title: 'Ruleset horde.catchWhenOneLeft' }, 'Horde catch ', select('hordeCatch', [['', 'last one left'], ['any', 'any of them']], 'horde-catch')),
        h('label', { title: 'options.extras.passives: a second ability per Pokémon (PokeRogue). Bosses always have theirs.' }, 'Passives ', select('passives', [['', 'bosses only'], ['1', 'everyone']], 'passives')),
        h('label', { title: 'One controller per trainer (human or ai): 1, or one per player slot. The player team is dealt out in turn; each trainer gets the bag. Empty = one plain party' }, 'Trainers ',
          h('input', { testid: 'trainers', value: this.setup.trainers ?? '', placeholder: 'one (human, ai, ai, ai)', oninput: set('trainers') })),
      ),
      this.presetDescription() ? h('p', { class: 'hx-hint', testid: 'preset-description' }, this.presetDescription()) : null,
      h('div', { class: 'hx-parties' },
        h('label', {}, 'Player team (Showdown format)', h('textarea', { testid: 'player-party', rows: 18, spellcheck: 'false', value: this.setup.player, oninput: set('player') })),
        h('label', {}, 'Enemy team (Showdown format)', h('textarea', { testid: 'enemy-party', rows: 18, spellcheck: 'false', value: this.setup.enemy, oninput: set('enemy') })),
      ),
      h('p', { class: 'hx-hint' }, 'Paste a Pokémon Showdown team: one block per Pokémon, a blank line between them. ',
        'Defaults as in Showdown: Level 100, IVs 31, EVs 0 (Gen 1/2: 252). Extra harness lines: ',
        h('code', {}, 'HP: 12'), ' and ', h('code', {}, 'Status: par'), ' (slp, psn, tox, brn, par, frz).'),
      h('button', { class: 'hx-primary', testid: 'start', onclick: () => this.start() }, 'Start battle'),
      h('details', { class: 'hx-import' },
        h('summary', {}, 'Load a replay'),
        h('textarea', { testid: 'replay-input', rows: 6, spellcheck: 'false', oninput: e => { replayText = e.target.value; } }),
        h('button', { testid: 'load-replay', onclick: () => this._guard(() => this.loadReplay(replayText)) }, 'Load replay'),
      ),
    );
  }

  presetDescription() {
    return presetById(this.presetId)?.description ?? '';
  }

  // ─── Battle ───────────────────────────────────────────────────────────────

  renderBattle() {
    const state = this.session.state;
    return h('div', { class: 'hx-battle' },
      this.renderArena(state),
      h('div', { class: 'hx-controls' },
        h('div', { class: 'hx-commandbar' }, this.renderTextbox(), this.renderRequest(state)),
        this.renderTrainers(state),
        this.renderForces(),
      ),
      this.renderLogTabs(),
    );
  }

  /** `player.trainers`: each trainer's controller, with a button to hand it over (drop out / join back). */
  renderTrainers(state) {
    const { trainers } = state.sides[0];
    if (!trainers || this.session.request?.kind === 'end') return null;
    return h('section', { class: 'hx-trainers', testid: 'trainers-panel' },
      h('div', { class: 'hx-slothead' }, 'Trainers'),
      h('div', { class: 'hx-buttons' }, trainers.map(t => h('button', {
        testid: `controller-${t.id}`, 'data-controller': t.controller,
        title: t.controller === 'human' ? 'Drop out: the AI plays this trainer' : 'Join back: you play this trainer',
        onclick: () => this.setController(t.id, t.controller === 'human' ? 'ai' : 'human'),
      }, `${t.name}: ${t.controller === 'human' ? 'you' : 'AI'} → ${t.controller === 'human' ? 'hand to AI' : 'take over'}`))));
  }

  /** The name of a player-side trainer, from its id. */
  trainerName(owner) {
    return this.session.state.sides[0].trainers?.find(t => t.id === owner)?.name ?? owner;
  }

  // ─── Arena ────────────────────────────────────────────────────────────────

  /** The battle arena: enemy side top right, player side bottom left, over a battlescene background. */
  renderArena(state) {
    const weather = state.field.weather;
    const conds = state.field.conditions.flatMap((c, side) => Object.entries(c).map(([k, v]) =>
      `${side === 0 ? 'Player' : 'Enemy'} ${k}${v?.layers ? ` ×${v.layers}` : ''}${v?.turns != null ? ` (${v.turns})` : ''}`));
    const bg = arenaBackground(weather);
    return h('section', {
      // Inline url()s resolve against the page; inside a CSS variable they would resolve against harness.css.
      class: 'hx-arena', testid: 'field', 'data-background': bg,
      style: `background-image:url("${this.basePath}battlescene/${bg}_bg.png")`,
    },
    h('div', { class: 'hx-fieldinfo', testid: 'field-info' },
      `Turn ${state.turn}`, weather ? ` · ${weather}` : '', conds.length ? ` · ${conds.join(', ')}` : ''),
    this.renderSide(state, 1, bg),
    this.renderSide(state, 0, bg),
    );
  }

  renderSide(state, index, bg = 'field') {
    const side = state.sides[index];
    const active = side.slots.map(pi => (pi >= 0 ? side.party[pi] : null));
    const bench = side.party.filter(m => !side.slots.includes(m.partyIndex));
    const density = active.length > 3 ? ' hx-many' : active.length > 1 ? ' hx-multi' : '';
    return h('div', { class: `hx-sidepanel hx-side-${index}${density}`, testid: `side-${index}` },
      h('div', { class: 'hx-sidehead' },
        h('span', { class: 'hx-sidename' }, index === 0 ? (side.name ?? 'PLAYER') : (side.wild ? 'Wild' : side.name ?? 'TRAINER')),
        h('span', { class: 'hx-balls', title: 'Party' }, side.party.map(m =>
          h('span', { class: `hx-ball${m.hp <= 0 ? ' fainted' : m.status ? ' statused' : ''}`, title: `${m.name} ${m.hp}/${m.maxHp}` })))),
      h('div', { class: 'hx-actives' }, active.map((m, slot) => (m
        ? this.renderBattler(m, index, bg)
        : h('div', { class: 'hx-mon hx-empty', testid: `empty-${battlerIndexOf(index, slot)}` }, '(empty)')))),
      bench.length ? h('div', { class: 'hx-bench', testid: `bench-${index}` }, bench.map(m =>
        h('span', { class: `hx-benchmon${m.hp <= 0 ? ' fainted' : ''}`, title: `${m.hp}/${m.maxHp}` },
          `${m.name} ${m.hp}/${m.maxHp}${m.status ? ` ${m.status}` : ''}${m.owner ? ` (${this.trainerName(m.owner)})` : ''}`
          + (m.reviveTurn != null ? ` · back at the end of turn ${m.reviveTurn}` : '')))) : null,
    );
  }

  /** The URL of an enemySprite form value (a name or a path under basePath, or a URL). */
  _spriteUrl(value) {
    const path = spriteFromSetup(value);
    return /^(?:[a-z]+:|\/)/i.test(path) ? path : `${this.basePath}${path}`;
  }

  /** Show the typed trainer sprite next to the field (hidden when empty or not found). */
  _spritePreview(value) {
    const img = this.root.querySelector('[data-testid="enemy-sprite-preview"]');
    if (!img) return;
    img.hidden = !String(value).trim();
    if (img.hidden) img.removeAttribute('src');
    else {
      img.onerror = () => { img.hidden = true; };
      img.src = this._spriteUrl(value);
    }
  }

  /** One battler: a game-style info box and its sprite on a platform. */
  renderBattler(m, sideIndex, bg = 'field') {
    const stages = Object.entries(m.stages).filter(([, v]) => v).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`);
    const pct = m.maxHp ? Math.max(0, Math.round((m.hp / m.maxHp) * 100)) : 0;
    const fill = hpClass(m.hp, m.maxHp);
    const { boss } = m;
    // A boss (boss segments) gets one bar per segment instead of one HP bar.
    const bars = boss
      ? h('div', { class: 'hx-bossbars', testid: `boss-bars-${m.battlerIndex}` }, bossBars(m.hp, m.maxHp, boss).map(b =>
        h('div', { class: `hx-hpbar hx-bossbar${b.broken ? ' broken' : ''}` }, h('div', { class: `hx-hpfill ${fill}`, style: `width:${b.pct}%` }))))
      : h('div', { class: 'hx-hpbar' }, h('div', { class: `hx-hpfill ${fill}`, style: `width:${pct}%` }));
    return h('div', { class: `hx-mon${m.hp <= 0 ? ' fainted' : ''}${boss ? ' hx-boss' : ''}`, testid: `battler-${m.battlerIndex}` },
      h('div', { class: 'hx-infobox' },
        h('div', { class: 'hx-name' }, h('span', { class: 'hx-monname' }, `${m.name} `), h('small', {}, `Lv${m.level}`),
          m.shiny ? h('span', { class: 'hx-shiny', title: 'Shiny', testid: `shiny-${m.battlerIndex}` }, '★') : null,
          boss ? h('span', { class: 'hx-bossbadge', title: `${boss.segments} health bars` }, 'BOSS') : null,
          m.status ? h('span', { class: `hx-status s-${m.status}`, testid: `status-${m.battlerIndex}` }, m.status) : null),
        h('div', { class: 'hx-hprow' }, h('span', { class: 'hx-hplabel' }, 'HP'), bars),
        h('div', { class: 'hx-hp', testid: `hp-${m.battlerIndex}` }, `${m.hp}/${m.maxHp}`),
        boss ? h('div', { class: 'hx-small', testid: `shields-${m.battlerIndex}` },
          `Shields: ${boss.segmentIndex} of ${boss.segments - 1} left`
          + (boss.actionsPerTurn > 1 ? ` · ${boss.actionsPerTurn} actions a turn` : '')) : null,
        h('div', { class: 'hx-small' }, m.types.join('/'),
          m.teraType ? h('span', { class: 'hx-terabadge', title: 'Terastallized', testid: `tera-${m.battlerIndex}` }, `TERA ${m.teraType}`) : null,
          m.owner ? h('span', { testid: `owner-${m.battlerIndex}` }, ` · ${this.trainerName(m.owner)}`) : null),
        stages.length ? h('div', { class: 'hx-small', testid: `stages-${m.battlerIndex}` }, stages.join(', ')) : null,
        m.tags.length ? h('div', { class: 'hx-small hx-tags', testid: `tags-${m.battlerIndex}` }, m.tags.join(', ')) : null,
      ),
      h('div', { class: 'hx-spritewrap', style: `background-image:url("${this.basePath}battlescene/${bg}_base1.png")` },
        h('img', { class: 'hx-sprite', alt: '', testid: `sprite-${m.battlerIndex}`,
          src: `${this.basePath}${pokemonSprite(m.species, { back: sideIndex === 0, shiny: !!m.shiny, gender: m.gender }).path}` })),
    );
  }

  /** The game-style text box: the messages from the last step. */
  renderTextbox() {
    const lines = this.session.lastEvents.filter(e => e.type === 'message').map(e => e.text);
    return h('div', { class: 'hx-textbox', testid: 'textbox' },
      lines.length ? lines.map(t => h('div', {}, t)) : h('div', { class: 'hx-dim' }, '…'));
  }

  // ─── Requests ─────────────────────────────────────────────────────────────

  renderRequest(state) {
    const req = this.session.request;
    const body = !req ? h('p', {}, 'No request.')
      : req.kind === 'commands' ? this.renderCommands(req, state)
        : req.kind === 'switch' ? this.renderSwitch(req, state)
          : req.kind === 'learnMove' ? this.renderLearnMove(req)
            : req.kind === 'catch' ? this.renderCatch(req)
            : req.kind === 'safari' ? this.renderSafari(req)
            : req.kind === 'end' ? this.renderEnd(req)
            : h('pre', {}, JSON.stringify(req, null, 2));
    return h('section', { class: 'hx-request', testid: 'request', 'data-kind': req?.kind ?? 'none' }, body);
  }

  // The game's command flow, one Pokémon at a time: the action menu (FIGHT, BAG, POKéMON, RUN), then the
  // move list, target, party or bag screen. Back steps out of a screen; on the action menu it takes back
  // the previous Pokémon's choice.
  renderCommands(req, state) {
    const party = state.sides[0].party;
    const nameAt = i => {
      const side = state.sides[sideOfIndex(i)];
      const pi = side.slots[slotOfIndex(i)];
      return pi >= 0 ? `${side.party[pi].name}${sideOfIndex(i) === 0 ? ' (ally)' : ''}` : `slot ${i}`;
    };
    const s = this.currentSlot();
    const chosen = req.slots.filter(r => this.pending.has(r.slot)).map(r => h('div', { class: 'hx-chosen', testid: `chosen-${r.slot}` },
      `${r.name}: ${describe(this.pending.get(r.slot), r, party, nameAt)}`));
    if (!s) return h('div', {}, chosen);
    const view = this.menu.view;
    const body = view === 'fight' ? this.renderFightMenu(s)
      : view === 'target' ? this.renderTargetMenu(s, nameAt)
        : view === 'pokemon' ? this.renderPartyMenu(s, state)
          : view === 'bag' ? this.renderBagMenu(s, req)
            : view === 'ballTarget' ? this.renderBallTargetMenu(s, req, nameAt)
            : view === 'itemTarget' || view === 'itemMove' ? this.renderItemTargetMenu(s, party)
              : this.renderActionMenu(s, req);
    return h('div', { class: 'hx-command', testid: `slot-${s.slot}`, 'data-view': view },
      chosen.length ? h('div', { class: 'hx-chosenlist' }, chosen) : null,
      body);
  }

  /** The slot being chosen for: the first one without a command yet. */
  currentSlot() {
    return this.session.request?.slots?.find(s => !this.pending.has(s.slot)) ?? null;
  }

  /** Open a screen of the command menu. */
  openMenu(view, extra = {}) {
    this.menu = { view, ...extra };
    return this.render();
  }

  /** Back: out of a screen, or (on the action menu) take back the previous Pokémon's choice. */
  back() {
    const { view } = this.menu;
    if (view === 'target') return this.openMenu('fight', { tera: this.menu.tera });
    if (view === 'itemMove') return this.openMenu('itemTarget', { item: this.menu.item });
    if (view === 'itemTarget' || view === 'ballTarget') return this.openMenu('bag');
    if (view !== 'main') return this.openMenu('main');
    const last = [...this.pending.keys()].pop();
    if (last != null) this.pending.delete(last);
    return this.render();
  }

  _backButton(label = 'Back') {
    return h('button', { class: 'hx-back', testid: 'back', onclick: () => this.back() }, label);
  }

  renderActionMenu(s, req) {
    const canBack = this.pending.size > 0;
    const bagLeft = (s.bag ?? req.bag ?? []).some(b => b.count - this._chosenItems(b.item, s) > 0);
    const fight = () => {
      // Gen 1 partial trapping continues the attack; no PP left means Struggle.
      if (s.continuing) return this.choose(s.slot, { type: 'fight', moveIndex: s.continuing.moveIndex });
      if (s.struggle) return this.choose(s.slot, { type: 'fight', moveIndex: -1 });
      return this.openMenu('fight');
    };
    return h('div', { class: 'hx-actionmenu' },
      h('div', { class: 'hx-prompt', testid: 'prompt' }, `What will ${s.name} do?${s.owner ? ` (${this.trainerName(s.owner)})` : ''}`),
      h('div', { class: 'hx-menugrid' },
        h('button', { class: 'hx-menubtn m-fight', testid: 'menu-fight', onclick: fight },
          s.continuing ? 'FIGHT ▸ continue' : s.struggle ? 'FIGHT ▸ Struggle' : 'FIGHT'),
        h('button', { class: 'hx-menubtn m-bag', testid: 'menu-bag', disabled: !bagLeft, onclick: () => this.openMenu('bag') }, 'BAG'),
        h('button', {
          class: 'hx-menubtn m-pokemon', testid: 'menu-pokemon', onclick: () => this.openMenu('pokemon'),
        }, 'POKéMON'),
        h('button', {
          class: 'hx-menubtn m-run', testid: 'run', disabled: !s.canRun,
          title: s.canRun ? '' : "Can't run from this battle", onclick: () => this.submit({ type: 'run' }),
        }, 'RUN')),
      // Triples: an edge Pokémon may move to the centre instead of acting.
      s.canShift ? h('button', {
        class: 'hx-menubtn m-shift', testid: 'menu-shift', onclick: () => this.choose(s.slot, { type: 'shift' }),
      }, 'SHIFT') : null,
      canBack ? this._backButton(`Back to ${this.session.request.slots.find(r => r.slot === [...this.pending.keys()].pop())?.name ?? 'previous'}`) : null);
  }

  /**
   * The type this slot can Terastallize into, or null: the request's `canTerastallize`, unless a Pokémon of the
   * same trainer already chose to this turn (one per trainer).
   */
  teraOptionFor(s) {
    if (!s.canTerastallize) return null;
    const owner = s.owner ?? '';
    const req = this.session.request.slots;
    const taken = [...this.pending.values()].some(c => c.terastallize && (req.find(r => r.slot === c.slot)?.owner ?? '') === owner);
    return taken ? null : s.canTerastallize;
  }

  /** A fight command, with `terastallize` when the FIGHT screen's toggle is on. */
  _fight(s, command) {
    return this.choose(s.slot, { type: 'fight', ...command, ...(this.menu.tera && this.teraOptionFor(s) ? { terastallize: true } : {}) });
  }

  renderFightMenu(s) {
    const tera = this.teraOptionFor(s);
    const on = !!(tera && this.menu.tera);
    return h('div', { class: 'hx-fightmenu' },
      h('div', { class: 'hx-prompt' }, `${s.name}: choose a move`),
      tera ? h('button', {
        class: `hx-tera t-${tera}${on ? ' on' : ''}`, testid: 'tera-toggle', 'aria-pressed': String(on),
        title: 'Terastallize as this move is used (once a battle)',
        onclick: () => this.openMenu('fight', { tera: !on }),
      }, on ? `✦ TERASTALLIZE ▸ ${tera} (on)` : `✧ Terastallize ▸ ${tera}`) : null,
      h('div', { class: 'hx-buttons hx-moves' }, s.moves.map(m => h('button', {
        class: `hx-move t-${m.type}`, testid: `move-${s.slot}-${m.moveIndex}`, disabled: m.disabled,
        title: `${m.type} · ${m.target}`,
        onclick: () => (m.targets.length
          ? this.openMenu('target', { moveIndex: m.moveIndex, tera: on })
          : this._fight(s, { moveIndex: m.moveIndex })),
      }, h('span', { class: 'hx-movename' }, m.name),
      h('small', {}, `${m.type} · PP ${m.pp}/${m.maxPp}`)))),
      this._backButton());
  }

  renderTargetMenu(s, nameAt) {
    const move = s.moves.find(m => m.moveIndex === this.menu.moveIndex);
    // Foes on one row, the player's own side on another.
    const row = (side, label, testid) => {
      const targets = move.targets.filter(t => sideOfIndex(t) === side);
      return targets.length ? h('div', { class: 'hx-buttons hx-target-row', testid },
        h('span', { class: 'hx-small hx-row-label' }, label),
        targets.map(t => h('button', {
          testid: `target-${t}`, onclick: () => this._fight(s, { moveIndex: move.moveIndex, target: t }),
        }, nameAt(t)))) : null;
    };
    return h('div', {},
      h('div', { class: 'hx-prompt' }, `${move.name}${this.menu.tera && this.teraOptionFor(s) ? ' (Terastallize)' : ''}: choose a target`),
      row(1, 'Foes', 'targets-foes'),
      row(0, 'Your side', 'targets-allies'),
      this._backButton());
  }

  /** The party screen: shift to a benched Pokémon. */
  renderPartyMenu(s, state) {
    const { party, slots } = state.sides[0];
    const taken = new Set([...this.pending.values()].filter(c => c.type === 'switch').map(c => c.partyIndex));
    const why = m => (m.hp <= 0 ? 'fainted' : taken.has(m.partyIndex) ? 'chosen'
      : slots.includes(m.partyIndex) ? 'in battle' : "can't switch now");
    return h('div', {},
      h('div', { class: 'hx-prompt' }, s.switchOptions.length ? `Switch ${s.name} for which POKéMON?` : `${s.name} can't be switched out!`),
      this.partyList(party, m => (s.switchOptions.includes(m.partyIndex) && !taken.has(m.partyIndex)
        ? { testid: `switch-${s.slot}-${m.partyIndex}`, onclick: () => this.choose(s.slot, { type: 'switch', partyIndex: m.partyIndex }) }
        : { note: why(m) })),
      this._backButton());
  }

  /** The bag: Poké Balls, then medicine and PP items, then battle items. */
  renderBagMenu(s, req) {
    const left = b => b.count - this._chosenItems(b.item, s);
    const pockets = [
      ['Poké Balls', b => b.use === 'ball'],
      ['Medicine', b => b.use === 'medicine' || b.use === 'pp'],
      ['Battle items', b => b.use !== 'ball' && b.use !== 'medicine' && b.use !== 'pp'],
    ];
    const use = b => {
      // A horde that allows catching any of them: pick which one first (request.ballTargets).
      if (b.use === 'ball') return req.ballTargets ? this.openMenu('ballTarget', { item: b.item }) : this.choose(s.slot, { type: 'ball', item: b.item });
      if (b.use === 'medicine' || b.use === 'pp') return this.openMenu('itemTarget', { item: b });
      return this.choose(s.slot, { type: 'item', item: b.item });
    };
    return h('div', { class: 'hx-bag', testid: 'bag' },
      h('div', { class: 'hx-prompt' }, 'Use which item?'),
      pockets.map(([label, test]) => {
        const items = (s.bag ?? req.bag ?? []).filter(test);
        return items.length ? h('div', { class: 'hx-buttons hx-pocket' }, h('span', { class: 'hx-small hx-row-label' }, label),
          items.map(b => h('button', {
            testid: `${b.use === 'ball' ? 'ball' : 'item'}-${s.slot}-${b.item}`, disabled: left(b) < 1, onclick: () => use(b),
          }, `${itemLabel(b.item)} ×${left(b)}`))) : null;
      }),
      this._backButton());
  }

  /** A ball in a horde that allows catching any of them: pick the wild Pokémon. */
  renderBallTargetMenu(s, req, nameAt) {
    const { item } = this.menu;
    return h('div', {},
      h('div', { class: 'hx-prompt' }, `${itemLabel(item)}: throw it at which POKéMON?`),
      h('div', { class: 'hx-buttons hx-target-row', testid: 'ball-targets' },
        req.ballTargets.map(t => h('button', {
          testid: `ball-target-${t}`, onclick: () => this.choose(s.slot, { type: 'ball', item, target: t }),
        }, nameAt(t)))),
      this._backButton());
  }

  /** Medicine / PP item: pick the party member, then (Ether-type) the move. */
  renderItemTargetMenu(s, party) {
    const { item, target } = this.menu;
    const label = itemLabel(item.item);
    if (this.menu.view === 'itemMove') {
      const m = party[target];
      return h('div', {},
        h('div', { class: 'hx-prompt' }, `${label}: restore which move of ${m.name}?`),
        h('div', { class: 'hx-buttons hx-moves' }, m.moves.map((mv, i) => h('button', {
          class: `hx-move t-${mv.type}`, testid: `itemmove-${i}`,
          onclick: () => this.choose(s.slot, { type: 'item', item: item.item, target, moveIndex: i }),
        }, h('span', { class: 'hx-movename' }, mv.name), h('small', {}, `PP ${mv.pp}/${mv.maxPp}`)))),
        this._backButton());
    }
    return h('div', {},
      h('div', { class: 'hx-prompt' }, `Use the ${label} on which POKéMON?`),
      this.partyList(party, m => (s.owner && m.owner && m.owner !== s.owner ? { note: this.trainerName(m.owner) } : {
        testid: `itemtarget-${m.partyIndex}`,
        onclick: () => (item.ppOne
          ? this.openMenu('itemMove', { item, target: m.partyIndex })
          : this.choose(s.slot, { type: 'item', item: item.item, target: m.partyIndex })),
      })),
      this._backButton());
  }

  /**
   * The party as game-style cards. `pick(mon)` gives `{testid, onclick}` for a selectable card or
   * `{note}` for one that can't be picked.
   */
  partyList(party, pick) {
    return h('div', { class: 'hx-party', testid: 'party' }, party.map(m => {
      const p = pick(m);
      const pct = m.maxHp ? Math.max(0, Math.round((m.hp / m.maxHp) * 100)) : 0;
      return h('button', {
        class: `hx-partymon${m.hp <= 0 ? ' fainted' : ''}`, testid: p.testid ?? `party-${m.partyIndex}`,
        disabled: !p.onclick, onclick: p.onclick,
      },
      h('span', { class: 'hx-partyname' },
        h('img', { class: 'hx-partyicon', alt: '', testid: `party-icon-${m.partyIndex}`,
          src: `${this.basePath}${pokemonIcon(m.species, { shiny: !!m.shiny, gender: m.gender }).path}` }),
        `${m.name} `, h('small', {}, `Lv${m.level}`),
        m.shiny ? h('span', { class: 'hx-shiny', title: 'Shiny' }, '★') : null,
        m.status ? h('span', { class: `hx-status s-${m.status}` }, m.status) : null),
      h('span', { class: 'hx-hpbar' }, h('span', { class: `hx-hpfill ${hpClass(m.hp, m.maxHp)}`, style: `width:${pct}%` })),
      h('small', {}, `${m.hp}/${m.maxHp}${p.note ? ` · ${p.note}` : ''}`));
    }));
  }

  /** Items already picked this turn from the bag slot `s` uses (each trainer's own bag when the slot has one). */
  _chosenItems(item, s) {
    const slots = this.session.request.slots;
    const sameBag = c => !s?.bag || slots.find(r => r.slot === c.slot)?.owner === s.owner;
    return [...this.pending.values()].filter(c => (c.type === 'ball' || c.type === 'item') && c.item === item && sameBag(c)).length;
  }

  /** A switch request (a faint, U-turn-style or forced switch): one slot at a time, on the party screen. */
  renderSwitch(req, state) {
    const party = state.sides[0].party;
    const taken = new Set([...this.pending.values()].map(c => c.partyIndex));
    const s = req.slots.find(r => !this.pending.has(r.slot));
    const chosen = req.slots.filter(r => this.pending.has(r.slot)).map(r => h('div', { class: 'hx-chosen' },
      `Slot ${r.slot}: ${party[this.pending.get(r.slot).partyIndex].name}`));
    if (!s) return h('div', {}, chosen);
    return h('div', { testid: `switch-slot-${s.slot}` },
      chosen,
      h('div', { class: 'hx-prompt' }, `Choose a POKéMON to send out${req.slots.length > 1 ? ` (slot ${s.slot})` : ''}${s.owner ? ` for ${this.trainerName(s.owner)}` : ''}`),
      h('div', { class: 'hx-small' }, `Reason: ${req.reason}`),
      this.partyList(party, m => (s.options.includes(m.partyIndex) && !taken.has(m.partyIndex)
        ? { testid: `replace-${s.slot}-${m.partyIndex}`, onclick: () => this.chooseSwitch(s.slot, m.partyIndex) }
        : { note: m.hp <= 0 ? 'fainted' : taken.has(m.partyIndex) ? 'chosen' : 'in battle' })),
      this.pending.size ? h('button', {
        class: 'hx-back', testid: 'back', onclick: () => { this.pending.delete([...this.pending.keys()].pop()); this.render(); },
      }, 'Back') : null);
  }

  /** A level-up move with four already known: pick the move to forget, or give the new one up (HMs stay). */
  renderLearnMove(req) {
    return h('div', { testid: 'learn-move' },
      h('div', { class: 'hx-prompt' }, `${req.pokemon} wants to learn ${req.moveName}. Forget which move?`),
      h('div', { class: 'hx-small' }, `New: ${req.moveName} · ${req.moveType} · PP ${req.movePp}`),
      h('div', { class: 'hx-buttons hx-moves' }, req.moves.map(m => h('button', {
        class: `hx-move t-${m.type}`, testid: `forget-${m.index}`, disabled: !m.forgettable,
        title: m.forgettable ? '' : "HM moves can't be forgotten now.",
        onclick: () => this.submit({ forget: m.index }),
      }, h('span', { class: 'hx-movename' }, m.name),
      h('small', {}, `${m.type} · PP ${m.pp}/${m.maxPp}${m.forgettable ? '' : ' · HM'}`)))),
      h('button', { class: 'hx-back', testid: 'forget-none', onclick: () => this.submit({ forget: null }) },
        `Don't learn ${req.moveName}`));
  }

  /** A won raid: each trainer asked picks a ball to throw at the boss, or passes. */
  renderCatch(req) {
    const t = req.trainers.find(x => !this.pending.has(x.owner));
    const chosen = req.trainers.filter(x => this.pending.has(x.owner)).map(x => h('div', { class: 'hx-chosen' },
      `${x.name}: ${this.pending.get(x.owner).item ? `throw a ${ballLabel(this.pending.get(x.owner).item)}` : 'no throw'}`));
    if (!t) return h('div', {}, chosen);
    return h('div', { testid: `catch-${t.owner}` },
      chosen,
      h('div', { class: 'hx-prompt' }, `${req.pokemon.name} (Lv${req.pokemon.level}) was beaten! ${t.name}, throw a ball?`),
      h('div', { class: 'hx-buttons' },
        t.balls.map(b => h('button', { testid: `catch-${t.owner}-${b.item}`, onclick: () => this.chooseCatch(t.owner, b.item) },
          `${ballLabel(b.item)} ×${b.count}`)),
        h('button', { testid: `catch-${t.owner}-none`, onclick: () => this.chooseCatch(t.owner, null) }, "Don't throw")),
      this.pending.size ? h('button', {
        class: 'hx-back', testid: 'back', onclick: () => { this.pending.delete([...this.pending.keys()].pop()); this.render(); },
      }, 'Back') : null);
  }

  /** A Safari Zone turn: BALL, BAIT, ROCK, RUN. */
  renderSafari(req) {
    return h('div', { testid: 'safari-turn' },
      h('div', { class: 'hx-prompt', testid: 'safari-balls' }, `Wild ${req.pokemon}. SAFARI BALLS left: ${req.balls}`),
      h('div', { class: 'hx-buttons' },
        req.commands.map(type => h('button', { testid: `safari-${type}`, onclick: () => this.submit({ type }) }, type.toUpperCase()))));
  }

  renderEnd(req) {
    const r = req.result;
    const all = this.session.battle.field.player.party;
    // With player.trainers the top-level party indexes are the first human trainer's (or the first trainer's).
    const lead = r.trainers && (r.trainers.find(t => t.controller === 'human') ?? r.trainers[0]);
    const party = lead ? all.filter(b => b.owner === lead.id) : all;
    const exp = r.trainers ? [] : (r.expGained ?? []).map((n, i) => (n ? `${party[i].name} +${n}` : null)).filter(Boolean);
    const by = c => (c.owner ? ` (${this.trainerName(c.owner)})` : '');
    return h('div', { testid: 'result' },
      h('div', { class: `hx-outcome o-${r.outcome}`, testid: 'outcome' }, `Battle over: ${r.outcome} after ${r.turns} turn(s)`),
      (r.catches ?? []).length ? h('div', { testid: 'caught' }, `Caught: ${r.catches.map(c => `${String(c.spec.species).toUpperCase()}${c.spec.shiny ? ' ★' : ''} L${c.metLevel} in a ${ballLabel(c.ball)}${by(c)}`).join(', ')}`) : null,
      (r.trainers ?? []).map(t => h('div', { testid: `result-${t.id}` },
        `${t.name} (${t.controller}): EXP ${t.expGained.reduce((a, n) => a + n, 0)}, caught ${t.caught.length}`)),
      r.money ? h('div', {}, `Money: ${r.money}`) : null,
      exp.length ? h('div', { testid: 'exp-gained' }, `EXP: ${exp.join(', ')}`) : null,
      (r.pendingEvolutions ?? []).map(e => h('div', { testid: `evolution-${e.partyIndex}` },
        `${party[e.partyIndex].name} is ready to evolve (into #${e.into})`)),
      h('details', {}, h('summary', {}, 'BattleResult'), h('pre', {}, JSON.stringify(r, null, 2))));
  }

  // ─── Forcing ──────────────────────────────────────────────────────────────

  renderForces() {
    const pending = this.session.pendingForces;
    let label = '';
    let values = '';
    return h('section', { class: 'hx-forces', testid: 'forces' },
      h('div', { class: 'hx-slothead' }, 'Force the next rolls'),
      h('div', { class: 'hx-buttons' }, FORCES.map(f => h('button', { testid: `force-${f.id}`, onclick: () => this.quickForce(f.id) }, f.name))),
      h('div', { class: 'hx-row' },
        h('input', { testid: 'force-label', placeholder: 'label (sleepTurns, multiHit …)', oninput: e => { label = e.target.value.trim(); } }),
        h('input', { testid: 'force-values', placeholder: 'values: 0, 3', oninput: e => { values = e.target.value; } }),
        h('button', {
          testid: 'force-custom',
          onclick: () => this.force(label, ...values.split(/[\s,]+/).filter(Boolean).map(Number)),
        }, 'Force'),
      ),
      h('div', { class: 'hx-small', testid: 'pending-forces' },
        pending.length ? pending.map(([k, v]) => `${k}: ${v.join(', ')}`).join(' · ') : 'Nothing forced.'),
      pending.length ? h('button', { testid: 'clear-forces', onclick: () => this.clearForces() }, 'Clear forced rolls') : null,
    );
  }

  // ─── Logs ─────────────────────────────────────────────────────────────────

  renderMessages() {
    const latest = new Set(this.session.lastEvents.map(e => e.seq));
    let turn = -1;
    const lines = [];
    const names = new Map(); // battlerIndex → name of the Pokémon there now
    for (const e of this.session.events) {
      if (e.type === 'switch:in') names.set(e.battlerIndex, e.name);
      const note = damageNote(e, names);
      if (e.type !== 'message' && !note) continue;
      if (e.turn !== turn) {
        turn = e.turn;
        lines.push(h('li', { class: 'hx-turn' }, turn === 0 ? 'Start' : `Turn ${turn}`));
      }
      const fresh = latest.has(e.seq) ? ' hx-new' : '';
      lines.push(note
        ? h('li', { class: `hx-note${fresh}`, testid: 'damage-note' }, note)
        : h('li', { class: fresh.trim() || null }, e.text));
    }
    return h('ol', { class: 'hx-messages', testid: 'messages' }, lines);
  }

  renderEvents() {
    const events = this.session.events;
    const types = [...new Set(events.map(e => e.type))].sort();
    const shown = this.eventFilter ? events.filter(e => e.type === this.eventFilter) : events;
    return h('div', {},
      h('div', { class: 'hx-slothead' }, `Showing ${shown.length} of ${events.length}`,
        h('select', { testid: 'event-filter', onchange: e => { this.eventFilter = e.target.value; this.render(); } },
          h('option', { value: '' }, 'all'),
          types.map(t => h('option', { value: t, selected: t === this.eventFilter }, t)))),
      h('ol', { class: 'hx-events', testid: 'events' }, shown.map(e => {
        const { seq, turn, type, ...rest } = e;
        return h('li', { 'data-type': type }, h('b', {}, `${seq} t${turn} ${type} `), JSON.stringify(rest));
      })),
    );
  }

  renderReplay() {
    return h('div', {},
      h('div', { class: 'hx-small' }, 'Config and steps; "Load a replay" on the setup page rebuilds this battle.'),
      h('textarea', { testid: 'replay-output', rows: 8, readonly: true, spellcheck: 'false', value: this.replayJson() }),
      h('button', { testid: 'download-replay', onclick: () => this.download() }, 'Download JSON'));
  }

  /** Messages / Events / Replay tabs. Every panel is rendered; the closed ones are `hidden`. */
  renderLogTabs() {
    const tabs = [
      ['messages', 'Messages', () => this.renderMessages()],
      ['events', `Events (${this.session.events.length})`, () => this.renderEvents()],
      ['replay', 'Replay', () => this.renderReplay()],
    ];
    return h('section', { class: 'hx-logs', testid: 'logs' },
      h('div', { class: 'hx-tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', {
        class: `hx-tab${this.logTab === id ? ' active' : ''}`, role: 'tab', testid: `tab-${id}`,
        'aria-selected': String(this.logTab === id), onclick: () => { this.logTab = id; this.render(); },
      }, label))),
      tabs.map(([id, , body]) => h('div', {
        class: 'hx-tabpanel', role: 'tabpanel', testid: `panel-${id}`, hidden: this.logTab !== id,
      }, body())),
    );
  }

  download() {
    const blob = new Blob([this.replayJson()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `battle-replay-seed${this.session.battle.config.seed}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

/**
 * Battlescene background for the arena: cosmetic, picked from the weather.
 * @param {string|null} weather - WEATHER key
 * @returns {string} background name under public/battlescene/
 */
export function arenaBackground(weather) {
  return { RAIN: 'water', HEAVY_RAIN: 'water', SANDSTORM: 'rocky', HAIL: 'cave1', SNOW: 'cave1' }[weather] ?? 'field';
}

/**
 * The harness's own line for a `damage` or `substitute:damage` event: who was hit, where, how much, and the HP
 * left ("↳ AGGRON (enemy slot 0): 34 damage, 120/154 HP left"), for a critical `catch:throw` (mainline shows
 * no text for it), for a boss's broken shield (`boss:segment-break`) and for a trainer handed to a person or the AI
 * (`trainer:controller`). Not engine text; null for other events.
 * @param {object} e - engine event
 * @param {Map<number, string>} names - battlerIndex → name, from the `switch:in` events so far
 * @returns {string|null}
 */
export function damageNote(e, names) {
  if (e.type === 'catch:throw' && e.critical) return '↳ Critical capture! (one shake check)';
  if (e.type === 'trainer:controller') return `↳ ${e.trainer} is now played by ${e.controller === 'ai' ? 'the AI' : 'a person'}`;
  if (e.type === 'boss:segment-break') {
    const boss = (names.get(e.battlerIndex) ?? `battler ${e.battlerIndex}`).toUpperCase();
    return `↳ ${boss}'s shield broke! (${e.shieldsLeft} of ${e.segments - 1} left)`;
  }
  if (e.type !== 'damage' && e.type !== 'substitute:damage') return null;
  const name = (names.get(e.battlerIndex) ?? `battler ${e.battlerIndex}`).toUpperCase();
  const where = `${e.side === 0 ? 'player' : 'enemy'} slot ${e.slot}`;
  if (e.type === 'substitute:damage') return `↳ ${name}'s SUBSTITUTE (${where}): ${e.amount} damage, ${e.hp} HP left`;
  const cause = e.cause && e.cause !== 'move' ? ` from ${e.cause}` : '';
  return `↳ ${name} (${where}): ${e.amount} damage${cause}, ${e.hp}/${e.maxHp} HP left`;
}

/** 'great_ball' → 'Great Ball'. */
const itemLabel = id => String(id).split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ').replace(/^Poke /, 'Poké ');
const ballLabel = itemLabel;

/** Short text for a chosen slot command. */
function describe(cmd, slotReq, party, nameAt) {
  if (cmd.type === 'switch') return `Switch to ${party[cmd.partyIndex].name}`;
  if (cmd.type === 'ball') return `Throw a ${ballLabel(cmd.item)}${cmd.target != null ? ` at ${nameAt(cmd.target)}` : ''}`;
  if (cmd.type === 'item') return `Use ${itemLabel(cmd.item)}${cmd.target != null ? ` on ${party[cmd.target]?.name}` : ''}`;
  const tera = cmd.terastallize ? ` (Terastallize ▸ ${slotReq.canTerastallize})` : '';
  if (cmd.moveIndex === -1) return `Struggle${tera}`;
  const move = slotReq.moves.find(m => m.moveIndex === cmd.moveIndex);
  return `${move?.name ?? 'move'}${cmd.target != null ? ` → ${nameAt(cmd.target)}` : ''}${tera}`;
}
