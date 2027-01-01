import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { addText, setTextStyle } from '../ui/UiText.js';
import { ensureTexture } from '../party/textureLoader.js';
import { iconScale } from '../party/MonCard.js';
import { pokemonIcon } from './assets.js';

const WIDTH = 104;
const ROW = 13;
const BANNER = Object.freeze({ width: 128, height: 32, icon: 24 });
/** Above the info boxes (50), the ability bar (55) and the message box; under the party screen. */
const DEPTH = 112;

/** The stats of a level-up in the order the box lists them (pokefirered `DrawLevelUpWindowPg1`); Gen 1 has one Special. */
const STATS = Object.freeze([
  ['hp', 'MAX. HP'], ['attack', 'ATTACK'], ['defense', 'DEFENSE'], ['special', 'SPECIAL'],
  ['spAttack', 'SP. ATK'], ['spDefense', 'SP. DEF'], ['speed', 'SPEED'],
]);

/**
 * The box's two pages: how much each stat rose, then the new stats.
 *
 * @param {Record<string, number>} oldStats
 * @param {Record<string, number>} stats
 * @returns {{label: string, gain: string, total: string}[]}
 */
export function levelUpRows(oldStats, stats) {
  const special = stats.special != null;
  return STATS.filter(([key]) => stats[key] != null && !(special && (key === 'spAttack' || key === 'spDefense')))
    .map(([key, label]) => {
      const gain = stats[key] - (oldStats[key] ?? stats[key]);
      return { label, gain: gain < 0 ? String(gain) : `+${gain}`, total: String(stats[key]) };
    });
}

/**
 * The level-up box (pokefirered `Cmd_drawlvlupbox`): what each stat gained, then on confirm the new stats, then it
 * closes. A party member that isn't on the field gets a banner first, with its icon, name and level.
 */
export default class LevelUpBox {
  /**
   * @param {Phaser.Scene} scene
   * @param {{width: number, bottom: number}} spot the screen's width and the top of the bottom row
   * @param {{theme: object, input: object, basePath?: string, speed?: number, onPage?: () => void}} opts `onPage`: a
   *   press turned the page or closed the box (its sound)
   */
  constructor(scene, spot, { theme, input, basePath = '/', speed = 1, onPage = null }) {
    this.scene = scene;
    this._spot = spot;
    this._theme = theme;
    this._input = input;
    this._basePath = basePath;
    this._speed = speed;
    this._onPage = onPage;
    this._box = null;
    this._banner = null;
  }

  /** Whether it is on screen. */
  get visible() { return !!this._box || !!this._banner; }

  /**
   * Show a level-up and wait for the player to page through it.
   *
   * @param {{oldStats: object, stats: object, member?: object|null, level?: number, autoAdvance?: number|null}} opts
   *   `member`: the party member to name in the banner (left out for one on the field); `autoAdvance`: ms after which
   *   a page turns by itself
   * @returns {Promise<void>}
   */
  async show({ oldStats, stats, member = null, level = member?.level, autoAdvance = null }) {
    if (member) await this._showBanner(member, level);
    const rows = levelUpRows(oldStats, stats);
    this._drawBox(rows, 'gain');
    await this._press(autoAdvance);
    this._rows.forEach(([, value], i) => value.setText(rows[i].total));
    await this._press(autoAdvance);
    this._box.destroy();
    this._box = null;
    if (this._banner) {
      await this._slide(this._banner, this._spot.width);
      this._banner?.destroy();
      this._banner = null;
    }
  }

  _drawBox(rows, field) {
    const box = new Window(this.scene, 0, 0, WIDTH, 40, { theme: this._theme, role: 'menu' });
    const chrome = 40 - box.inner.height;
    box.resize(WIDTH, rows.length * ROW + chrome);
    const { x, y, width } = box.inner;
    this._rows = rows.map((row, i) => [
      addText(this.scene, x + 2, y + i * ROW + 1, row.label, this._theme, 'window', { size: 10, add: false }),
      addText(this.scene, x + width - 2, y + i * ROW + 1, row[field], this._theme, 'window', { size: 10, add: false }).setOrigin(1, 0),
    ]);
    box.add(this._rows.flat());
    this._box = box.setDepth(DEPTH);
    this._place();
  }

  async _showBanner(member, level) {
    const { width, height, icon } = BANNER;
    const banner = new Window(this.scene, this._spot.width, 0, width, height, { theme: this._theme, role: 'menu' });
    const sex = { MALE: ' ♂', FEMALE: ' ♀' }[String(member.gender ?? '').toUpperCase()] ?? '';
    this._bannerTexts = [
      addText(this.scene, 38, 5, member.name ?? '', this._theme, 'window', { size: 10, add: false }),
      addText(this.scene, 38, 17, `Lv. ${level}${sex}`, this._theme, 'window', { size: 9, add: false }),
    ];
    const image = new Phaser.GameObjects.Image(this.scene, 21, height / 2, '__DEFAULT').setVisible(false);
    banner.add([image, ...this._bannerTexts]);
    this._banner = banner.setDepth(DEPTH);
    this._place();
    banner.x = this._spot.width;

    const tex = pokemonIcon(member.species, { shiny: !!member.shiny, gender: member.gender, forme: member.forme });
    const draw = () => {
      if (this._banner !== banner) return; // it closed before the icon loaded
      const src = this.scene.textures.get(tex.key)?.getSourceImage?.();
      image.setTexture(tex.key).setVisible(true)
        .setScale(iconScale(src, icon, height, this.scene.cameras?.main?.zoom ?? 1));
    };
    if (ensureTexture(this.scene, tex, { basePath: this._basePath, done: draw })) draw();
    await this._slide(banner, this._spot.width - width);
  }

  _slide(target, x) {
    return new Promise((resolve) => {
      this.scene.tweens.add({ targets: target, x, duration: Math.round(200 / this._speed), ease: 'Sine.easeOut', onComplete: resolve });
    });
  }

  /** Wait for confirm or cancel, a click, or `autoAdvance` ms. */
  _press(autoAdvance) {
    return new Promise((resolve) => {
      let remove = null;
      let timer = null;
      let handler = null;
      const onPointer = () => { if (this._input.isActive(handler)) handler('confirm'); };
      const finish = () => {
        remove();
        timer?.remove(false);
        this.scene.input?.off?.('pointerdown', onPointer);
        resolve();
      };
      handler = (action) => {
        if (action !== 'confirm' && action !== 'cancel') return;
        this._onPage?.();
        finish();
      };
      remove = this._input.push(handler);
      this.scene.input?.on?.('pointerdown', onPointer);
      if (autoAdvance != null) timer = this.scene.time.delayedCall(autoAdvance, finish);
    });
  }

  /** Move to another screen size (a new FOV). */
  setSpot(spot) {
    this._spot = spot;
    this._place();
  }

  /** The box in the bottom right corner over the message box, the banner above it. */
  _place() {
    const { width, bottom } = this._spot;
    const top = bottom - (this._box?.windowHeight ?? 0);
    this._box?.setPosition(width - WIDTH, top);
    // The tallest box is six rows; the banner keeps its place before the box is there.
    this._banner?.setPosition(width - BANNER.width, Math.max(0, bottom - (this._box?.windowHeight ?? 6 * ROW + 16) - BANNER.height - 2));
  }

  setTheme(theme) {
    this._theme = theme;
    this._box?.setTheme(theme);
    this._banner?.setTheme(theme);
    if (this._box) for (const text of this._rows.flat()) setTextStyle(text, theme, 'window');
    if (this._banner) for (const text of this._bannerTexts) setTextStyle(text, theme, 'window');
  }
}
