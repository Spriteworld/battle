import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { addText, setTextStyle } from '../ui/UiText.js';
import { TRAY, PILL, trayWidth } from './layout.js';
import { ballPixels } from './indicators.js';
import Pill from './Pill.js';

/** Gap between the tray and the first chip, and between chips. */
const CHIP_GAP = 2;
/** The trainer's name in the tray: its text size, and the gap before the first ball. */
const NAME_SIZE = 8;
const NAME_GAP = 3;

/**
 * One side's HUD row (`layout.huds[side]`): its Poké Ball tray, one ball per party member (fine, statused,
 * fainted, or an empty slot), then a chip per side condition (Light Screen 5, Spikes ×2 …). The enemy's row runs
 * right from under its info boxes, the player's left from above theirs. Every ball and chip has a hover tooltip.
 * The tray is the player's always, the enemy's in trainer battles (`setTrayShown`), where it starts with the
 * trainer's name (`name`) and the row sits above the enemy's boxes (`battleLayout`'s `trainer`).
 *
 * ```js
 * const hud = new SideHud(scene, layout.huds[1], { theme, tooltip, showTray: isTrainer, name: 'YOUNGSTER JOEY' });
 * hud.setBalls(trayBalls(view.parties[1], { own: false }));
 * hud.setChips(conditionChips(view.sideConditions[1]));
 * ```
 */
export default class SideHud extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').HudSpot} spot
   * @param {{theme: object, tooltip?: import('../ui/Tooltip.js').default|null, showTray?: boolean,
   *   speed?: number, name?: string|null}} opts `name`: the trainer's, shown in the tray before the balls
   */
  constructor(scene, spot, { theme, tooltip = null, showTray = true, speed = 1, name = null }) {
    super(scene, spot.x, spot.y);
    this._spot = spot;
    this._theme = theme;
    this._tooltip = tooltip;
    this.speed = speed;
    this._showTray = showTray;
    this._balls = [];
    this._chips = [];
    this._ballsKey = null;
    this._chipsKey = null;
    this.tray = new Phaser.GameObjects.Container(scene, 0, 0);
    this._window = new Window(scene, 0, 0, trayWidth(6), spot.height, { theme, role: 'tray', add: false });
    this._ballGfx = new Phaser.GameObjects.Graphics(scene);
    this._name = addText(scene, TRAY.padX, Math.round((spot.height - NAME_SIZE) / 2) - 1, '', theme, 'info',
      { size: NAME_SIZE, add: false }).setVisible(false);
    this.tray.add([this._window, this._ballGfx, this._name]);
    this._ballHits = [];
    this._chipObjs = [];
    this.add(this.tray);
    this.tray.setVisible(showTray);
    this.setDepth(50);
    scene.add.existing(this);
    if (name) this.setTrainerName(name);
  }

  /** The balls shown (descriptors from `trayBalls`). */
  get balls() { return this._balls; }
  /** The chips shown (descriptors from `conditionChips`). */
  get chips() { return this._chips; }

  /** The trainer's name shown in the tray, or null. */
  get trainerName() { return this._name.visible ? this._name.text : null; }

  /** Width the tray takes (0 while hidden). */
  get trayWidth() { return this._showTray ? this._window.windowWidth : 0; }

  /**
   * Show or hide the ball tray (the enemy's shows in trainer battles only); the chips close up.
   *
   * @param {boolean} on
   */
  setTrayShown(on) {
    this._showTray = !!on;
    this.tray.setVisible(this._showTray);
    this._layoutChips();
    return this;
  }

  /**
   * Show a trainer's name at the start of the tray (null: none), the balls after it.
   *
   * @param {string|null} name
   */
  setTrainerName(name) {
    this._name.setText(name ?? '').setVisible(!!name);
    this._fitTray();
    return this;
  }

  /**
   * Show the party (cheap when nothing changed).
   *
   * @param {{state: string, tooltip: string|null}[]} balls from `trayBalls`
   */
  setBalls(balls) {
    const key = balls.map(b => `${b.state}:${b.tooltip}`).join('|');
    if (key === this._ballsKey) return this;
    this._ballsKey = key;
    this._balls = balls;
    while (this._ballHits.length < balls.length) {
      const i = this._ballHits.length;
      const hit = new Phaser.GameObjects.Zone(this.scene, 0, 0, TRAY.ball, TRAY.ball).setOrigin(0, 0);
      this._tooltip?.bind(hit, () => this._balls[i]?.tooltip ?? null);
      this._ballHits.push(hit);
      this.tray.add(hit);
    }
    this._fitTray();
    return this;
  }

  /**
   * Show the side's conditions (cheap when nothing changed).
   *
   * @param {{key: string, label: string, tone: string, tooltip: string}[]} chips from `conditionChips`
   */
  setChips(chips) {
    const key = chips.map(c => `${c.key}:${c.label}`).join('|');
    if (key === this._chipsKey) return this;
    this._chipsKey = key;
    this._chips = chips;
    this._tooltip?.hideWithin(this);
    while (this._chipObjs.length < chips.length) {
      const p = new Pill(this.scene, { theme: this._theme, tooltip: this._tooltip });
      this._chipObjs.push(p);
      this.add(p);
    }
    this._layoutChips();
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    setTextStyle(this._name, theme, 'info');
    for (const p of this._chipObjs) p.setTheme(theme);
    this._fitTray();
    return this;
  }

  /**
   * Jump to a new spot (another FOV).
   *
   * @param {import('./layout.js').HudSpot} spot
   */
  place(spot) {
    this._spot = spot;
    this.setPosition(spot.x, spot.y);
    this.tray.x = spot.dir === 1 ? 0 : -this._window.windowWidth;
    this._layoutChips();
    return this;
  }

  /** Slide the tray in from the screen edge behind it (the battle's start). */
  slideIn() {
    if (!this._showTray) return Promise.resolve();
    const home = this.tray.x;
    this.tray.x = home - this._spot.dir * 48;
    this.tray.setAlpha(0);
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: this.tray, x: home, alpha: 1, duration: 300 / this.speed, ease: 'Sine.easeOut',
        onComplete: () => resolve() });
    });
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** Room the name takes before the first ball (0 without one). */
  get _nameRoom() { return this._name.visible ? Math.ceil(this._name.displayWidth) + NAME_GAP : 0; }

  /** A ball's top-left, tray-local. */
  _ballAt(i) {
    return [TRAY.padX + this._nameRoom + i * (TRAY.ball + TRAY.gap), TRAY.padY];
  }

  /** Size the tray to its name and balls, put the balls and their hover zones in place, and close up the chips. */
  _fitTray() {
    const w = trayWidth(this._balls.length) + this._nameRoom;
    if (w !== this._window.windowWidth) this._window.resize(w, this._spot.height);
    this.tray.x = this._spot.dir === 1 ? 0 : -w;
    this._ballHits.forEach((hit, i) => hit.setVisible(i < this._balls.length).setPosition(...this._ballAt(i)));
    this._drawBalls();
    this._layoutChips();
  }

  _drawBalls() {
    const g = this._ballGfx.clear();
    const colors = this._theme.indicators.ball;
    this._balls.forEach((b, i) => {
      const [bx, by] = this._ballAt(i);
      for (const r of ballPixels(b.state, colors)) g.fillStyle(r.color, r.alpha).fillRect(bx + r.x, by + r.y, r.width, 1);
    });
  }

  _layoutChips() {
    const dir = this._spot.dir;
    let at = this.trayWidth ? this.trayWidth + CHIP_GAP : 0;
    const y = Math.floor((this._spot.height - PILL.height) / 2);
    this._chipObjs.forEach((p, i) => {
      const c = this._chips[i];
      p.setVisible(!!c);
      if (!c) return;
      p.set(c);
      const w = p.pillWidth;
      p.setPosition(dir === 1 ? at : -at - w, y);
      at += w + CHIP_GAP;
    });
  }
}
