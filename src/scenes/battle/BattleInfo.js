import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { addText, setTextStyle, capsInk, capsCentreY } from '../ui/UiText.js';
import { infoSelectedFill } from '../ui/themes.js';
import { drawHpBar, drawExpBar, drawStatusBadge } from './unitFrame.js';
import { infoLayout, BADGE, genderMark, hpTooltip, hpTweenMs, expTweenMs, expRatio, atLevelCap, typeIconSpots } from './infoBox.js';
import { infoPills, flowPills, pillFill } from './indicators.js';
import { EFFECTS, typeIcon } from './assets.js';
import { outlinedTexture } from '../ui/outlineTexture.js';
import { PILL } from './layout.js';
import Pill from './Pill.js';

/** A dot (two-column boxes show their pills as dots): size and pitch. */
const DOT = 2;
const DOT_PITCH = 3;

/**
 * One battler's info box: name, gender, level, type icons, status badge, HP bar (with HP numbers and the EXP bar
 * on the player's full box) and, for a boss, the HP bar's segment dividers. Beside it on the field side, its
 * pills: Tera (in its type's colour), volatiles (Leech Seed, confusion …), then stat stages (`indicators.js`); a box in two columns shows them as
 * dots inside its edge. The type icons carry a white outline (they read on dark windows). The HP bar (HP as numbers),
 * gender mark, type icons and pills have hover tooltips when the scene passes one. Variants and positions
 * come from `layout.js` / `infoBox.js`. The bars tween like PokeRogue's (`setHp` / `setExp` return Promises).
 */
export default class BattleInfo extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').InfoSpot} spot
   * @param {{theme: object, speed?: number, generation?: number,
   *   tooltip?: import('../ui/Tooltip.js').default|null, caught?: ((battler: object) => boolean)|null}} opts
   *   `caught`: whether to mark this battler as an already caught species
   */
  constructor(scene, spot, { theme, speed = 1, generation = 3, tooltip = null, caught = null }) {
    super(scene, spot.x, spot.y);
    this._spot = spot;
    this._theme = theme;
    this.speed = speed;
    this.generation = generation;
    this._tooltip = tooltip;
    this._isCaught = caught;
    this._lay = infoLayout(spot.variant, spot.side, spot.width, spot.height);
    this._battler = null;
    this._hp = 0;
    this._maxHp = 1;
    this._exp = { ratio: 0 };
    this._role = spot.side === 0 ? 'infoPlayer' : 'infoEnemy';
    this._window = new Window(scene, 0, 0, spot.width, spot.height, { theme, role: this._role, add: false });
    this.add(this._window);
    // The selected fill (under the text and bars), shown while the box bobs.
    this._selected = new Phaser.GameObjects.Graphics(scene).setVisible(false);
    this.add(this._selected);
    this._drawSelected();
    const L = this._lay;
    this._name = addText(scene, L.name.x, L.name.y, '', theme, 'info', { size: L.nameSize, add: false });
    this._gender = addText(scene, 0, L.name.y, '', theme, 'info', { size: L.nameSize, add: false });
    this._level = addText(scene, L.level.x, L.level.y, '', theme, 'info', { size: L.levelSize, add: false }).setOrigin(1, 0);
    this._hpLabel = L.hpLabel ? addText(scene, L.hpLabel.x, L.hpLabel.y, 'HP', theme, 'infoDim', { size: 8, add: false }) : null;
    this._hpText = L.hpText ? addText(scene, L.hpText.x, L.hpText.y, '', theme, 'info', { size: 10, add: false }).setOrigin(1, 0) : null;
    this._bars = new Phaser.GameObjects.Graphics(scene);
    this._badge = new Phaser.GameObjects.Graphics(scene);
    this._badgeText = L.status ? addText(scene, L.status.x + BADGE.padX, 0, '', theme, 'info', { size: 8, add: false }) : null;
    this._placeBadgeText();
    for (const o of [this._bars, this._name, this._gender, this._level, this._hpLabel, this._hpText, this._badge, this._badgeText]) {
      if (o) this.add(o);
    }
    // Hover zones: the HP bar (its outline too) and the gender mark.
    this._hpHit = new Phaser.GameObjects.Zone(scene, L.bar.x - 1, L.bar.y - 1, L.bar.width + 2, L.bar.height + 2)
      .setOrigin(0, 0);
    // HP numbers on hover for the player's own Pokémon only: the games never show an opponent's HP.
    tooltip?.bind(this._hpHit, () => (this._battler && this._spot.side === 0 ? hpTooltip(this._hp, this._maxHp) : null));
    this._genderHit = new Phaser.GameObjects.Zone(scene, 0, L.name.y, 1, 1).setOrigin(0, 0).setVisible(false);
    tooltip?.bind(this._genderHit, () => genderMark(this._battler?.gender, this._battler?.name)?.label ?? null);
    this.add([this._hpHit, this._genderHit]);
    /** The ball of an already caught species, where the status badge goes (made as needed). */
    this._caughtMark = null;
    /** Type icons, by position (made as needed). */
    this._typeIcons = [];
    this._types = [];
    /** The pills beside the box (or the dots inside it), and what they show. */
    this._pillLayer = new Phaser.GameObjects.Container(scene, 0, 0);
    this._dots = new Phaser.GameObjects.Graphics(scene);
    this._dotsHit = new Phaser.GameObjects.Zone(scene, 0, 0, 1, 1).setOrigin(0, 0).setVisible(false);
    tooltip?.bind(this._dotsHit, () => this._pills.map(p => p.tooltip ?? p.label).join('\n') || null);
    this.add([this._pillLayer, this._dots, this._dotsHit]);
    this._pillObjs = [];
    this._more = null;
    this._pills = [];
    this._pillsKey = '';
    this.setDepth(50);
    this.setVisible(false);
    scene.add.existing(this);
  }

  get spot() { return this._spot; }
  get hp() { return this._hp; }
  /** The pills shown (descriptors from `infoPills`). */
  get pills() { return this._pills; }
  /** The types shown. */
  get types() { return this._types; }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    this._drawSelected();
    for (const t of [this._name, this._level, this._hpText, this._badgeText]) if (t) setTextStyle(t, theme, 'info');
    if (this._battler) this._setLevel(this._battler);
    this._placeBadgeText();
    if (this._hpLabel) setTextStyle(this._hpLabel, theme, 'infoDim');
    for (const p of this._pillObjs) p.setTheme(theme);
    this._more?.setTheme(theme);
    this._draw();
    this._layoutPills();
    return this;
  }

  /**
   * Show a battler (a viewState BattlerView) at once.
   *
   * @param {object} b
   */
  setBattler(b) {
    this._battler = b;
    this._name.setText(b.name ?? '');
    const g = genderMark(b.gender, b.name);
    this._gender.setText(g ? g.char : '');
    if (g) this._gender.setColor(g.color);
    this._gender.x = this._name.x + this._name.displayWidth + 1;
    this._genderHit.setPosition(this._gender.x, this._gender.y)
      .setSize(Math.max(1, Math.ceil(this._gender.displayWidth)), Math.max(1, Math.ceil(this._gender.displayHeight)))
      .setVisible(!!g);
    this._setLevel(b);
    this._hp = b.hp;
    this._maxHp = Math.max(1, b.maxHp);
    this._exp.ratio = expRatio(b.exp, b.expLevel, b.expNext);
    this._draw();
    this.setIndicators(b);
    return this;
  }

  /** The level, in the `levelCap` colour for the player's side at the level cap. */
  _setLevel(b) {
    setTextStyle(this._level, this._theme, this._spot.side === 0 && atLevelCap(b) ? 'levelCap' : 'info').setText(`Lv${b.level}`);
  }

  /** Redraw from the battler's current fields (status, level, types, stages, tags …) without tweening. */
  refresh(b = this._battler) {
    if (!b) return this;
    this._battler = b;
    this._setLevel(b);
    this._draw();
    this.setIndicators(b);
    return this;
  }

  /**
   * Bring the type icons and pills up to date with a battler (cheap when nothing changed: the scene calls it after
   * every event).
   *
   * @param {object} [b]
   */
  setIndicators(b = this._battler) {
    if (!b) return this;
    this._setTypes(b.types ?? []);
    this._setPills(infoPills(b, this.generation));
    return this;
  }

  // ─── Type icons ───────────────────────────────────────────────────────────

  _setTypes(types) {
    const spots = typeIconSpots(types, this._lay.types, this._lay.level.x - this._level.displayWidth);
    this._types = spots.map(s => s.type);
    spots.forEach((s, i) => {
      const base = typeIcon(s.type).key;
      let icon = this._typeIcons[i];
      if (!icon) {
        icon = new Phaser.GameObjects.Image(this.scene, 0, 0, '__DEFAULT').setOrigin(0, 0);
        this._tooltip?.bind(icon, () => typeName(this._types[i]));
        this._typeIcons[i] = icon;
        this.add(icon);
      }
      const has = this.scene.textures.exists(base);
      if (has) {
        // The 128 px icons shrink to a few pixels: smooth them rather than drop rows (the outlined copy is smooth).
        this.scene.textures.get(base)?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
        icon.setTexture(outlinedTexture(this.scene, base));
      }
      icon.setPosition(s.x, s.y).setDisplaySize(s.size, s.size).setVisible(has);
    });
    for (const icon of this._typeIcons.slice(spots.length)) icon.setVisible(false);
  }

  // ─── Pills ────────────────────────────────────────────────────────────────

  _setPills(pills) {
    const key = pills.map(p => `${p.key}:${p.label}`).join('|');
    if (key === this._pillsKey) return;
    this._pillsKey = key;
    this._pills = pills;
    this._tooltip?.hideWithin(this);
    this._layoutPills();
  }

  /** Place the pills (or dots) for the current spot's PillSpot. */
  _layoutPills() {
    const spot = this._spot.pills ?? { mode: 'row', dir: 1, x: this._spot.width + 2, rows: 1, maxWidth: 88 };
    const pills = this._pills;
    const dots = spot.mode === 'dots';
    for (const p of this._pillObjs) p.setVisible(false);
    this._more?.setVisible(false);
    this._dots.clear();
    this._dotsHit.setVisible(dots && pills.length > 0);
    if (!pills.length) return;
    if (dots) {
      this._drawDots(spot, pills);
      return;
    }
    while (this._pillObjs.length < pills.length) {
      const p = new Pill(this.scene, { theme: this._theme, tooltip: this._tooltip }).setVisible(false);
      this._pillObjs.push(p);
      this._pillLayer.add(p);
    }
    pills.forEach((d, i) => this._pillObjs[i].set(d));
    if (!this._more) {
      this._more = new Pill(this.scene, { theme: this._theme, tooltip: this._tooltip }).setVisible(false);
      this._pillLayer.add(this._more);
    }
    const moreWidth = (n) => this._more.set({ label: `+${n}`, tone: 'neutral' }).pillWidth;
    const flow = flowPills(pills.map((_, i) => this._pillObjs[i].pillWidth), spot, PILL, moreWidth);
    for (const { index, x, y } of flow.placed) this._pillObjs[index].setPosition(x, y).setVisible(true);
    if (flow.more) {
      const rest = pills.slice(pills.length - flow.more.count);
      this._more.set({ label: `+${flow.more.count}`, tone: 'neutral',
        tooltip: rest.map(p => p.tooltip ?? p.label).join('\n') });
      this._more.setPosition(flow.more.x, flow.more.y).setVisible(true);
    }
  }

  /** Two-column boxes: a column of dots inside the field-side edge, one per pill, its names in one tooltip. */
  _drawDots(spot, pills) {
    const x = spot.dir === 1 ? this._spot.width - DOT - 1 : 1;
    const fit = Math.max(1, Math.floor((this._spot.height - 2) / DOT_PITCH));
    const shown = pills.slice(0, fit);
    shown.forEach((p, i) => {
      this._dots.fillStyle(pillFill(this._theme, p.tone, p.color), 1).fillRect(x, 2 + i * DOT_PITCH, DOT, DOT);
    });
    this._dotsHit.setPosition(x - 1, 1).setSize(DOT + 2, shown.length * DOT_PITCH + 1);
  }

  /**
   * Tween the HP bar.
   *
   * @param {number} to
   * @param {{maxHp?: number, instant?: boolean}} [opts]
   * @returns {Promise<void>}
   */
  setHp(to, { maxHp = this._maxHp, instant = false } = {}) {
    this._maxHp = Math.max(1, maxHp);
    const from = this._hp;
    if (instant || from === to || !this.visible) {
      this._hp = to;
      this._draw();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from, to, duration: hpTweenMs(from, to, this.speed), ease: 'Sine.easeOut',
        onUpdate: (tw) => { this._hp = Math.round(tw.getValue()); this._draw(); },
        onComplete: () => { this._hp = to; this._draw(); resolve(); },
      });
    });
  }

  /**
   * Tween the EXP bar from one total to another within a level (`expLevel` … `expNext`).
   *
   * @returns {Promise<void>}
   */
  setExp(from, to, expLevel, expNext) {
    if (!this._lay.exp) return Promise.resolve();
    const a = expRatio(from, expLevel, expNext);
    const b = expRatio(to, expLevel, expNext);
    // A level-up step starts the new level from the bottom; a gain past the top fills it.
    const start = from >= expNext ? 0 : a;
    if (start === b) {
      this._exp.ratio = b;
      this._draw();
      return Promise.resolve();
    }
    this._exp.ratio = start;
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: this._exp, ratio: b, duration: expTweenMs(start, b, this.speed), ease: 'Sine.easeIn',
        onUpdate: () => this._draw(),
        onComplete: () => { this._draw(); resolve(); },
      });
    });
  }

  /** Fill the EXP bar to the top (the level-up moment). */
  fillExp() {
    if (!this._lay.exp) return Promise.resolve();
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: this._exp, ratio: 1, duration: expTweenMs(this._exp.ratio, 1, this.speed),
        ease: 'Sine.easeIn', onUpdate: () => this._draw(), onComplete: () => { this._draw(); resolve(); } });
    });
  }

  /** Slide in (on send-out). */
  show() {
    this.setVisible(true);
    this.setAlpha(1);
    const dx = this._spot.side === 1 ? -12 : 12;
    this.x = this._spot.x + dx;
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: this, x: this._spot.x, duration: 200 / this.speed, ease: 'Sine.easeOut',
        onComplete: () => resolve() });
    });
  }

  hide() {
    this.setVisible(false);
    this._tooltip?.hideWithin(this);
    return this;
  }

  /**
   * Move to another spot (the boxes close up when a teammate leaves). A shown box slides there; a hidden one jumps.
   *
   * @param {import('./layout.js').InfoSpot} spot
   * @returns {Promise<void>}
   */
  moveTo(spot) {
    if (spot.x === this._spot.x && spot.y === this._spot.y) return Promise.resolve();
    const relayout = spot.pills?.mode !== this._spot.pills?.mode;
    this._spot = spot;
    if (relayout) this._layoutPills();
    const bobbing = !!this._bobTween;
    this._bobTween?.stop();
    this._bobTween = null;
    if (!this.visible) {
      this.setPosition(spot.x, spot.y);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: this, x: spot.x, y: spot.y, duration: 200 / this.speed, ease: 'Sine.easeInOut',
        onComplete: () => {
          if (bobbing) this.bob(true);
          resolve();
        } });
    });
  }

  /**
   * Jump to a spot at once (a new layout, e.g. another FOV), bobbing on if it was.
   *
   * @param {import('./layout.js').InfoSpot} spot
   */
  place(spot) {
    const bobbing = !!this._bobTween;
    const relayout = spot.pills?.mode !== this._spot.pills?.mode;
    this._spot = spot;
    if (relayout) this._layoutPills();
    this.bob(false);
    this.setPosition(spot.x, spot.y);
    if (bobbing) this.bob(true);
    return this;
  }

  /** Bob the box and fill it with the selected colour (the battler is choosing, or is a target). */
  bob(on) {
    this._bobTween?.stop();
    this._bobTween = null;
    this.y = this._spot.y;
    this._selected.setVisible(!!on);
    if (on) this._bobTween = this.scene.tweens.add({ targets: this, y: this._spot.y + 1, duration: 250, yoyo: true, repeat: -1 });
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _drawSelected() {
    const { color, inset, radius } = infoSelectedFill(this._theme, this._role);
    const w = this._spot.width - inset * 2;
    const h = this._spot.height - inset * 2;
    const g = this._selected.clear().fillStyle(color, 1);
    if (radius > 0) g.fillRoundedRect(inset, inset, w, h, radius);
    else g.fillRect(inset, inset, w, h);
  }

  _draw() {
    const b = this._battler;
    const L = this._lay;
    const g = this._bars;
    g.clear();
    if (!b) return;

    drawHpBar(g, L.bar, this._hp / this._maxHp, this._theme, b.boss);
    if (this._hpText) this._hpText.setText(`${Math.max(0, this._hp)}/${this._maxHp}`);
    if (L.exp) drawExpBar(g, L.exp, this._exp.ratio, this._theme);
    if (this._badgeText) drawStatusBadge(this._badge, this._badgeText, L.status, b.status);
    else this._badge.clear();
    this._drawCaught(b);
  }

  /** The caught ball: as in the games it shares the status badge's spot, and the badge has the spot first. */
  _drawCaught(b) {
    const on = !!this._lay.status && !b.status && !!this._isCaught?.(b) && this.scene.textures.exists(EFFECTS.caught.key);
    if (on && !this._caughtMark) {
      const { x, y } = this._lay.status;
      this._caughtMark = new Phaser.GameObjects.Image(this.scene, x, y + 1, EFFECTS.caught.key).setOrigin(0, 0);
      this._tooltip?.bind(this._caughtMark, () => 'Already caught');
      this.add(this._caughtMark);
    }
    this._caughtMark?.setVisible(on);
  }

  /** Centre the status badge's capitals in the badge (it is drawn 1px below `status.y`). */
  _placeBadgeText() {
    if (!this._badgeText) return;
    this._badgeText.y = this._lay.status.y + 1 + capsCentreY(capsInk(this.scene, this._theme, 'info', 8), BADGE.height, -1);
  }

  destroy(fromScene) {
    this._bobTween?.stop();
    super.destroy(fromScene);
  }
}

/** A type's name for its tooltip (`PSYCHIC` → `Psychic`). */
function typeName(type) {
  const s = String(type ?? '').toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : null;
}
