import { battlerIndexOf, getBattleSpecies, getMoveDef, normalizeMoveKey } from '@spriteworld/data';
import EventLog from '@Engine/core/EventLog.js';
import { format, statName, MESSAGES, WEATHER_TEXT } from '@Engine/text/messages.js';

// ─── Showdown battle logs → engine events ───────────────────────────────────
// A Pokémon Showdown battle log (the `|switch|…`, `|move|…`, `|-damage|…` protocol a saved replay holds) turned into
// the engine's event stream (docs/Events.md), so BattleScene can play a finished Showdown battle the way it plays one
// of ours. Nothing is simulated: the log already says what happened, and the events only repeat it, with the
// engine's text where it has a line for it (Gen 3 wording: "Foe X", moves in capitals).
//
// `buildReplay(text)` returns `{ state, events, result, unhandled }`: `state` is what a driver's `getState()` gives
// the scene before the battle (generation, format, the parties for the sprites and ball trays), `events` the whole
// battle, `result` the end, and `unhandled` the protocol lines it had no use for (shown on the page). The player's
// side is `p1` unless `perspective: 'p2'`.

/** Showdown gametype → the engine's format and Pokémon per side. */
const GAMETYPES = { singles: ['single', 1], doubles: ['double', 2], triples: ['triple', 3] };

const STATUS_KEYS = { slp: 'SLEEP', par: 'PARALYZED', brn: 'BURNED', psn: 'POISONED', tox: 'TOXIC', frz: 'FROZEN' };
const STATUS_SET_TEXT = {
  SLEEP: '{pokemon} fell asleep!', PARALYZED: '{pokemon} is paralyzed! It may be unable to move!',
  BURNED: '{pokemon} was burned!', POISONED: '{pokemon} was poisoned!', TOXIC: '{pokemon} was badly poisoned!',
  FROZEN: '{pokemon} was frozen solid!',
};
const STATUS_CURE_TEXT = {
  SLEEP: '{pokemon} woke up!', PARALYZED: '{pokemon} was cured of paralysis!', BURNED: "{pokemon}'s burn was healed!",
  POISONED: '{pokemon} was cured of its poisoning!', TOXIC: '{pokemon} was cured of its poisoning!',
  FROZEN: '{pokemon} thawed out!',
};

const STATS = { atk: 'attack', def: 'defense', spa: 'spAttack', spd: 'spDefense', spe: 'speed', accuracy: 'accuracy',
  evasion: 'evasion' };

const WEATHERS = { raindance: 'RAIN', sunnyday: 'SUN', sandstorm: 'SANDSTORM', hail: 'HAIL', snow: 'SNOW',
  snowscape: 'SNOW', desolateland: 'HARSH_SUN', primordialsea: 'HEAVY_RAIN', deltastream: 'STRONG_WINDS' };

/** Side conditions the scene draws (data SIDE_CONDITION); the rest only get their text. */
const SIDE_CONDITIONS = { reflect: 'REFLECT', lightscreen: 'LIGHT_SCREEN', mist: 'MIST', safeguard: 'SAFEGUARD',
  spikes: 'SPIKES' };
const SIDE_START_TEXT = {
  reflect: 'REFLECT raised {team} defense!', lightscreen: 'LIGHT SCREEN raised {team} SP. DEF!',
  mist: '{team} became shrouded in MIST!', safeguard: '{team} became cloaked in a mystical veil!',
  spikes: 'Spikes were scattered all around {team} feet!',
  stealthrock: 'Pointed stones float in the air around {team} feet!',
  toxicspikes: 'Poison spikes were scattered all around {team} feet!',
  stickyweb: 'A sticky web spreads out beneath {team} feet!', tailwind: 'The tailwind blew from behind {team}!',
  auroraveil: 'AURORA VEIL made {team} stronger against physical and special moves!',
};
const SIDE_END_TEXT = {
  reflect: "{Team} REFLECT wore off!", lightscreen: "{Team} LIGHT SCREEN wore off!", mist: '{Team} MIST wore off!',
  safeguard: '{Team} is no longer protected by SAFEGUARD!', tailwind: "{Team} tailwind petered out!",
  auroraveil: "{Team} AURORA VEIL wore off!", spikes: 'The spikes disappeared from around {team} feet!',
  stealthrock: 'The pointed stones disappeared from around {team} feet!',
  toxicspikes: 'The poison spikes disappeared from around {team} feet!',
  stickyweb: 'The sticky web has disappeared from around {team} feet!',
};

/** Showdown volatile effects (`-start` / `-end`) → data VOLATILE keys and their text. */
const VOLATILES = {
  substitute: ['SUBSTITUTE', MESSAGES.madeSubstitute, MESSAGES.substituteFaded],
  confusion: ['CONFUSED', MESSAGES.becameConfused, '{pokemon} snapped out of its confusion!'],
  leechseed: ['SEEDED', '{pokemon} was seeded!', null],
  taunt: ['TAUNT', '{pokemon} fell for the TAUNT!', "{pokemon}'s TAUNT wore off!"],
  encore: ['ENCORE', '{pokemon} received an ENCORE!', "{pokemon}'s ENCORE ended!"],
  attract: ['INFATUATED', '{pokemon} fell in love!', '{pokemon} got over its infatuation!'],
  yawn: ['DROWSY', '{pokemon} grew drowsy!', null],
  disable: ['DISABLED', "{pokemon}'s {move} was disabled!", "{pokemon}'s move is no longer disabled!"],
  focusenergy: ['FOCUS_ENERGY', '{pokemon} is getting pumped!', null],
  ingrain: ['INGRAIN', '{pokemon} planted its roots!', null],
  curse: ['CURSED', '{source} cut its own HP and laid a curse on {pokemon}!', null],
  nightmare: ['NIGHTMARE', '{pokemon} began having a NIGHTMARE!', null],
  torment: ['TORMENT', '{pokemon} was subjected to TORMENT!', null],
  octolock: ['TRAPPED', '{pokemon} can no longer escape because of OCTOLOCK!', null],
  gmaxchistrike: [null, '{pokemon} is getting pumped!', null],
  dynamax: [null, '{pokemon} Dynamaxed!', '{pokemon} returned to its normal size!'],
  perish3: ['PERISH_SONG', null, null], perish2: ['PERISH_SONG', null, null], perish1: ['PERISH_SONG', null, null],
  perish0: ['PERISH_SONG', null, null],
  throatchop: [null, null, null],
};

/**
 * Showdown formes that have their own sprite (`pokemon/front/<id>.png`, PokeAPI form ids): Gen 4–6 formes, Megas and
 * the primal reversions. Anything else uses its species' national dex sprite.
 */
export const FORM_SPRITES = {
  'deoxys-attack': 10001, 'deoxys-defense': 10002, 'deoxys-speed': 10003, 'wormadam-sandy': 10004,
  'wormadam-trash': 10005, 'shaymin-sky': 10006, 'giratina-origin': 10007, 'rotom-heat': 10008, 'rotom-wash': 10009,
  'rotom-frost': 10010, 'rotom-fan': 10011, 'rotom-mow': 10012, 'castform-sunny': 10013, 'castform-rainy': 10014,
  'castform-snowy': 10015, 'basculin-blue-striped': 10016, 'darmanitan-zen': 10017, 'meloetta-pirouette': 10018,
  'tornadus-therian': 10019, 'thundurus-therian': 10020, 'landorus-therian': 10021, 'kyurem-black': 10022,
  'kyurem-white': 10023, 'keldeo-resolute': 10024, 'meowstic-f': 10025, 'aegislash-blade': 10026,
  'venusaur-mega': 10033, 'charizard-mega-x': 10034, 'charizard-mega-y': 10035, 'blastoise-mega': 10036,
  'alakazam-mega': 10037, 'gengar-mega': 10038, 'kangaskhan-mega': 10039, 'pinsir-mega': 10040,
  'gyarados-mega': 10041, 'aerodactyl-mega': 10042, 'mewtwo-mega-x': 10043, 'mewtwo-mega-y': 10044,
  'ampharos-mega': 10045, 'scizor-mega': 10046, 'heracross-mega': 10047, 'houndoom-mega': 10048,
  'tyranitar-mega': 10049, 'blaziken-mega': 10050, 'gardevoir-mega': 10051, 'mawile-mega': 10052,
  'aggron-mega': 10053, 'medicham-mega': 10054, 'manectric-mega': 10055, 'banette-mega': 10056, 'absol-mega': 10057,
  'garchomp-mega': 10058, 'lucario-mega': 10059, 'abomasnow-mega': 10060, 'latias-mega': 10062,
  'latios-mega': 10063, 'swampert-mega': 10064, 'sceptile-mega': 10065, 'sableye-mega': 10066,
  'altaria-mega': 10067, 'gallade-mega': 10068, 'audino-mega': 10069, 'sharpedo-mega': 10070,
  'slowbro-mega': 10071, 'steelix-mega': 10072, 'pidgeot-mega': 10073, 'glalie-mega': 10074,
  'diancie-mega': 10075, 'metagross-mega': 10076, 'kyogre-primal': 10077, 'groudon-primal': 10078,
  'rayquaza-mega': 10079, 'hoopa-unbound': 10086, 'camerupt-mega': 10087, 'lopunny-mega': 10088,
  'salamence-mega': 10089, 'beedrill-mega': 10090,
};

/** `[from]` effects that are not abilities (Showdown writes some abilities without the `ability:` prefix). */
const NOT_ABILITIES = new Set(['psn', 'tox', 'brn', 'par', 'slp', 'frz', 'recoil', 'confusion', 'stealthrock', 'spikes',
  'sandstorm', 'hail', 'leechseed', 'drain', 'lockedmove', 'pursuit', 'curse', 'nightmare', 'perishsong', 'wish',
  'futuresight', 'doomdesire', 'struggle', 'mindblown', 'steelbeam', 'trapped', 'partiallytrapped', 'bind', 'wrap',
  'firespin', 'whirlpool', 'sandtomb', 'magmastorm', 'infestation', 'clamp', 'highjumpkick', 'jumpkick', 'healingwish',
  'lunardance', 'painsplit', 'bellydrum', 'substitute', 'magician', 'snow']);

const toId = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const caps = s => String(s ?? '').toUpperCase();

/**
 * Split a protocol line into its parts and `[key] value` tags.
 *
 * @param {string} line
 * @returns {{cmd: string, args: string[], tags: Record<string, string|true>}|null}
 */
export function parseLine(line) {
  if (!line.startsWith('|')) return null;
  const parts = line.slice(1).split('|');
  const cmd = parts.shift();
  const args = [];
  const tags = {};
  for (const p of parts) {
    const m = /^\[(\w+)\]\s?(.*)$/.exec(p);
    if (m) tags[m[1]] = m[2] === '' ? true : m[2];
    else args.push(p);
  }
  return { cmd, args, tags };
}

/** `p1a: Nick` → { side: 'p1', pos: 0, name: 'Nick' } (`pos` null for a benched `p1: Nick`). */
export function parseIdent(ident) {
  const m = /^(p[1-4])([a-c]?):\s*(.*)$/.exec(String(ident ?? '').trim());
  if (!m) return null;
  return { side: m[1], pos: m[2] ? m[2].charCodeAt(0) - 97 : null, name: m[3] };
}

/** `Kecleon, L50, F, shiny, tera:Water` → { species, level, gender, shiny, teraType (null, or `WATER`) }. */
export function parseDetails(details) {
  const [species, ...rest] = String(details ?? '').split(',').map(s => s.trim());
  const out = { species, level: 100, gender: 'GENDERLESS', shiny: false, teraType: null };
  for (const r of rest) {
    if (/^L\d+$/.test(r)) out.level = Number(r.slice(1));
    else if (r === 'M') out.gender = 'MALE';
    else if (r === 'F') out.gender = 'FEMALE';
    else if (r === 'shiny') out.shiny = true;
    else if (/^tera:/i.test(r)) out.teraType = caps(r.slice(5));
  }
  return out;
}

/** `213/292`, `64/100 par`, `0 fnt` → { hp, maxHp (null when not given), status }. */
export function parseHp(text) {
  const m = /^(\d+)(?:\/(\d+))?(?:\s+(\w+))?/.exec(String(text ?? '').trim());
  if (!m) return null;
  return { hp: Number(m[1]), maxHp: m[2] ? Number(m[2]) : null, status: m[3] ?? null };
}

/**
 * A Showdown species name → its sprite id and types, from data (forms such as `Alakazam-Mega` are only in the
 * Gen 6–8 dexes, so later generations look there too).
 *
 * @param {string} name
 * @param {number} generation
 * @returns {{sprite: number, types: string[], known: boolean}}
 */
export function speciesInfo(name, generation) {
  const key = String(name ?? '').toLowerCase().replace(/[’']/g, '').replace(/[ .:]+/g, '-').replace(/-+$/, '');
  let entry = null;
  for (const g of [...new Set([generation, 8, 7, 6])]) {
    entry = getBattleSpecies(name, { generation: g }) ?? getBattleSpecies(key.replace(/-/g, '_'), { generation: g });
    if (entry) break;
  }
  const sprite = FORM_SPRITES[key] ?? entry?.id;
  if (sprite == null && key.includes('-')) {
    // A forme newer than the sprites and data (Staraptor-Mega from Champions): its species' sprite and types.
    const base = speciesInfo(name.replace(/-[^-]*$/, ''), generation);
    if (base.known) return { ...base, known: false };
  }
  return { sprite: sprite ?? 0, types: entry?.types?.length ? [...entry.types] : ['NORMAL'], known: !!entry };
}

/** A move's data id and type (`moveType` is null for a move data doesn't have). */
function moveInfo(name, generation) {
  const id = normalizeMoveKey(name);
  let def = null;
  try {
    def = getMoveDef(id, Math.min(Math.max(generation, 1), 9));
  } catch {
    def = null;
  }
  return { id, type: def?.type ?? null, category: def?.category ?? null };
}

/** `[from] ability: Protean` / `[from] Protean` → 'PROTEAN'; null for items, moves and conditions. */
function abilityFrom(from) {
  if (typeof from !== 'string') return null;
  const m = /^ability:\s*(.+)$/i.exec(from);
  if (m) return m[1];
  if (/^(item|move):/i.test(from) || NOT_ABILITIES.has(toId(from))) return null;
  return from;
}

const itemFrom = from => (typeof from === 'string' ? /^item:\s*(.+)$/i.exec(from)?.[1] ?? null : null);
const abilityKey = name => caps(name).replace(/[^A-Z0-9]+/g, '_');

/**
 * The protocol lines in a pasted or saved log: a replay page saved from replay.pokemonshowdown.com holds them in its
 * `<script class="battle-log-data">`; anything else is taken as the log itself.
 *
 * @param {string} text
 * @returns {string}
 */
export function extractLog(text) {
  const s = String(text ?? '');
  const m = /<script[^>]*class="battle-log-data"[^>]*>([\s\S]*?)<\/script>/i.exec(s);
  return (m ? m[1] : s).replace(/\r\n?/g, '\n');
}

/**
 * Where a Showdown replay's raw log is: its replay page with `.log` on the end. Takes a replay URL (with or without
 * `.log`, `.json`, a query or a hash) or a bare replay id (`gen3ou-2729004018`, `smogtours-gen4ou-1001441`, a
 * private one's `…-<password>pw`), which is looked up on replay.pokemonshowdown.com. Showdown's short links
 * (`psim.us/r/<id>`) and old replay addresses (`pokemonshowdown.com/replay/<id>`) are read as that id: they only
 * redirect to the replay page.
 *
 * @param {string} input
 * @returns {string|null} null when it is not a replay address
 */
export function replayLogUrl(input) {
  let s = String(input ?? '').trim();
  if (!s) return null;
  if (/^(?:[a-z0-9]+-)?[a-z0-9]+-\d+(?:-[a-z0-9]+pw)?$/i.test(s)) s = `https://replay.pokemonshowdown.com/${s}`;
  else if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let url;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const path = url.pathname.replace(/\/+$/, '').replace(/\.(log|json|html?)$/i, '');
  if (!path) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const short = (host === 'psim.us' && /^\/r\/([^/]+)$/i.exec(path))
    || (host === 'pokemonshowdown.com' && /^\/replay\/([^/]+)$/i.exec(path));
  if (short) return `https://replay.pokemonshowdown.com/${short[1]}.log`;
  // Showdown serves https only, and an https page can't fetch http.
  if (host === 'pokemonshowdown.com' || host.endsWith('.pokemonshowdown.com')) return `https://${host}${path}.log`;
  return `${url.origin}${path}.log`;
}

/**
 * The side a replay link asks to be watched from: Showdown's `?p2` (`…/gen3ou-2729004018?p2`) is player 2's view.
 *
 * @param {string} input
 * @returns {'p1'|'p2'}
 */
export function replayPerspective(input) {
  return /\?(?:[^#]*&)?p2(?:[=&#]|$)/i.test(String(input ?? '').trim()) ? 'p2' : 'p1';
}

// ─── Replay ─────────────────────────────────────────────────────────────────

/**
 * Turn a Showdown battle log into a replay for BattleScene.
 *
 * @param {string} text the log, one protocol line per line
 * @param {{perspective?: 'p1'|'p2'}} [opts] whose side is the player's (shown from behind, bottom left)
 * @returns {{state: object, events: object[], result: object, unhandled: string[], formSprites: object[], meta: object}}
 * @throws {Error} when the text holds no battle (no players or no switch-ins)
 */
export function buildReplay(text, { perspective = 'p1' } = {}) {
  const lines = extractLog(text).split('\n').map(l => l.trim()).filter(l => l.startsWith('|'));
  const parsed = lines.map(l => [l, parseLine(l)]).filter(([, p]) => p);
  const sideOf = sd => (sd === perspective ? 0 : 1);
  const other = perspective === 'p1' ? 'p2' : 'p1';

  // ── Pre-pass: players, format, generation and each side's party (team preview, then every switch-in). ──
  const meta = { players: { p1: 'Player 1', p2: 'Player 2' }, generation: 9, gametype: 'singles', tier: null,
    rules: [], teamSize: { p1: 0, p2: 0 } };
  const parties = { p1: [], p2: [] };
  const memberFor = (sd, details, nick = null) => {
    const d = parseDetails(details);
    const party = parties[sd];
    if (!party) return null;
    let m = nick != null ? party.find(p => p.nick === nick) : null;
    // Team preview hides some formes (`Arceus-*`) and lists Megas by their base species.
    const base = s => toId(String(s).split('-')[0]);
    m ??= party.find(p => p.nick == null && toId(p.species) === toId(d.species))
      ?? party.find(p => p.nick == null && base(p.species) === base(d.species));
    if (!m) {
      m = { species: d.species, nick: null, level: d.level, gender: d.gender, shiny: d.shiny, maxHp: null };
      party.push(m);
    }
    // The first switch-in names the forme team preview hid; a later one may be its Mega, which the party keeps out of.
    if (!m.seen) m.species = d.species;
    m.seen = true;
    if (nick != null) m.nick = nick;
    m.level = d.level;
    if (d.gender !== 'GENDERLESS') m.gender = d.gender;
    m.shiny = m.shiny || d.shiny;
    return m;
  };
  for (const [, { cmd, args }] of parsed) {
    if (cmd === 'player' && args[1]) meta.players[args[0]] = args[1];
    else if (cmd === 'gen') meta.generation = Number(args[0]) || meta.generation;
    else if (cmd === 'gametype') meta.gametype = args[0];
    else if (cmd === 'tier') meta.tier = args[0];
    else if (cmd === 'rule') meta.rules.push(args[0]);
    else if (cmd === 'teamsize' && args[0] in meta.teamSize) meta.teamSize[args[0]] = Number(args[1]) || 0;
    else if (cmd === 'poke' && parties[args[0]]) {
      const d = parseDetails(args[1]);
      parties[args[0]].push({ species: d.species, nick: null, level: d.level, gender: d.gender, shiny: d.shiny,
        maxHp: null });
    }
  }
  const fmt = GAMETYPES[meta.gametype];
  if (!fmt) throw new Error(`Unsupported game type "${meta.gametype}" (singles, doubles or triples)`);
  const [battleFormat, perSide] = fmt;
  const gen = meta.generation;

  // Second look: the switch-ins name the nicknames and the max HP.
  for (const [, { cmd, args }] of parsed) {
    if (cmd !== 'switch' && cmd !== 'drag' && cmd !== 'replace') continue;
    const id = parseIdent(args[0]);
    if (!id) continue;
    const m = memberFor(id.side, args[1], id.name);
    const hp = parseHp(args[2]);
    if (m && hp?.maxHp && m.maxHp == null) m.maxHp = hp.maxHp;
  }
  if (!parties.p1.length && !parties.p2.length) throw new Error('No Pokémon in this log (no |poke| or |switch| lines)');
  for (const sd of ['p1', 'p2']) {
    for (const m of parties[sd]) {
      m.info = speciesInfo(m.species, gen);
      m.maxHp ??= 100;
      m.nick ??= m.species;
    }
  }

  // ── Main pass ──
  const log = new EventLog();
  const unhandled = [];
  const formSprites = new Map();
  const sideState = [0, 1].map(() => ({ conditions: {} }));
  /** battlerIndex → { member, partyIndex, side, slot, hp, maxHp, stages, types, status, sub } */
  const active = {};
  /** `${sd}|${nick}` → party member runtime { hp, maxHp, status, fainted } */
  const roster = new Map();
  for (const sd of ['p1', 'p2']) {
    parties[sd].forEach((m, i) => roster.set(`${sd}|${m.nick}`, { member: m, partyIndex: i, hp: m.maxHp,
      maxHp: m.maxHp, status: null, fainted: false }));
  }
  const trainerName = sd => meta.players[sd] ?? sd;

  let started = false;
  let ended = false;
  let weather = null;
  let move = null; // the move being used: { user, id, name, type, category, targets }
  let pending = {}; // battlerIndex → { crit, effectiveness } waiting for the hit's damage
  let result = null;

  const pos = (side, slot) => ({ battlerIndex: battlerIndexOf(side, slot), side, slot });
  const emit = (type, payload = {}) => log.emit(type, payload);
  const say = (text, key = 'showdown') => { if (text) emit('message', { key, text }); };
  const sub = (tpl, params) => tpl.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m));

  /** The battler an ident names now (by position, else by nickname). */
  const battlerOf = (ident) => {
    const id = parseIdent(ident);
    if (!id || !parties[id.side]) return null;
    const side = sideOf(id.side);
    if (id.pos != null) {
      const b = active[battlerIndexOf(side, id.pos)];
      if (b) return b;
    }
    return Object.values(active).find(b => b.side === side && b.member.nick === id.name) ?? null;
  };
  const rosterOf = (ident) => {
    const id = parseIdent(ident);
    return id ? roster.get(`${id.side}|${id.name}`) ?? null : null;
  };
  /** How a battler is named at the start of a sentence (engine battlerName: "Foe X" on the enemy side). */
  const nameOf = b => (b ? (b.side === 0 ? b.member.nick : `Foe ${b.member.nick}`) : 'It');
  const teamOf = side => (side === 0 ? 'your team\'s' : 'the foe\'s team\'s');
  const TeamOf = side => (side === 0 ? 'Your team\'s' : 'The foe\'s team\'s');

  const showAbility = (b, ability) => {
    if (b && ability) emit('ability:show', { ...pos(b.side, b.slot), ability: abilityKey(ability) });
  };

  /** Emit the hit (and its crit and effectiveness text) still waiting for a target's damage. */
  const flushHit = (b, { substitute = false, damageEvent = null } = {}) => {
    const p = pending[b.battlerIndex];
    if (!p && !damageEvent && !substitute) return;
    delete pending[b.battlerIndex];
    const flags = p ?? { crit: false, effectiveness: 1 };
    if (substitute) {
      emit('substitute:damage', { ...pos(b.side, b.slot), amount: 0, hp: 0 });
    } else if (move) {
      emit('move:hit', { ...pos(b.side, b.slot), target: b.battlerIndex, targetSide: b.side, targetSlot: b.slot,
        battlerIndex: move.user.battlerIndex, side: move.user.side, slot: move.user.slot, moveId: move.id,
        moveType: move.type, crit: flags.crit, effectiveness: flags.effectiveness });
    }
    if (damageEvent) emit('damage', damageEvent);
    if (flags.crit) say(MESSAGES.criticalHit, 'criticalHit');
    if (flags.effectiveness > 1) say(MESSAGES.superEffective, 'superEffective');
    else if (flags.effectiveness < 1) say(MESSAGES.notVeryEffective, 'notVeryEffective');
  };
  /** Text for hits that never got a damage line (a hit on a Substitute that broke, a spread move …). */
  const flushAll = () => {
    for (const bi of Object.keys(pending)) {
      const b = active[bi];
      const p = pending[bi];
      delete pending[bi];
      if (!b) continue;
      if (p.crit) say(MESSAGES.criticalHit, 'criticalHit');
      if (p.effectiveness > 1) say(MESSAGES.superEffective, 'superEffective');
      else if (p.effectiveness < 1) say(MESSAGES.notVeryEffective, 'notVeryEffective');
    }
  };
  const endMove = () => {
    flushAll();
    move = null;
  };

  const startBattle = () => {
    if (started) return;
    started = true;
    emit('battle:start', {
      generation: gen, format: battleFormat, battleType: 'trainer', layout: { player: perSide, enemy: perSide },
      sides: [perspective, other].map((sd, index) => ({ index, name: trainerName(sd), wild: false,
        partySize: parties[sd].length })),
    });
    say(format('trainerWantsToBattle', { trainer: trainerName(other) }), 'trainerWantsToBattle');
  };

  const setHp = (b, hpText, { cause = 'move', source = null, heal = false } = {}) => {
    const hp = parseHp(hpText);
    if (!b || !hp) return null;
    if (hp.maxHp && hp.maxHp !== b.maxHp && hp.status !== 'fnt') b.maxHp = hp.maxHp;
    const before = b.hp;
    b.hp = Math.min(hp.hp, b.maxHp);
    b.rost.hp = b.hp;
    const amount = heal ? Math.max(0, b.hp - before) : Math.max(0, before - b.hp);
    return { ...pos(b.side, b.slot), amount, hp: b.hp, maxHp: b.maxHp, cause,
      source: source ? source.battlerIndex : null, ...(source ? { sourceSide: source.side, sourceSlot: source.slot } : {}) };
  };

  const switchIn = (cmd, args) => {
    startBattle();
    endMove();
    const id = parseIdent(args[0]);
    if (!id || id.pos == null) return false;
    const side = sideOf(id.side);
    const slot = id.pos;
    const bi = battlerIndexOf(side, slot);
    const d = parseDetails(args[1]);
    const rost = roster.get(`${id.side}|${id.name}`);
    if (!rost) return false;
    const out = active[bi];
    if (out && !out.fainted && cmd !== 'replace') {
      // A Pokémon dragged out by Roar or Whirlwind is not called back (BattleContext.forceSwitch): no recall line.
      if (cmd === 'drag') ;
      else if (side === 0) say(format('playerWithdrew', { pokemon: out.member.nick }), 'playerWithdrew');
      else say(format('trainerWithdrew', { trainer: trainerName(other), pokemon: out.member.nick }), 'trainerWithdrew');
      emit('switch:out', { ...pos(side, slot), partyIndex: out.partyIndex, ...(cmd === 'drag' ? { forced: true } : {}) });
    }
    const info = speciesInfo(d.species, gen);
    if (info.sprite !== rost.member.info.sprite) formSprites.set(`${side}|${info.sprite}|${d.shiny}`, { side, species: info.sprite, shiny: d.shiny });
    const hp = parseHp(args[2]) ?? { hp: rost.hp, maxHp: rost.maxHp };
    const maxHp = hp.maxHp ?? rost.maxHp;
    const teraType = rost.member.teraType ?? d.teraType;
    if (teraType) rost.member.teraType = teraType;
    const b = { member: rost.member, rost, partyIndex: rost.partyIndex, side, slot, battlerIndex: bi, hp: hp.hp, maxHp,
      stages: {}, types: teraType && teraType !== 'STELLAR' ? [teraType] : [...info.types], status: rost.status, fainted: false };
    rost.hp = b.hp;
    active[bi] = b;
    if (cmd !== 'drag') {
      if (side === 0) say(format('playerSentOut', { pokemon: rost.member.nick }), 'playerSentOut');
      else say(format('trainerSentOut', { trainer: trainerName(other), pokemon: rost.member.nick }), 'trainerSentOut');
    }
    emit('switch:in', {
      ...pos(side, slot), partyIndex: rost.partyIndex, name: rost.member.nick, species: info.sprite,
      speciesName: caps(d.species), level: d.level, gender: d.gender, shiny: d.shiny, exp: 0, expLevel: 0,
      expNext: 0, hp: b.hp, maxHp, status: b.status, types: b.types, stages: {}, tags: [], moves: [],
      ...(teraType ? { teraType } : {}),
    });
    if (cmd === 'drag') say(format('draggedOut', { pokemon: nameOf(b) }), 'draggedOut');
    return true;
  };

  /** A forme change (Mega Evolution, Aegislash …): the sprite and types follow. */
  const changeForme = (b, species) => {
    const info = speciesInfo(species, gen);
    formSprites.set(`${b.side}|${info.sprite}|${b.member.shiny}`, { side: b.side, species: info.sprite, shiny: b.member.shiny });
    const tera = b.member.teraType;
    b.types = tera && tera !== 'STELLAR' ? [tera] : [...info.types];
    emit('transform', { ...pos(b.side, b.slot), target: b.battlerIndex, targetSide: b.side, targetSlot: b.slot,
      species: info.sprite, types: b.types, stages: { ...b.stages }, moves: [] });
  };

  const handlers = {
    start: () => startBattle(),
    switch: (args) => switchIn('switch', args),
    drag: (args) => switchIn('drag', args),
    replace: (args) => switchIn('replace', args),
    turn: (args) => {
      startBattle();
      endMove();
      const n = Number(args[0]) || log.turn + 1;
      if (log.turn > 0) emit('turn:end');
      log.turn = n;
      emit('turn:start');
    },
    move: (args, tags) => {
      endMove();
      const user = battlerOf(args[0]);
      if (!user) return false;
      const name = args[1];
      const info = moveInfo(name, gen);
      const targetIdents = typeof tags.spread === 'string'
        ? tags.spread.split(',').map(s => `${s.trim()}: x`) : [args[2]];
      const targets = targetIdents.map(t => battlerOf(t)).filter(Boolean);
      move = { user, id: info.id, name: caps(name), type: info.type, category: info.category, targets };
      delete user.restHadStatus;
      delete user.restSaid;
      say(format('usedMove', { user: nameOf(user), move: move.name }), 'usedMove');
      emit('move:use', { ...pos(user.side, user.slot), moveId: info.id, moveName: move.name, moveType: info.type,
        targets: targets.map(t => t.battlerIndex), targetPositions: targets.map(t => ({ side: t.side, slot: t.slot })) });
      return true;
    },
    '-crit': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      pending[b.battlerIndex] = { ...(pending[b.battlerIndex] ?? { effectiveness: 1 }), crit: true };
      return true;
    },
    '-supereffective': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      pending[b.battlerIndex] = { crit: false, ...pending[b.battlerIndex], effectiveness: 2 };
      return true;
    },
    '-resisted': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      pending[b.battlerIndex] = { crit: false, ...pending[b.battlerIndex], effectiveness: 0.5 };
      return true;
    },
    '-damage': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const from = tags.from;
      const source = tags.of ? battlerOf(tags.of) : null;
      if (!from && move && move.category !== 'STATUS' && move.user !== b) {
        flushHit(b, { damageEvent: setHp(b, args[1], { cause: 'move', source: move.user }) });
        return true;
      }
      const ability = abilityFrom(from);
      const item = itemFrom(from);
      const fromId = toId(from);
      let cause = 'other';
      let text = null;
      if (item) {
        cause = 'item';
        text = toId(item) === 'lifeorb' ? '{pokemon} lost some of its HP!'
          : toId(item) === 'rockyhelmet' ? `{pokemon} was hurt by {source}'s ${caps(item)}!`
            : `{pokemon} was hurt by its ${caps(item)}!`;
      } else if (ability) {
        cause = 'ability';
        showAbility(source ?? b, ability);
        text = source ? `{pokemon} was hurt by {source}'s ${caps(ability)}!` : `{pokemon} was hurt by its ${caps(ability)}!`;
      } else if (fromId === 'psn' || fromId === 'tox') { cause = 'poison'; text = '{pokemon} is hurt by poison!'; }
      else if (fromId === 'brn') { cause = 'burn'; text = '{pokemon} is hurt by its burn!'; }
      else if (fromId === 'recoil') { cause = 'recoil'; text = '{pokemon} is damaged by recoil!'; }
      else if (fromId === 'stealthrock') { cause = 'spikes'; text = 'Pointed stones dug into {pokemon}!'; }
      else if (fromId === 'spikes') { cause = 'spikes'; text = '{pokemon} is hurt by spikes!'; }
      else if (fromId === 'sandstorm') { cause = 'weather'; text = '{pokemon} is buffeted by the sandstorm!'; }
      else if (fromId === 'hail') { cause = 'weather'; text = '{pokemon} is pelted by HAIL!'; }
      else if (fromId === 'leechseed' || fromId === 'moveleechseed') { cause = 'leechSeed'; text = "{pokemon}'s health is sapped by LEECH SEED!"; }
      else if (fromId === 'confusion') { cause = 'confusion'; text = 'It hurt itself in its confusion!'; }
      else if (fromId === 'curse') { cause = 'curse'; text = '{pokemon} is afflicted by the CURSE!'; }
      else if (fromId === 'nightmare') { cause = 'nightmare'; text = '{pokemon} is locked in a NIGHTMARE!'; }
      else if (fromId.endsWith('partiallytrapped') || ['bind', 'wrap', 'firespin', 'whirlpool', 'sandtomb', 'clamp',
        'magmastorm', 'infestation'].includes(fromId)) { cause = 'bind'; text = '{pokemon} is hurt by the trap!'; }
      else if (move?.id === 'substitute') cause = 'substitute';
      const event = setHp(b, args[1], { cause, source });
      if (event) emit('damage', event);
      say(text && sub(text, { pokemon: nameOf(b), source: nameOf(source) }));
      return true;
    },
    '-heal': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const from = tags.from;
      const source = tags.of ? battlerOf(tags.of) : null;
      const item = itemFrom(from);
      const ability = abilityFrom(from);
      let cause = 'move';
      let text = '{pokemon} regained health!';
      if (toId(from) === 'grassyterrain') {
        cause = 'terrain';
        text = '{pokemon}\'s HP was restored.';
      } else if (item) {
        cause = 'item';
        text = `{pokemon}'s ${caps(item)} restored its HP a little!`;
      } else if (ability) {
        cause = 'ability';
        showAbility(b, ability);
        text = `{pokemon} restored HP using its ${caps(ability)}!`;
      } else if (toId(from) === 'drain') { cause = 'drain'; text = '{source} had its energy drained!'; }
      else if (toId(from) === 'moveleechseed' || toId(from) === 'leechseed') { cause = 'leechSeed'; text = null; }
      else if (toId(from) === 'movewish' || toId(from) === 'wish') {
        // The engine names the Pokémon that made the wish (Showdown's `[wisher]`), on the side it heals.
        cause = 'wish';
        text = format('wishCameTrue', { pokemon: tags.wisher ? (b.side === 0 ? tags.wisher : `Foe ${tags.wisher}`) : '{pokemon}' });
      }
      const event = setHp(b, args[1], { cause, source, heal: true });
      if (event) emit('heal', event);
      if (!tags.silent) say(text && sub(text, { pokemon: nameOf(b), source: nameOf(source) }));
      return true;
    },
    '-sethp': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const before = b.hp;
      const hp = parseHp(args[1]);
      if (!hp) return false;
      const event = setHp(b, args[1], { cause: 'painSplit', heal: hp.hp > before });
      if (event) emit(hp.hp >= before ? 'heal' : 'damage', event);
      return true;
    },
    faint: (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      flushHit(b);
      b.fainted = true;
      b.rost.fainted = true;
      b.rost.hp = 0;
      say(format('fainted', { pokemon: nameOf(b) }), 'fainted');
      emit('faint', { ...pos(b.side, b.slot), partyIndex: b.partyIndex });
      return true;
    },
    '-miss': (args) => {
      const user = battlerOf(args[0]);
      const target = battlerOf(args[1]);
      if (!user) return false;
      say(format('attackMissed', { user: nameOf(user) }), 'attackMissed');
      emit('move:miss', { ...pos(user.side, user.slot), target: target?.battlerIndex ?? null, moveId: move?.id ?? null });
      return true;
    },
    '-immune': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const ability = abilityFrom(tags.from);
      if (ability) showAbility(b, ability);
      say(format('doesntAffect', { target: nameOf(b) }), 'doesntAffect');
      if (move) {
        emit('move:no-effect', { ...pos(move.user.side, move.user.slot), target: b.battlerIndex, moveId: move.id,
          reason: ability ? abilityKey(ability) : 'TYPE' });
      }
      return true;
    },
    '-fail': (args) => {
      const b = battlerOf(args[0]);
      say(MESSAGES.butItFailed, 'butItFailed');
      const user = move?.user ?? b;
      if (user) emit('move:fail', { ...pos(user.side, user.slot), moveId: move?.id ?? null, reason: 'noEffect' });
      return true;
    },
    '-notarget': () => { say(MESSAGES.noTarget, 'noTarget'); return true; },
    '-nothing': () => { say(MESSAGES.splash, 'splash'); return true; },
    '-hitcount': (args) => { say(format('hitCount', { count: args[1] }), 'hitCount'); return true; },
    '-ohko': () => { say(MESSAGES.ohko, 'ohko'); return true; },
    cant: (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const reason = toId(String(args[1] ?? '').replace(/^move:\s*/i, ''));
      const texts = { flinch: MESSAGES.flinched, slp: '{pokemon} is fast asleep.', frz: '{pokemon} is frozen solid!',
        par: "{pokemon} is paralyzed! It can't move!", recharge: MESSAGES.mustRecharge, attract: '{pokemon} is in love!',
        truant: '{pokemon} is loafing around!', taunt: format('cantUseAfterTaunt', { pokemon: '{pokemon}', move: caps(args[2] ?? 'that move') }),
        disable: `{pokemon}'s ${caps(args[2] ?? 'move')} is disabled!`, nopp: MESSAGES.noPpLeft };
      say(sub(texts[reason] ?? "{pokemon} can't move!", { pokemon: nameOf(b), user: nameOf(b) }));
      return true;
    },
    '-status': (args, tags) => {
      const b = battlerOf(args[0]);
      const status = STATUS_KEYS[args[1]];
      if (!b || !status) return false;
      // Rest comes as `-status slp`, a silent heal, then `-status slp [from] move: Rest`. The engine (data's
      // RestAttr) puts the user to sleep without a word, says one line ("went to sleep!", or "slept and became
      // healthy!" when Rest cured a status) and then heals: the line goes with the first `-status`.
      const resting = move && move.user === b && toId(move.name) === 'rest';
      const fromRest = /^move:\s*rest$/i.test(String(tags.from ?? ''));
      const restLine = () => {
        const key = b.restHadStatus ? 'restHealthy' : 'restSlept';
        say(format(key, { pokemon: nameOf(b) }), key);
        b.restSaid = true;
      };
      if (resting && !('restHadStatus' in b)) b.restHadStatus = !!b.status;
      if (!(fromRest && b.status === status)) {
        const ability = abilityFrom(tags.from);
        if (ability) showAbility(tags.of ? battlerOf(tags.of) : b, ability);
        b.status = status;
        b.rost.status = status;
        emit('status:set', { ...pos(b.side, b.slot), status, source: null });
      }
      if (resting || fromRest) {
        if (!b.restSaid) restLine();
      } else {
        say(sub(STATUS_SET_TEXT[status], { pokemon: nameOf(b) }));
      }
      return true;
    },
    '-curestatus': (args, tags) => {
      const rost = rosterOf(args[0]);
      const status = STATUS_KEYS[args[1]];
      if (!rost || !status) return false;
      const b = battlerOf(args[0]);
      if (b && move && move.user === b && toId(move.name) === 'rest') b.restHadStatus = true;
      rost.status = null;
      const id = parseIdent(args[0]);
      if (b && id.pos != null) {
        b.status = null;
        emit('status:cure', { ...pos(b.side, b.slot), status });
        if (!tags.silent) say(sub(STATUS_CURE_TEXT[status], { pokemon: nameOf(b) }));
      } else {
        emit('status:cure', { battlerIndex: -1, side: sideOf(id.side), partyIndex: rost.partyIndex, status });
      }
      return true;
    },
    '-cureteam': (args, tags) => {
      const id = parseIdent(args[0]);
      if (!id) return false;
      for (const [key, rost] of roster) {
        if (!key.startsWith(`${id.side}|`) || !rost.status) continue;
        const status = rost.status;
        rost.status = null;
        const b = Object.values(active).find(x => x.rost === rost);
        if (b) b.status = null;
        emit('status:cure', b ? { ...pos(b.side, b.slot), status }
          : { battlerIndex: -1, side: sideOf(id.side), partyIndex: rost.partyIndex, status });
      }
      const aroma = /aromatherapy/i.test(String(tags.from ?? '')) || toId(move?.name ?? '') === 'aromatherapy';
      say(aroma ? MESSAGES.aromatherapy : MESSAGES.healBell, aroma ? 'aromatherapy' : 'healBell');
      return true;
    },
    '-boost': (args, tags) => boost(args, tags, 1),
    '-unboost': (args, tags) => boost(args, tags, -1),
    '-setboost': (args) => {
      const b = battlerOf(args[0]);
      const stat = STATS[args[1]];
      if (!b || !stat) return false;
      const stage = Number(args[2]) || 0;
      const delta = stage - (b.stages[stat] ?? 0);
      b.stages[stat] = stage;
      emit('stat:change', { ...pos(b.side, b.slot), stat, delta, stage });
      if (stat === 'attack' && stage === 6) say(`${nameOf(b)} cut its own HP and maximized its ATTACK!`);
      return true;
    },
    '-clearboost': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      b.stages = {};
      emit('stat:reset', pos(b.side, b.slot));
      say(`${nameOf(b)}'s stat changes were removed!`);
      return true;
    },
    '-clearallboost': () => {
      for (const b of Object.values(active)) {
        b.stages = {};
        emit('stat:reset', pos(b.side, b.slot));
      }
      say(MESSAGES.haze, 'haze');
      return true;
    },
    '-clearnegativeboost': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      for (const [stat, stage] of Object.entries(b.stages)) {
        if (stage < 0) {
          b.stages[stat] = 0;
          emit('stat:change', { ...pos(b.side, b.slot), stat, delta: -stage, stage: 0 });
        }
      }
      return true;
    },
    '-weather': (args, tags) => {
      const key = WEATHERS[toId(args[0])] ?? null;
      if (tags.upkeep) {
        if (key) {
          emit('weather:tick', { weather: key, turns: null });
          say(MESSAGES[WEATHER_TEXT[key]?.[1]]);
        }
        return true;
      }
      if (!key) {
        if (weather) {
          emit('weather:end', { weather });
          say(MESSAGES[WEATHER_TEXT[weather]?.[2]]);
        }
        weather = null;
        return true;
      }
      const ability = abilityFrom(tags.from);
      if (ability) showAbility(tags.of ? battlerOf(tags.of) : null, ability);
      weather = key;
      emit('weather:set', { weather: key, turns: null, source: null });
      say(MESSAGES[WEATHER_TEXT[key]?.[0]]);
      return true;
    },
    '-sidestart': (args) => sideCondition(args, true),
    '-sideend': (args) => sideCondition(args, false),
    '-start': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const effect = String(args[1] ?? '').replace(/^(move|ability|item):\s*/i, '');
      const eid = toId(effect);
      const ability = abilityFrom(tags.from);
      if (eid === 'typechange') {
        if (ability) showAbility(b, ability);
        b.types = String(args[2] ?? '').split('/').map(t => caps(t.trim())).filter(Boolean);
        emit('types:change', { ...pos(b.side, b.slot), types: b.types });
        say(`${nameOf(b)} transformed into the ${b.types.join('/')} type!`);
        return true;
      }
      const vol = VOLATILES[eid];
      if (!vol) return false;
      if (ability) showAbility(b, ability);
      if (eid === 'substitute') b.sub = true;
      if (vol[0]) emit('volatile:add', { ...pos(b.side, b.slot), tag: vol[0], source: null });
      if (eid === 'dynamax' && toId(args[2]) === 'gmax') say(`${nameOf(b)} Gigantamaxed!`);
      else if (eid.startsWith('perish')) say(`${nameOf(b)}'s perish count fell to ${eid.slice(-1)}.`);
      else if (vol[1] && !tags.silent) say(sub(vol[1], { pokemon: nameOf(b), move: caps(args[2] ?? ''), source: nameOf(tags.of ? battlerOf(tags.of) : null) }));
      return true;
    },
    '-end': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const eid = toId(String(args[1] ?? '').replace(/^(move|ability|item):\s*/i, ''));
      const vol = VOLATILES[eid];
      if (!vol) return false;
      if (eid === 'substitute') {
        // The hit that broke it: the doll takes it, then fades.
        if (pending[b.battlerIndex] || (move && move.user !== b)) flushHit(b, { substitute: true });
        b.sub = false;
      }
      if (vol[0]) emit('volatile:remove', { ...pos(b.side, b.slot), tag: vol[0] });
      if (!tags.silent && vol[2]) say(sub(vol[2], { pokemon: nameOf(b) }));
      return true;
    },
    '-activate': (args, tags) => {
      const b = battlerOf(args[0]);
      const eid = toId(String(args[1] ?? '').replace(/^(move|ability|item):\s*/i, ''));
      if (eid === 'substitute' && b) {
        flushHit(b, { substitute: true });
        say(format('substituteDamaged', { pokemon: nameOf(b) }), 'substituteDamaged');
        return true;
      }
      if (['protect', 'detect', 'kingsshield', 'spikyshield', 'banefulbunker', 'maxguard', 'obstruct'].includes(eid) && b) {
        say(format('protectedItself', { pokemon: nameOf(b) }), 'protectedItself');
        if (move) emit('move:protected', { ...pos(move.user.side, move.user.slot), target: b.battlerIndex, moveId: move.id });
        return true;
      }
      if (eid === 'confusion' && b) { say(format('isConfused', { pokemon: nameOf(b) }), 'isConfused'); return true; }
      if (eid === 'endure' && b) { say(format('endured', { pokemon: nameOf(b) }), 'endured'); return true; }
      if (eid === 'focussash' && b) { say(`${nameOf(b)} hung on using its FOCUS SASH!`); return true; }
      if (eid === 'sturdy' && b) { showAbility(b, 'Sturdy'); say(`${nameOf(b)} endured the hit!`); return true; }
      if (tags.of && b && abilityFrom(args[1])) { showAbility(b, abilityFrom(args[1])); return true; }
      return false;
    },
    '-singleturn': (args) => {
      const b = battlerOf(args[0]);
      const eid = toId(String(args[1] ?? '').replace(/^move:\s*/i, ''));
      if (!b) return false;
      const texts = { protect: MESSAGES.protectedItself, detect: MESSAGES.protectedItself, endure: MESSAGES.braced,
        kingsshield: MESSAGES.protectedItself, spikyshield: MESSAGES.protectedItself, maxguard: MESSAGES.protectedItself,
        banefulbunker: MESSAGES.protectedItself, obstruct: MESSAGES.protectedItself, roost: '', followme: MESSAGES.centerOfAttention,
        ragepowder: MESSAGES.centerOfAttention, focuspunch: '{pokemon} is tightening its focus!', snatch: MESSAGES.waitsForTarget,
        magiccoat: '{pokemon} shrouded itself with MAGIC COAT!', helpinghand: '{source} is ready to help {pokemon}!' };
      if (texts[eid] == null) return false;
      say(sub(texts[eid], { pokemon: nameOf(b) }));
      return true;
    },
    '-mustrecharge': () => true, // the next turn's `cant|recharge` says it
    '-prepare': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      say(`${nameOf(b)} is getting ready to use ${caps(args[1])}!`);
      return true;
    },
    '-ability': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const ability = args[1];
      const via = abilityFrom(tags.from);
      showAbility(b, via ?? ability);
      if (toId(via) === 'trace' && tags.of) say(`${nameOf(b)} traced ${nameOf(battlerOf(tags.of))}'s ${caps(ability)}!`);
      else if (toId(ability) === 'pressure') say(`${nameOf(b)} is exerting its PRESSURE!`);
      else if (toId(ability) === 'moldbreaker') say(`${nameOf(b)} breaks the mold!`);
      else if (toId(ability) === 'unnerve') say(`${TeamOf(1 - b.side)} too nervous to eat BERRIES!`);
      if (via) emit('ability:change', { ...pos(b.side, b.slot), ability: abilityKey(ability) });
      return true;
    },
    '-item': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const item = caps(args[1]);
      const via = abilityFrom(tags.from);
      if (via) showAbility(tags.of ? battlerOf(tags.of) : b, via);
      if (toId(via) === 'frisk') say(`${nameOf(tags.of ? battlerOf(tags.of) : b)} frisked ${nameOf(b)} and found its ${item}!`);
      else if (/^move:/i.test(String(tags.from))) say(`${nameOf(b)} obtained ${item}.`);
      else if (toId(args[1]) === 'airballoon') say(`${nameOf(b)} floats in the air with its AIR BALLOON!`);
      else say(`${nameOf(b)} has ${item}!`);
      emit('item:change', { ...pos(b.side, b.slot), item: toId(args[1]), reason: 'move', permanent: false });
      return true;
    },
    '-enditem': (args, tags) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const item = caps(args[1]);
      const from = String(tags.from ?? '');
      if (tags.eat) say(`${nameOf(b)} ate its ${item}!`);
      else if (/knock\s*off/i.test(from)) say(`${nameOf(tags.of ? battlerOf(tags.of) : null)} knocked off ${nameOf(b)}'s ${item}!`);
      else if (toId(args[1]) === 'airballoon') say(`${nameOf(b)}'s AIR BALLOON popped!`);
      else if (!/^move:/i.test(from) && !tags.silent) say(`${nameOf(b)}'s ${item} was used up.`);
      emit('item:consume', { ...pos(b.side, b.slot), item: toId(args[1]) });
      return true;
    },
    '-transform': (args) => {
      const b = battlerOf(args[0]);
      const target = battlerOf(args[1]);
      if (!b || !target) return false;
      b.types = [...target.types];
      b.stages = { ...target.stages };
      formSprites.set(`${b.side}|${target.member.info.sprite}|${b.member.shiny}`, { side: b.side,
        species: speciesInfo(target.member.species, gen).sprite, shiny: b.member.shiny });
      emit('transform', { ...pos(b.side, b.slot), target: target.battlerIndex, targetSide: target.side,
        targetSlot: target.slot, species: speciesInfo(target.member.species, gen).sprite, types: b.types,
        stages: { ...b.stages }, moves: [] });
      say(format('transformedInto', { pokemon: nameOf(b), species: caps(target.member.species) }), 'transformedInto');
      return true;
    },
    '-formechange': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      changeForme(b, parseDetails(args[1]).species);
      return true;
    },
    detailschange: (args) => {
      const id = parseIdent(args[0]);
      const b = id?.pos != null ? battlerOf(args[0]) : null;
      if (!b || b.fainted) return !!rosterOf(args[0]);
      changeForme(b, parseDetails(args[1]).species);
      return true;
    },
    '-mega': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      if (args[2]) say(`${nameOf(b)}'s ${caps(args[2])} is reacting to the Key Stone!`);
      say(`${nameOf(b)} has Mega Evolved into Mega ${caps(args[1])}!`);
      return true;
    },
    // `|-terastallize|POKEMON|TYPE`: the type stays for the battle, so later switch-ins carry it too.
    '-terastallize': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      const teraType = caps(args[1]);
      b.member.teraType = teraType;
      if (teraType !== 'STELLAR') b.types = [teraType];
      emit('tera:activate', { battlerIndex: b.battlerIndex, teraType, types: [...b.types] });
      say(format('terastallized', { pokemon: nameOf(b), type: teraType }), 'terastallized');
      return true;
    },
    '-zpower': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      say(`${nameOf(b)} surrounded itself with its Z-Power!`);
      return true;
    },
    '-zbroken': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      say(`${nameOf(b)} couldn't fully protect itself and got hurt!`);
      return true;
    },
    '-primal': (args) => {
      const b = battlerOf(args[0]);
      if (!b) return false;
      say(`${nameOf(b)}'s Primal Reversion! It reverted to its primal form!`);
      return true;
    },
    '-fieldstart': (args, tags) => {
      const eid = toId(String(args[0] ?? '').replace(/^move:\s*/i, ''));
      const texts = { trickroom: 'The dimensions were twisted!', gravity: 'Gravity intensified!',
        electricterrain: 'An electric current runs across the battlefield!', grassyterrain: 'Grass grew to cover the battlefield!',
        mistyterrain: 'Mist swirled about the battlefield!', psychicterrain: 'The battlefield got weird!',
        magicroom: 'It created a bizarre area in which POKéMON\'s held items lose their effects!',
        wonderroom: 'It created a bizarre area in which the DEFENSE and SP. DEF stats are swapped!' };
      if (!texts[eid]) return false;
      // Grassy Surge and the other terrain setters show their ability, as Sand Stream does for the weather.
      const ability = abilityFrom(tags.from);
      if (ability && tags.of) showAbility(battlerOf(tags.of), ability);
      say(texts[eid]);
      return true;
    },
    '-fieldend': (args) => {
      const eid = toId(String(args[0] ?? '').replace(/^move:\s*/i, ''));
      const texts = { trickroom: 'The twisted dimensions returned to normal!', gravity: 'Gravity returned to normal!',
        electricterrain: 'The electricity disappeared from the battlefield.', grassyterrain: 'The grass disappeared from the battlefield.',
        mistyterrain: 'The mist disappeared from the battlefield.', psychicterrain: 'The weirdness disappeared from the battlefield!' };
      if (!texts[eid]) return false;
      say(texts[eid]);
      return true;
    },
    message: (args) => { say(args.join('|')); return true; },
    '-message': (args) => { say(args.join('|')); return true; },
    win: (args) => {
      endMove();
      const winner = args[0];
      const outcome = winner === meta.players[perspective] ? 'win' : winner === meta.players[other] ? 'lose' : 'win';
      say(`${winner} won the battle!`);
      finish(outcome, winner);
      return true;
    },
    tie: () => {
      endMove();
      say('The battle ended in a tie!');
      finish('draw', null);
      return true;
    },
  };

  function boost(args, tags, sign) {
    const b = battlerOf(args[0]);
    const stat = STATS[args[1]];
    if (!b || !stat) return false;
    const amount = Number(args[2]) || 0;
    const before = b.stages[stat] ?? 0;
    const stage = Math.max(-6, Math.min(6, before + sign * amount));
    b.stages[stat] = stage;
    const ability = abilityFrom(tags.from);
    if (ability) showAbility(tags.of ? battlerOf(tags.of) : b, ability);
    const delta = stage - before;
    emit('stat:change', { ...pos(b.side, b.slot), stat, delta, stage });
    const params = { pokemon: nameOf(b), stat: statName(stat, gen) };
    let text;
    if (amount === 0) text = sign > 0 ? "{pokemon}'s {stat} won't go any higher!" : "{pokemon}'s {stat} won't go any lower!";
    else if (sign > 0) text = amount >= 3 ? "{pokemon}'s {stat} rose drastically!" : amount === 2 ? MESSAGES.statSharplyRose : MESSAGES.statRose;
    else text = amount >= 3 ? "{pokemon}'s {stat} severely fell!" : amount === 2 ? "{pokemon}'s {stat} harshly fell!" : MESSAGES.statFell;
    if (!tags.silent) say(sub(text, params));
    return true;
  }

  function sideCondition(args, start) {
    const sd = /^(p[1-4])/.exec(String(args[0] ?? ''))?.[1];
    if (!sd || !parties[sd]) return false;
    const side = sideOf(sd);
    const eid = toId(String(args[1] ?? '').replace(/^move:\s*/i, ''));
    const condition = SIDE_CONDITIONS[eid];
    const params = { team: teamOf(side), Team: TeamOf(side) };
    if (start) {
      if (condition) {
        const layers = eid === 'spikes' ? (sideState[side].conditions.SPIKES ?? 0) + 1 : null;
        if (layers != null) sideState[side].conditions.SPIKES = layers;
        emit('side:add', { side, condition, turns: null, layers, source: null });
      }
      const tpl = SIDE_START_TEXT[eid];
      if (!tpl && !condition) return false;
      say(tpl && sub(tpl, params));
    } else {
      if (condition) {
        delete sideState[side].conditions[condition];
        emit('side:end', { side, condition });
      }
      const tpl = SIDE_END_TEXT[eid];
      if (!tpl && !condition) return false;
      say(tpl && sub(tpl, params));
    }
    return true;
  }

  function finish(outcome, winner) {
    if (ended) return;
    ended = true;
    emit('battle:end', { outcome, turns: log.turn });
    result = { outcome, turns: log.turn, winner, showdown: true };
  }

  // Protocol lines with nothing to show.
  const SKIP = new Set(['', 'j', 'J', 'join', 'l', 'L', 'leave', 'n', 'N', 'name', 'c', 'c:', 'chat', 'raw', 'html',
    'uhtml', 'uhtmlchange', 't:', 'timestamp', 'player', 'teamsize', 'gametype', 'gen', 'tier', 'rule', 'rated',
    'clearpoke', 'poke', 'teampreview', 'upkeep', 'inactive', 'inactiveoff', 'title', 'seed', '-hint', 'debug',
    'variation', 'badge', 'done', 'request', 'split', 'error', 'bigerror', 'gamestart', '-center', '-anim', 'unlink',
    'sentchoice', 'choice', 'notice', 'deinit', 'init']);

  for (const [line, { cmd, args, tags }] of parsed) {
    if (ended) break;
    if (SKIP.has(cmd)) continue;
    const handler = handlers[cmd];
    let ok = false;
    try {
      ok = handler ? handler(args, tags) !== false : false;
    } catch (err) {
      unhandled.push(`${line}  (${err.message})`);
      continue;
    }
    if (!ok) unhandled.push(line);
  }
  if (!started) throw new Error('No battle in this log (no switch-ins)');
  endMove();
  if (!ended) {
    // A log cut off before the end (or a forfeit without `|win|`): stop where it stops.
    say('The replay ends here.');
    finish('draw', null);
  }

  const state = {
    generation: gen,
    type: 'trainer',
    format: battleFormat,
    sides: [perspective, other].map((sd, index) => ({
      index,
      name: trainerName(sd),
      // Without team preview (random battles, older formats) only the Pokémon that came out are known: the tray
      // still shows the whole team (`|teamsize|`), the rest as unrevealed balls.
      teamSize: Math.max(meta.teamSize[sd], parties[sd].length),
      party: parties[sd].map((m, i) => ({ partyIndex: i, name: m.nick, species: m.info.sprite, level: m.level,
        hp: m.maxHp, maxHp: m.maxHp, status: null, shiny: m.shiny, gender: m.gender })),
    })),
    field: { weather: null, conditions: [{}, {}] },
  };
  return { state, events: log.all, result, unhandled, formSprites: [...formSprites.values()], meta };
}

// ─── Driver ─────────────────────────────────────────────────────────────────

/**
 * A BattleScene driver (`{getState, start, submit}`, docs/Scene.md) that plays a built replay: `start()` hands over
 * the whole battle and its end, so the scene never asks for a command.
 *
 * @param {ReturnType<typeof buildReplay>} replay
 * @returns {{replay: object, enemy: object, getState: () => object, start: () => object, submit: () => never}}
 */
export function createReplayDriver(replay) {
  return {
    replay,
    enemy: { sprite: null, trainerClass: null },
    getState: () => structuredClone(replay.state),
    start: () => ({ events: structuredClone(replay.events), request: { kind: 'end', result: { ...replay.result } } }),
    submit: () => {
      throw new Error('A Showdown replay takes no commands');
    },
  };
}
