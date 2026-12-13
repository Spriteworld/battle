import { textStyle } from '../ui/UiText.js';
import { TEXT_RESOLUTION } from '../ui/screen.js';

/**
 * Damage numbers: the HP a Pokémon lost or gained, splashed on it. A number pops up out of the sprite, hangs for a
 * moment and floats off as it fades, while the HP bar moves under it. An attack's number is white, or bigger and
 * red for a critical hit, orange when super effective, grey when not very effective; other damage (poison, recoil,
 * the weather …) is plain white and a little smaller; a heal is green with a +. Several numbers on one Pokémon (a
 * multi-hit move) fan out so they don't sit on top of each other. Nothing here waits: `pop` returns at once.
 */

/** Over the sprites and info boxes (50), under the ability bar (55), the message box and menus. */
export const DAMAGE_NUMBER_DEPTH = 52;

/** Text and outline colours, the same for every theme: the number sits on the arena, not in a window. */
export const DAMAGE_NUMBER_COLORS = {
  normal: '#f8f8f8',
  crit: '#f86048',
  strong: '#f8b030',
  weak: '#a8a8b8',
  heal: '#68e060',
  outline: '#202028',
};

/** Nominal font sizes: an attack's hit, a critical one, then any other damage and a heal. */
const SIZE = 16;
const CRIT_SIZE = 22;
const PLAIN_SIZE = 14;

/** How far up the frame from the feet a number starts: low, since most Pokémon fill only the bottom of theirs. */
const BODY = 0.3;

/** Where the nth number on a Pokémon still showing goes, from the first: right, left, then up the middle. */
const FAN = [[0, 0], [10, -6], [-10, -6], [0, -12], [12, -16], [-12, -16]];

/**
 * How a number looks. `style` is what it is: 'attack' (the default; `crit` and `effectiveness` from the hit),
 * 'plain' (damage from anything else) or 'heal'.
 *
 * @param {{amount: number, style?: 'attack'|'plain'|'heal', crit?: boolean, effectiveness?: number}} hit
 * @returns {{text: string, color: string, size: number}}
 */
export function damageNumberLook({ amount, style = 'attack', crit = false, effectiveness = 1 }) {
  if (style === 'heal') return { text: `+${amount}`, color: DAMAGE_NUMBER_COLORS.heal, size: PLAIN_SIZE };
  if (style === 'plain') return { text: String(amount), color: DAMAGE_NUMBER_COLORS.normal, size: PLAIN_SIZE };
  let color = DAMAGE_NUMBER_COLORS.normal;
  if (crit) color = DAMAGE_NUMBER_COLORS.crit;
  else if (effectiveness > 1) color = DAMAGE_NUMBER_COLORS.strong;
  else if (effectiveness > 0 && effectiveness < 1) color = DAMAGE_NUMBER_COLORS.weak;
  return { text: String(amount), color, size: crit ? CRIT_SIZE : SIZE };
}

/**
 * Where a number starts on a sprite: over the middle of its body (the sprite stands on its feet at x, y), moved
 * along the fan by how many numbers it already has.
 *
 * @param {{x: number, y: number, displayHeight: number, originY: number}} sprite
 * @param {number} index numbers already showing on it
 * @returns {{x: number, y: number}}
 */
export function damageNumberSpot(sprite, index) {
  const [dx, dy] = FAN[index % FAN.length];
  return { x: sprite.x + dx, y: sprite.y - sprite.displayHeight * sprite.originY * BODY + dy };
}

export default class DamageNumbers {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../ui/themes.js').Theme} theme its font
   * @param {{speed?: number}} [opts] animation speed (the scene's `speed`)
   */
  constructor(scene, theme, { speed = 1 } = {}) {
    this.scene = scene;
    this.theme = theme;
    this.speed = speed;
    /** @type {Map<number, Set<Phaser.GameObjects.Text>>} numbers showing, by battlerIndex */
    this._showing = new Map();
  }

  /** Milliseconds scaled by `speed`. */
  ms(n) {
    return Math.max(1, Math.round(n / this.speed));
  }

  /**
   * Splash a number on a sprite. Does nothing for a hidden sprite or no damage.
   *
   * @param {number} battlerIndex
   * @param {Phaser.GameObjects.Image} sprite
   * @param {{amount: number, crit?: boolean, effectiveness?: number}} hit
   * @returns {Phaser.GameObjects.Text|null}
   */
  pop(battlerIndex, sprite, hit) {
    if (!sprite?.visible || !(hit.amount > 0)) return null;
    const R = TEXT_RESOLUTION;
    const look = damageNumberLook(hit);
    const showing = this._showing.get(battlerIndex) ?? new Set();
    this._showing.set(battlerIndex, showing);
    const at = damageNumberSpot(sprite, showing.size);
    const base = 1 / R;
    const style = {
      ...textStyle(this.theme, 'window', { size: look.size }),
      color: look.color,
      stroke: DAMAGE_NUMBER_COLORS.outline,
      strokeThickness: 3 * R,
    };
    const text = this.scene.add.text(at.x, at.y, look.text, style)
      .setOrigin(0.5, 1).setScale(base * 0.4).setDepth(DAMAGE_NUMBER_DEPTH);
    showing.add(text);
    // Pop up out of the sprite, overshooting its size, then settle; hang; float off as it fades.
    const stages = [
      { y: at.y - 10, scale: base * 1.25, duration: this.ms(140), ease: 'Back.easeOut' },
      { scale: base, duration: this.ms(90), ease: 'Sine.easeOut' },
      { y: at.y - 22, alpha: 0, delay: this.ms(380), duration: this.ms(320), ease: 'Sine.easeIn' },
    ];
    const done = () => this._remove(battlerIndex, text);
    const run = (i) => {
      if (i === stages.length) return done();
      return this.scene.tweens.add({ targets: text, ...stages[i], onComplete: () => run(i + 1), onStop: done });
    };
    run(0);
    return text;
  }

  /** How many numbers are showing on a battler. */
  count(battlerIndex) {
    return this._showing.get(battlerIndex)?.size ?? 0;
  }

  _remove(battlerIndex, text) {
    const showing = this._showing.get(battlerIndex);
    if (!showing?.delete(text)) return;
    this.scene.tweens.killTweensOf(text);
    text.destroy();
  }

  /** Remove every number still showing. */
  clear() {
    for (const [battlerIndex, showing] of this._showing) {
      for (const text of [...showing]) this._remove(battlerIndex, text);
    }
    this._showing.clear();
  }

  destroy() {
    this.clear();
  }
}
