import { itemIdFromName, getBattleSpecies, getMoveDef, pokerusState, Mechanics } from '@spriteworld/data';

// ─── Showdown team text ─────────────────────────────────────────────────────
// Pokémon Showdown's import/export format, one block per Pokémon, blocks separated by a
// blank line:
//
//   Sparky (Pikachu) (M) @ Light Ball
//   Ability: Static
//   Level: 50
//   Shiny: Yes
//   Happiness: 255
//   EVs: 252 SpA / 4 SpD / 252 Spe
//   Timid Nature
//   IVs: 0 Atk
//   - Thunderbolt
//   - Hidden Power [Ice]
//
// Showdown's defaults apply: Level 100, IVs 31, EVs 0 (Gen 1/2: 252, as Showdown has no EV
// limit there). Gen 1/2 values are converted to the engine's units: DV = floor(IV / 2) and
// stat experience = EV² (so 252 → 63504, the same stat as 65535). `Spc` sets both special
// stats (in Gen 1 `SpA` does too). Harness-only lines set the battle state: `HP: 12`,
// `Status: par` (slp, psn, tox, brn, frz or the full name) and `Boss: 3` (boss HP segments,
// `spec.boss`; used in the boss and raid formats; `Boss: 3 (2 actions)` also sets actionsPerTurn) and `Passive: Intimidate`
// (a PokeRogue passive, `spec.passive`; `Passive: None` turns the species' one off) and `Pokerus: Infected` (or `Cured`;
// `spec.pokerus` as the stored `{strain, days}`). `Tera Type: Fire` (or Stellar) sets `spec.teraType`, the type
// it Terastallizes into where the `terastallization` battle feature is on. `===` team headers and Showdown
// lines the engine has no use for (Dynamax Level, Gigantamax, Pokeball, Hidden Power) are skipped.

const STAT_NAMES = { hp: 'hp', atk: 'attack', def: 'defense', spa: 'spAttack', spd: 'spDefense', spe: 'speed' };
const STAT_LABELS = Object.fromEntries(Object.entries(STAT_NAMES).map(([label, key]) => [key, label]));
const SHOWDOWN_LABEL = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const STAT_KEYS = Object.values(STAT_NAMES);

const STATUSES = {
  slp: 'SLEEP', sleep: 'SLEEP', asleep: 'SLEEP',
  psn: 'POISONED', poison: 'POISONED', poisoned: 'POISONED',
  tox: 'TOXIC', toxic: 'TOXIC', badpoison: 'TOXIC',
  brn: 'BURNED', burn: 'BURNED', burned: 'BURNED',
  par: 'PARALYZED', paralysis: 'PARALYZED', paralyze: 'PARALYZED', paralyzed: 'PARALYZED',
  frz: 'FROZEN', freeze: 'FROZEN', frozen: 'FROZEN',
};
const STATUS_SHORT = { SLEEP: 'slp', POISONED: 'psn', TOXIC: 'tox', BURNED: 'brn', PARALYZED: 'par', FROZEN: 'frz' };

/** `Pokerus:` values → the stored `{strain, days}` (a strain with no days left is cured). */
const POKERUS = { infected: { strain: 1, days: 4 }, cured: { strain: 1, days: 0 }, none: null, no: null };

const IGNORED_KEYS = new Set(['dynamax level', 'gigantamax', 'pokeball', 'hidden power']);
const GENDERS = { M: 'MALE', F: 'FEMALE' };

const titleCase = s => String(s).toLowerCase().replace(/[_\s]+/g, ' ').replace(/(^|[\s-])\S/g, c => c.toUpperCase());
const fill = v => Object.fromEntries(STAT_KEYS.map(k => [k, v]));

// ─── Parsing ────────────────────────────────────────────────────────────────

/** "252 Atk / 4 Def" → { attack: 252, defense: 4 }; `Spc` sets both special stats. */
function parseStats(text, lineNo) {
  const out = {};
  for (const part of text.split('/').map(s => s.trim()).filter(Boolean)) {
    const m = /^(\d+)\s+([A-Za-z]+)$/.exec(part);
    const label = m?.[2].toLowerCase();
    if (!m || (!STAT_NAMES[label] && label !== 'spc')) throw new Error(`Line ${lineNo}: expected "252 Atk / 4 Def", got "${part}"`);
    const value = Number(m[1]);
    if (label === 'spc') out.spAttack = out.spDefense = value;
    else out[STAT_NAMES[label]] = value;
  }
  return out;
}

/** "Nick (Species) (M) @ Item" → { nickname, species, gender, item } */
function parseHeader(line) {
  let rest = line;
  const out = {};
  const at = rest.lastIndexOf(' @ ');
  if (at !== -1) { out.item = rest.slice(at + 3).trim(); rest = rest.slice(0, at).trim(); }
  const g = /\s\((M|F)\)$/.exec(rest);
  if (g) { out.gender = GENDERS[g[1]]; rest = rest.slice(0, g.index).trim(); }
  const n = /^(.*\S)\s+\(([^()]+)\)$/.exec(rest);
  if (n) { out.nickname = n[1]; out.species = n[2].trim(); } else out.species = rest;
  return out;
}

/**
 * Parse Showdown team text into MonSpecs (docs/Integration.md) for a generation.
 * @param {string} text
 * @param {{generation?: number}} [opts]
 * @returns {object[]}
 * @throws {Error} naming the first line that does not parse
 */
export function parseTeam(text, { generation = 3 } = {}) {
  const gen = Number(generation);
  const blocks = [];
  let cur = null;
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('===')) { cur = null; return; }
    if (!cur) { cur = { lineNo: i + 1, header: line, lines: [] }; blocks.push(cur); return; }
    cur.lines.push([i + 1, line]);
  });
  return blocks.map(b => toSpec(b, gen));
}

function toSpec({ lineNo, header, lines }, gen) {
  const head = parseHeader(header);
  if (!head.species) throw new Error(`Line ${lineNo}: expected "Species @ Item" or "Nickname (Species)"`);
  const spec = { species: head.species, level: 100, moves: [] };
  if (head.nickname) spec.nickname = head.nickname;
  if (head.gender) spec.gender = head.gender;
  if (head.item) spec.item = itemIdFromName(head.item);
  let ivs = fill(31);
  let evs = fill(gen <= 2 ? 252 : 0);

  for (const [n, line] of lines) {
    if (line.startsWith('-')) {
      const move = line.slice(1).trim().replace(/\s*\[[^\]]*\]$/, '');
      if (!move) throw new Error(`Line ${n}: empty move`);
      spec.moves.push(move);
      continue;
    }
    const nature = /^(\w+)\s+Nature$/i.exec(line);
    if (nature) { spec.nature = nature[1].toUpperCase(); continue; }
    const kv = /^([^:]+):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`Line ${n}: unexpected "${line}"`);
    const key = kv[1].trim().toLowerCase();
    const value = kv[2].trim();
    if (key === 'ability') spec.ability = value.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    else if (key === 'passive') spec.passive = /^none$/i.test(value) ? false : value.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    else if (key === 'level') spec.level = intOf(value, n);
    else if (key === 'happiness' || key === 'friendship') spec.friendship = intOf(value, n);
    else if (key === 'shiny') spec.shiny = /^y(es)?$/i.test(value);
    else if (key === 'evs') evs = { ...fill(0), ...oneSpecial(parseStats(value, n), gen) };
    else if (key === 'ivs') ivs = { ...fill(31), ...oneSpecial(parseStats(value, n), gen) };
    else if (key === 'hp') spec.hp = intOf(value, n);
    else if (key === 'boss') spec.boss = bossOf(value, n);
    else if (key === 'tera type') spec.teraType = teraTypeOf(value, n);
    else if (key === 'pokerus' || key === 'pokérus') {
      const pk = POKERUS[value.toLowerCase()];
      if (pk === undefined) throw new Error(`Line ${n}: Pokérus is Infected, Cured or None, not "${value}"`);
      if (pk) spec.pokerus = { ...pk };
    }
    else if (key === 'status') {
      const s = STATUSES[value.toLowerCase().replace(/[^a-z]/g, '')];
      if (!s) throw new Error(`Line ${n}: unknown status "${value}" (slp, psn, tox, brn, par, frz)`);
      spec.status = s;
    } else if (!IGNORED_KEYS.has(key)) throw new Error(`Line ${n}: unknown line "${kv[1]}"`);
  }
  if (!spec.moves.length) throw new Error(`Line ${lineNo}: ${spec.species} needs at least one move ("- Tackle")`);
  if (spec.moves.length > 4) throw new Error(`Line ${lineNo}: ${spec.species} has more than 4 moves`);

  // Showdown's 0–31 IVs and 0–255 EVs → the engine's units for the generation.
  spec.ivs = gen <= 2 ? mapStats(ivs, v => Math.floor(v / 2)) : ivs;
  spec.evs = gen <= 2 ? mapStats(evs, v => Math.min(65535, v * v)) : evs;
  return spec;
}

/** 'Fire' → 'FIRE'; 'Stellar' → 'STELLAR'. */
function teraTypeOf(value, n) {
  const type = value.toUpperCase();
  if (!Mechanics.TERA_TYPES.includes(type)) throw new Error(`Line ${n}: unknown Tera type "${value}"`);
  return type;
}

/** `3` → 3; `3 (2 actions)` → { segments: 3, actionsPerTurn: 2 }. */
function bossOf(value, n) {
  const m = /^(\d+)(?:\s*\((\d+) actions?\))?$/i.exec(value);
  if (!m) throw new Error(`Line ${n}: expected "3" or "3 (2 actions)", got "${value}"`);
  const segments = Number(m[1]);
  return m[2] && Number(m[2]) !== 1 ? { segments, actionsPerTurn: Number(m[2]) } : segments;
}

function intOf(value, n) {
  if (!/^\d+$/.test(value)) throw new Error(`Line ${n}: expected a number, got "${value}"`);
  return Number(value);
}

const mapStats = (stats, fn) => Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, fn(v)]));

/** Gen 1 has one Special stat: a SpA value also sets SpD. */
function oneSpecial(stats, gen) {
  if (gen === 1 && stats.spAttack !== undefined && stats.spDefense === undefined) stats.spDefense = stats.spAttack;
  return stats;
}

// ─── Formatting ─────────────────────────────────────────────────────────────

/** { attack: 252 } → "252 Atk"; leaves out values equal to `skip`. */
function formatStats(stats, skip, gen) {
  const parts = [];
  for (const key of STAT_KEYS) {
    const v = stats?.[key];
    if (v === undefined || v === skip) continue;
    if (gen === 1 && key === 'spDefense') continue; // one Special stat: shown as SpA
    parts.push(`${v} ${SHOWDOWN_LABEL[STAT_LABELS[key]]}`);
  }
  return parts.join(' / ');
}

/** Engine-unit stat block (camelCase or STATS keys) → Showdown units for the generation. */
function showdownStats(block, gen, kind) {
  if (!block) return null;
  const upper = { hp: 'HP', attack: 'ATTACK', defense: 'DEFENSE', spAttack: 'SPECIAL_ATTACK', spDefense: 'SPECIAL_DEFENSE', speed: 'SPEED' };
  const out = {};
  for (const key of STAT_KEYS) {
    const v = block[key] ?? block[upper[key]] ?? (key.startsWith('sp') ? block.special : undefined);
    out[key] = v ?? 0;
  }
  if (gen > 2) return out;
  return mapStats(out, kind === 'ivs' ? v => Math.min(31, v * 2 + 1) : v => Math.min(255, Math.ceil(Math.sqrt(v))));
}

/**
 * Format MonSpecs as Showdown team text (the inverse of `parseTeam`). Specs from elsewhere
 * (a replay) may lack IVs/EVs; those are written out so the text rebuilds the same stats.
 * @param {object[]} specs
 * @param {{generation?: number}} [opts]
 */
export function formatTeam(specs, { generation = 3 } = {}) {
  const gen = Number(generation);
  return specs.map(spec => {
    const species = titleCase(typeof spec.species === 'number'
      ? getBattleSpecies(spec.species, { generation: gen })?.species ?? String(spec.species)
      : spec.species);
    let head = spec.nickname ? `${spec.nickname} (${species})` : species;
    if (spec.gender === 'MALE' || spec.gender === 'FEMALE') head += ` (${spec.gender[0]})`;
    if (spec.item) head += ` @ ${titleCase(spec.item)}`;
    const lines = [head];
    if (spec.ability) lines.push(`Ability: ${titleCase(spec.ability)}`);
    if (spec.passive === false) lines.push('Passive: None');
    else if (spec.passive) lines.push(`Passive: ${titleCase(spec.passive)}`);
    if ((spec.level ?? 100) !== 100) lines.push(`Level: ${spec.level}`);
    if (spec.shiny) lines.push('Shiny: Yes');
    if (spec.friendship != null) lines.push(`Happiness: ${spec.friendship}`);
    const evs = showdownStats(spec.evs ?? {}, gen, 'evs');
    const evText = formatStats(evs, gen <= 2 ? 252 : 0, gen);
    if (evText) lines.push(`EVs: ${evText}`);
    if (spec.nature) lines.push(`${titleCase(spec.nature)} Nature`);
    const ivs = showdownStats(spec.ivs ?? {}, gen, 'ivs');
    const ivText = formatStats(ivs, 31, gen);
    if (ivText) lines.push(`IVs: ${ivText}`);
    if (spec.hp != null) lines.push(`HP: ${spec.hp}`);
    if (spec.status) lines.push(`Status: ${STATUS_SHORT[spec.status] ?? spec.status}`);
    const pokerus = pokerusState(spec.pokerus);
    if (pokerus) lines.push(`Pokerus: ${pokerus === 'infected' ? 'Infected' : 'Cured'}`);
    const boss = typeof spec.boss === 'object' ? spec.boss?.segments : spec.boss;
    const actions = typeof spec.boss === 'object' ? spec.boss?.actionsPerTurn ?? 1 : 1;
    if (boss) lines.push(`Boss: ${boss}${actions !== 1 ? ` (${actions} actions)` : ''}`);
    if (spec.teraType) lines.push(`Tera Type: ${titleCase(spec.teraType)}`);
    for (const m of spec.moves ?? []) {
      const name = typeof m === 'object' ? m.name ?? m.id : m;
      lines.push(`- ${titleCase(typeof name === 'number' ? getMoveDef(name, gen)?.name ?? String(name) : name)}`);
    }
    return lines.join('\n');
  }).join('\n\n');
}
