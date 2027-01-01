/**
 * The enemy trainer's own lines (`enemy.text`), in a trainer battle only.
 *
 * Two of them are said at the end of the battle (BattleEndPhase), with the trainer already back on screen:
 * - `defeat`: after "Player defeated X!".
 * - `victory`: when the player loses.
 *
 * The others are said mid-battle. The trainer slides in (`trainer:return` with `mid: true`), says the line and
 * slides out again (`trainer:leave`). This follows pokeemerald-expansion's trainer slides (`B_TRAINER_SLIDE`,
 * `ShouldDoTrainerSlide`):
 * - `start`: before the first turn, once both leads are out (TRAINER_SLIDE_BEFORE_FIRST_TURN).
 * - `firstDown`: the first time one of the trainer's Pokémon faints, unless it was their last
 *   (TRAINER_SLIDE_PLAYER_LANDS_FIRST_DOWN).
 * - `lastSwitchIn`: as the trainer sends out a Pokémon that leaves nothing on the bench
 *   (TRAINER_SLIDE_LAST_SWITCHIN).
 * - `lastLowHp`: the trainer's last Pokémon able to battle is at a quarter of its HP or less, checked after each
 *   move and at the end of the turn (TRAINER_SLIDE_LAST_LOW_HP).
 *
 * Each line is said at most once a battle. A line is a string or a list of them. Each is cut into messages of at
 * most two lines, as the message box holds (`toPages`): a blank line ends a message, as FRLG's `\p` does.
 */

/** Every key `enemy.text` takes. */
export const TRAINER_LINE_KEYS = ['start', 'firstDown', 'lastSwitchIn', 'lastLowHp', 'defeat', 'victory'];

/**
 * Cut text into pages of at most two lines (`\n` breaks a line); a blank line ends the page early, so the next
 * one starts on the top line. Blank lines alone make no page.
 * @param {string} text
 * @returns {string[]}
 */
export function toPages(text) {
  const pages = [];
  let page = [];
  const flush = () => {
    if (page.length) pages.push(page.join('\n'));
    page = [];
  };
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      flush();
      continue;
    }
    page.push(line);
    if (page.length === 2) flush();
  }
  flush();
  return pages;
}

/** The pages of a line, one message each (empty when it isn't set). */
export function linePages(battle, key) {
  const text = battle.config.enemy.text?.[key];
  return [text].flat().filter(p => typeof p === 'string').flatMap(toPages);
}

/** Say a line as plain messages (the trainer is already on screen). */
export function trainerSays(battle, key) {
  for (const page of linePages(battle, key)) battle.message('custom', { text: page });
}

/**
 * Slide the trainer in, say each line of `keys` not said yet, slide them out. Does nothing in a wild battle,
 * once the battle has ended, or when none of the lines is set.
 * @returns {boolean} whether anything was said
 */
export function trainerSlide(battle, keys) {
  if (battle.field.enemy.wild || battle.ended) return false;
  const due = keys.filter(k => !battle.trainerLinesSaid.has(k) && linePages(battle, k).length);
  if (!due.length) return false;
  for (const k of due) battle.trainerLinesSaid.add(k);
  battle.emit('trainer:return', { side: 1, mid: true, lines: due });
  for (const k of due) trainerSays(battle, k);
  battle.emit('trainer:leave', { side: 1 });
  return true;
}

/** The enemy trainer's Pokémon still able to battle (not the wild one beside them). */
function enemyAlive(battle) {
  return battle.field.enemy.party.filter(b => !b.isFainted() && !b.caught && b !== battle.field.enemy.wildPartner);
}

/** `start`: called once, before the first turn's commands. */
export function startLine(battle) {
  trainerSlide(battle, ['start']);
}

/** `firstDown`: one of the enemy trainer's Pokémon fainted. Not when it was their last (the `defeat` line follows). */
export function faintLine(battle, battler) {
  if (battler.side !== battle.field.enemy || battler === battle.field.enemy.wildPartner || !enemyAlive(battle).length) return;
  trainerSlide(battle, ['firstDown']);
}

/** `lastSwitchIn`: the enemy trainer is about to send out `partyIndex`, and nothing would be left on the bench. */
export function sendOutLine(battle, side, partyIndex) {
  if (side !== battle.field.enemy || side.party[partyIndex] === side.wildPartner || battle.turn === 0) return;
  if (side.benchable().some(b => b.partyIndex !== partyIndex)) return;
  trainerSlide(battle, ['lastSwitchIn']);
}

/** `lastLowHp`: the enemy's last Pokémon able to battle is on the field at ≤ 1/4 HP. */
export function lowHpLine(battle) {
  if (battle.field.enemy.wild || battle.ended) return;
  const alive = enemyAlive(battle);
  if (alive.length !== 1) return;
  const [b] = alive;
  if (!b.isActive() || b.hp * 4 > b.maxHp) return;
  trainerSlide(battle, ['lastLowHp']);
}
