/**
 * Text for the battle menus: command labels, move details, bag entries, prompts, and why an option can't be
 * picked. Pure (data lookups only), so the wording is tested without Phaser. Battle text proper (what
 * happens in a turn) comes from the engine's `message` events, never from here.
 */

import { getMoveDef } from '@spriteworld/data';
import { format, itemName, abilityName } from '../../engine/text/messages.js';
import { RESTRICTION_TEXT } from '../../engine/moves/restrictions.js';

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

/** PP text colour (PokeRogue: yellow at half, orange at a quarter, red at none). */
export function ppColor(pp, maxPp) {
  if (!maxPp) return null;
  if (pp <= 0) return '#e13d3d';
  const r = pp / maxPp;
  if (r <= 0.25) return '#d64b00';
  if (r <= 0.5) return '#ccbe00';
  return null;
}

/** A bag entry's label, `POTION ×3`, with balls first then the rest in bag order. */
export function bagItems(items, generation) {
  const order = e => (e.use === 'ball' ? 0 : 1);
  return [...items].sort((a, b) => order(a) - order(b)).map(e => ({
    label: itemName(e.item, generation),
    detail: `×${e.count}`,
    value: e.item,
    disabled: false,
  }));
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

/** The learn-move prompt over the move list. */
export function learnMovePrompt(screen) {
  return `Which move should\nbe forgotten for ${screen.moveName}?`;
}

/** The give-up confirmation. */
export function giveUpPrompt(screen) {
  return format('stopLearningMove', { move: screen.moveName });
}

/** A `confirm` screen's YES / NO question: battle style SHIFT's offer, or giving up a new move. */
export function confirmPrompt(screen) {
  if (screen.question === 'shift') return format('willPlayerChange', { player: screen.player ?? 'PLAYER' });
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
