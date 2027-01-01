/**
 * Text for the battle menus: command labels, move details, bag entries, prompts, and why an option can't be
 * picked. Pure (data lookups only), so the wording is tested without Phaser. Battle text proper (what
 * happens in a turn) comes from the engine's `message` events, never from here.
 */

import { getMoveDef, Mechanics } from '@spriteworld/data';
import { format, abilityName } from '../../engine/text/messages.js';
import { RESTRICTION_TEXT } from '../../engine/moves/restrictions.js';
import { teraHex, teraTypeName } from './teraTypes.js';

/** Command menu labels, by CommandFlow command id. */
export const COMMAND_LABELS = { fight: 'FIGHT', bag: 'BAG', pokemon: 'POKéMON', run: 'RUN', shift: 'SHIFT',
  ball: 'BALL', bait: 'BAIT', rock: 'ROCK' };

/**
 * The command menu entries for a command (or Safari) screen. In a battle with no running (a trainer's), a slot that can
 * Shift (triples) shows SHIFT in RUN's place.
 *
 * @param {object} screen CommandFlow `command` or `safari` screen
 * @returns {{label: string, value: string, disabled: boolean}[]}
 */
export function commandItems(screen) {
  return screen.options.map((o) => {
    if (o.id === 'run' && o.disabled && screen.canShift) return { label: COMMAND_LABELS.shift, value: 'shift', disabled: false };
    return { label: COMMAND_LABELS[o.id], value: o.id, disabled: false };
  });
}

/** The last entry of a list the player can back out of (the bag, PP restore): picking it goes back. */
export const CANCEL_LABEL = 'CANCEL';

/** The BACK button's label (the fight menu, the target screen, a later Pokémon's command menu). */
export const BACK_LABEL = 'BACK';

/**
 * A list's entries with CANCEL at the end, so the mouse and touch have a way back as well as the cancel key.
 *
 * @param {object[]} items Menu entries
 * @returns {object[]}
 */
export function withCancel(items) {
  return [...items, { label: CANCEL_LABEL, cancel: true }];
}

/**
 * Whether a CommandFlow screen shows the BACK button: the screens whose only other way back is the cancel key.
 * Lists have a CANCEL entry instead, and the party screen its own CANCEL.
 *
 * @param {object} screen
 * @returns {boolean}
 */
export function hasBackButton(screen) {
  if (screen.kind === 'fight' || screen.kind === 'target' || screen.kind === 'ballTarget') return true;
  return screen.kind === 'command' && !!screen.canBack;
}

/** The prompt next to the command menu. */
export function commandPrompt(name) {
  return `What will\n${name} do?`;
}

/** The prompt next to the Safari Zone menu (pokefirered gText_WhatWillPlayerThrow). */
export function safariPrompt(player) {
  return `What will\n${player} throw?`;
}

/**
 * A move's display data for the fight menu.
 *
 * @param {object} move a commands-request move (`id`, `name`, `type`, `category`, `pp`, `maxPp`, `disabled`)
 * @param {number} generation
 */
export function moveDetails(move, generation) {
  let def = null;
  try {
    def = getMoveDef(move.id, generation);
  } catch {
    def = null;
  }
  const name = (def?.name ?? move.name ?? String(move.id)).toUpperCase();
  const type = String(move.type ?? def?.type ?? 'NORMAL').toUpperCase();
  return {
    name,
    type,
    // The request's category is the battle's (its battle features: physicalSpecialSplit); the def's is the generation's.
    category: String(move.category ?? def?.category ?? 'STATUS').toLowerCase(),
    power: def?.power ?? null,
    accuracy: def?.accuracy ?? null,
    pp: move.pp,
    maxPp: move.maxPp,
    ppColor: ppColor(move.pp, move.maxPp),
    description: def?.instance?.description ?? '',
  };
}

/** What a move that hits more than the one foe in a double or a horde battle says. */
const TARGET_PILLS = {
  foes: { label: 'HITS ALL FOES', tone: 'guard', tooltip: 'Hits every foe' },
  ally: { label: 'HITS ALLY TOO', tone: 'down', tooltip: 'Hits everyone around it, its ally included' },
};
const TARGET_KINDS = { ALL_NEAR_ENEMIES: 'foes', ALL_ENEMIES: 'foes', ALL_NEAR_OTHERS: 'ally', ALL_OTHERS: 'ally' };

/**
 * More about a move than its power, accuracy and PP, as pills (Pill.js): `PRIORITY +1`, `CONTACT`, `HIGH CRIT`. The
 * fight menu shows them, and the summaries their labels on one line (`moveExtras`), when the launch data's `moveInfo`
 * is on.
 *
 * Hidden Power's own type and power come first (`ICE 64`), in the type's colour.
 *
 * @param {string|number} id - a move id or name
 * @param {number} generation
 * @param {{type: string, power: number, category: string}|null} [hidden] - what Hidden Power is for its user (data `hiddenPowerOf`)
 * @returns {{label: string, tone: string, tooltip: string, color?: number}[]} empty for an unknown move
 */
export function moveExtraPills(id, generation, hidden = null) {
  let def = null;
  try { def = getMoveDef(id, generation); } catch { return []; }
  if (!def) return [];
  const { priority = 0, critStage = 0, effectChance = 0, multiHit, target } = def;
  const pills = [];
  if (hidden) {
    pills.push({ label: `${hidden.type} ${hidden.power}`, tone: 'neutral', color: teraHex(hidden.type),
      tooltip: `Hits as a ${teraTypeName(hidden.type)} move with ${hidden.power} power` });
  }
  pills.push({
    label: `PRIORITY ${priority > 0 ? '+' : ''}${priority}`.replace('-', '−'),
    tone: priority > 0 ? 'up' : priority < 0 ? 'down' : 'neutral',
    tooltip: priority > 0 ? 'Goes before moves of a lower priority' : priority < 0 ? 'Goes after moves of a higher priority' : 'Goes in order of Speed',
  });
  if (def.flags?.includes('CONTACT')) pills.push({ label: 'CONTACT', tone: 'trap', tooltip: 'Touches the target' });
  if (critStage > 0) pills.push({ label: 'HIGH CRIT', tone: 'boost', tooltip: 'Critical hits are more likely' });
  if (effectChance > 0) pills.push({ label: `EFFECT ${effectChance}%`, tone: 'mind', tooltip: `${effectChance}% chance of its added effect` });
  if (multiHit) {
    const hits = multiHit.minHits === multiHit.maxHits ? multiHit.maxHits : `${multiHit.minHits}–${multiHit.maxHits}`;
    pills.push({ label: `HITS ×${hits}`, tone: 'seed', tooltip: `Hits ${hits} times` });
  }
  if (TARGET_KINDS[target]) pills.push(TARGET_PILLS[TARGET_KINDS[target]]);
  return pills;
}

/**
 * `moveExtraPills`' labels on one line: `PRIORITY +1 · CONTACT · HIGH CRIT`.
 *
 * @param {string|number} id - a move id or name
 * @param {number} generation
 * @param {{type: string, power: number, category: string}|null} [hidden] - as `moveExtraPills`
 * @returns {string} '' for an unknown move
 */
export function moveExtras(id, generation, hidden = null) {
  return moveExtraPills(id, generation, hidden).map(p => p.label).join(' · ');
}

/**
 * The words for how a move does: the fight menu's (`text`, with colours readable on the dark and the light windows) and
 * the target screen's (`prompt`).
 */
export const EFFECTIVENESS_LABELS = Object.freeze({
  super: { text: 'Super', prompt: 'Super effective', color: '#30b050' },
  resisted: { text: 'Not very', prompt: 'Not very effective', color: '#e07820' },
  none: { text: 'No effect', prompt: 'No effect', color: '#d84040' },
});

/** Moves whose damage the type chart doesn't scale: only an immunity shows. By the def's `effect`. */
const UNSCALED_EFFECTS = new Set(['SONICBOOM', 'DRAGON_RAGE', 'LEVEL_DAMAGE', 'SUPER_FANG', 'PSYWAVE', 'OHKO', 'COUNTER',
  'MIRROR_COAT', 'ENDEAVOR']);
/** Moves that hit without a type at all. */
const TYPELESS_EFFECTS = new Set(['BIDE', 'FUTURE_SIGHT', 'BEAT_UP']);

/**
 * How a move does against the foes on the field, by type alone (an ability such as Levitate isn't given away; Hidden
 * Power goes by the type it has for its user). Null
 * when there's nothing to say: a status move, a neutral hit, an unidentified ghost, or foes it does differently against.
 *
 * @param {object} move a commands-request move
 * @param {{types: string[], tags?: string[], ghost?: boolean}[]} foes battler views
 * @param {number} generation
 * @returns {'super'|'resisted'|'none'|null}
 */
export function moveEffectiveness(move, foes, generation) {
  let def = null;
  try {
    def = getMoveDef(move.id, generation);
  } catch {
    return null;
  }
  const type = String(move.hiddenPower?.type ?? move.type ?? def?.type ?? '').toUpperCase();
  if (!def || !type || String(move.category ?? def.category).toUpperCase() === 'STATUS') return null;
  if (TYPELESS_EFFECTS.has(def.effect) || String(move.id).toLowerCase() === 'struggle') return null;
  const against = ({ types, tags = [], ghost }) => {
    if (ghost || !types?.length) return null;
    const x = Mechanics.getTypeEffectiveness(type, types, generation, { foresight: tags.includes('FORESIGHT') });
    if (x === 0) return 'none';
    if (x === 1 || UNSCALED_EFFECTS.has(def.effect)) return null;
    return x > 1 ? 'super' : 'resisted';
  };
  const all = new Set(foes.map(against));
  return all.size === 1 ? [...all][0] : null;
}

/**
 * The target screen's prompt: who is pointed at and, on a second line, how the move does against it.
 *
 * @param {{name: string}|null} target its battler view
 * @param {'super'|'resisted'|'none'|null} [effectiveness] `moveEffectiveness` against it alone
 */
export function targetPrompt(target, effectiveness = null) {
  if (!target) return 'Choose a target.';
  const note = EFFECTIVENESS_LABELS[effectiveness];
  return `Target: ${target.name}${note ? `\n${note.prompt}` : ''}`;
}

/** PP text colour (PokeRogue: yellow at half, orange at a quarter, red at none). */
export function ppColor(pp, maxPp) {
  if (!maxPp) return null;
  if (pp <= 0) return '#e13d3d';
  const r = pp / maxPp;
  if (r <= 0.25) return '#d64b00';
  if (r <= 0.5) return '#ccbe00';
  return null;
}

/**
 * Why an option can't be picked (a CommandFlow `error`), as a message, or null for none worth showing.
 *
 * @param {string} error
 * @param {{name?: string, move?: string}} [ctx]
 */
export function errorText(error, { name = '', move = '' } = {}) {
  switch (error) {
    case 'cantRun': return format('noRunningFromTrainer');
    case 'cantSwitch': return 'There are no POKéMON to switch to!';
    case 'empty': return 'There are no items that can be used!';
    case 'fainted': return `${name} has no energy left to battle!`;
    case 'inBattle': return `${name} is already in battle!`;
    case 'hm': return format('hmCantBeForgotten');
    default:
      if (RESTRICTION_TEXT[error]) return `${move} ${RESTRICTION_TEXT[error]}!`;
      return null;
  }
}

/** The give-up confirmation. */
export function giveUpPrompt(screen) {
  return format('stopLearningMove', { move: screen.moveName });
}

/** A `confirm` screen's YES / NO question: battle style SHIFT's offer, deleting a move for a new one, or giving the new one up. */
export function confirmPrompt(screen) {
  if (screen.question === 'shift') return format('willPlayerChange', { player: screen.player ?? 'PLAYER' });
  if (screen.question === 'makeRoom') return format('tryToLearnMove3', { move: screen.moveName });
  return giveUpPrompt(screen);
}

/**
 * The ability bar's lines: `ZUBAT's` over `INTIMIDATE`, and the `PASSIVE` tag for a PokeRogue passive.
 * @param {{name: string, ability: string, passive?: boolean}} step an `ability` step
 * @returns {{owner: string, ability: string, tag: string|null}}
 */
export function abilityBarText({ name, ability, passive = false }) {
  return { owner: `${name}'s`, ability: abilityName(ability), tag: passive ? 'PASSIVE' : null };
}
