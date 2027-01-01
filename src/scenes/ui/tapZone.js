import Phaser from 'phaser';
import { isCancelPress } from '../input/pointer.js';

/** The wash over a spot under the mouse: seen on light and dark windows alike. */
const WASH = { color: 0x5898e0, alpha: 0.25 };
const INSET = 2;

/** What marks a clickable spot over `r` while the mouse is on it. The caller adds it over what the spot covers. */
export function hoverWash(scene, r) {
  return new Phaser.GameObjects.Rectangle(scene, r.x + INSET, r.y + INSET, r.width - INSET * 2, r.height - INSET * 2, WASH.color, WASH.alpha)
    .setOrigin(0, 0);
}

/**
 * Call `fn(true, pointer)` when the mouse comes onto an interactive object and `fn(false)` when it goes. Phaser gives
 * no `pointerout` when the mouse leaves the canvas, nor a `pointerover` when it comes back to the same object.
 */
export function onHover(scene, object, fn) {
  let on = false;
  const enter = (pointer) => { if (!on) { on = true; fn(true, pointer); } };
  const leave = () => { if (on) { on = false; fn(false); } };
  object.on('pointerover', enter);
  object.on('pointermove', enter);
  object.on('pointerout', leave);
  const { input } = scene;
  input.on('gameout', leave);
  object.once('destroy', () => input.off('gameout', leave));
  return object;
}

/**
 * An invisible spot to click or tap over `r`, with the hand cursor and, under the mouse, a wash of colour. A right press
 * (Cancel) does nothing on it. The press may redraw the screen it is on, which destroys the zone. Not added anywhere:
 * the caller puts it in its container, over what it covers.
 * @param {Phaser.Scene} scene
 * @param {{x: number, y: number, width: number, height: number}} r
 * @param {() => void} onPress
 * @param {() => boolean} [listening] - whether the screen has the input now
 * @returns {Phaser.GameObjects.Zone}
 */
export function tapZone(scene, r, onPress, listening = () => true) {
  const zone = new Phaser.GameObjects.Zone(scene, r.x, r.y, r.width, r.height).setOrigin(0, 0);
  zone.setInteractive({ useHandCursor: true });
  zone.on('pointerdown', (pointer) => {
    if (!isCancelPress(pointer) && listening()) onPress();
  });
  // Made on the first hover, in the zone's container and gone with it.
  let wash = null;
  onHover(scene, zone, (on, pointer) => {
    if (!on) { wash?.setVisible(false); return; }
    const box = zone.parentContainer;
    if (pointer?.wasTouch || !box || !listening()) return;
    if (!wash) box.addAt(wash = hoverWash(scene, r), box.getIndex(zone));
    wash.setVisible(true);
  });
  return zone;
}
