import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText, setTextStyle, centreTextOn, inkWidth } from '../ui/UiText.js';
import { hpColor, infoSelectedFill } from '../ui/themes.js';
import { genderMark, typeIconSpots, atLevelCap, BADGE } from '../battle/infoBox.js';
import { drawHpBar, drawStatusBadge, drawMarkBadge } from '../battle/unitFrame.js';
import { pokemonIcon, typeIcon } from '../battle/assets.js';
import { cardLayout, LEVEL_SLOT_TEXT } from './partyLayout.js';
import { ensureTexture } from './textureLoader.js';
import { cardRole, CARD_BALL, CARD_BALL_OPEN } from './partyArt.js';

/** The shiny ★'s colour (the detail pane's and the summary's too). */
export const SHINY_STAR_COLOR = '#f8d030';

/**
 * One party card: the player's unit frame (the battle's info window, name, gender, level, type icons, HP bar and
 * numbers, status badge, drawn by the same `unitFrame.js` code as `BattleInfo`) with the Pokémon's icon on the
 * left, drawn a little larger than its box (`ICON_ART_SCALE`) at a whole number of canvas pixels per icon pixel
 * (`iconScale`); a shiny Pokémon shows its shiny icon and a ★ in the card's
 * top-left corner. The cursor card takes the info box's selected fill (as a choosing battler's box does); the card a swap
 * started from is outlined; a card the screen can't pick is dimmed. A view's `note` ('ABLE', 'NOT ABLE') takes the HP
 * bar row's place, as the Gen 3 party screen shows a TM's compatibility; its `mark` ('EVOLVE') is a badge under the
 * status badge that leaves the HP there. Each row's texts, icons and bar share a centre
 * line (`cardLayout`'s `head` and `barRow`); the level is left-aligned in a slot wide enough for Lv100, so the type
 * icons beside it don't move with the level's digits. At the level cap the level has the
 * theme's `levelCap` colour.
 *
 * With a theme that has card windows (partyArt.js `cardTheme`) it is FireRed's slot: the panel in its state's colours
 * (the cursor's, fainted, switching) in place of the fill and outline, the ball behind the icon (open on the cursor's
 * card), and the HP bar's own picture.
 */
/**
 * The icon's scale (logical units per icon pixel): a whole number of canvas pixels per icon pixel, so the pixel art
 * stays even under the camera zoom (a 68×56 icon at 2.35 canvas px per pixel draws some pixels 2 wide and some 3).
 * The whole number is the one nearest `art` (the drawn size of the icon's longer side, logical units), and no more
 * than lets the icon fit the card's height; at least 1.
 *
 * @param {{width?: number, height?: number}|undefined} src the icon image
 * @param {number} art target drawn size, logical units
 * @param {number} cardHeight logical units
 * @param {number} canvasScale canvas pixels per logical unit
 * @returns {number}
 */
export function iconScale(src, art, cardHeight, canvasScale) {
  const w = src?.width || art;
  const h = src?.height || art;
  const k = canvasScale > 0 ? canvasScale : 1;
  const near = Math.round((art * k) / Math.max(w, h));
  const fits = Math.floor((cardHeight * k) / h);
  return Math.max(1, Math.min(near, fits)) / k;
}

export default class MonCard extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {{theme: object, basePath?: string}} opts
   */
  constructor(scene, rect, { theme, basePath = '/' }) {
    super(scene, rect.x, rect.y);
    this._theme = theme;
    this._basePath = basePath;
    this._w = rect.width;
    this._h = rect.height;
    this._lay = cardLayout(rect.width, rect.height);
    this._mon = null;
    this._state = { selected: false, swapFrom: false };
    const L = this._lay;
    this._window = new Window(scene, 0, 0, this._w, this._h, { theme, role: 'infoPlayer', add: false });
    this._fill = new Phaser.GameObjects.Graphics(scene);
    // The ball's drawn part is 20 px in the top left of its picture.
    this._ball = new Phaser.GameObjects.Image(scene, L.icon.x, L.icon.y, '__DEFAULT').setOrigin(12 / 32, 12 / 32).setVisible(false);
    this._hpBar = new Window(scene, L.bar.x - 15, Math.round(L.barRow - 1.5) - 2, L.bar.width + 17, 7, { theme, role: 'hpBar', add: false });
    this._icon = new Phaser.GameObjects.Image(scene, L.icon.x, L.icon.y, '__DEFAULT').setVisible(false);
    this._shiny = addText(scene, L.shiny.x, L.shiny.y, '★', theme, 'info', { size: L.shiny.size, add: false })
      .setColor(SHINY_STAR_COLOR).setVisible(false);
    this._name = addText(scene, L.name.x, 0, '', theme, 'info', { size: L.nameSize, add: false });
    this._gender = addText(scene, 0, 0, '', theme, 'info', { size: L.nameSize, add: false });
    this._level = addText(scene, L.level.right, 0, '', theme, 'info', { size: L.levelSize, add: false });
    this._hpLabel = addText(scene, L.hpLabel.x, 0, 'HP', theme, 'infoDim', { size: 8, add: false });
    this._hpText = L.hpText ? addText(scene, L.hpText.x, L.hpText.y, '', theme, 'info', { size: 9, add: false }).setOrigin(1, 0) : null;
    this._bars = new Phaser.GameObjects.Graphics(scene);
    this._badge = new Phaser.GameObjects.Graphics(scene);
    this._badgeText = addText(scene, L.status.x + BADGE.padX, 0, '', theme, 'info', { size: 8, add: false });
    this._mark = new Phaser.GameObjects.Graphics(scene);
    this._markText = L.mark ? addText(scene, L.mark.x + BADGE.padX, 0, '', theme, 'info', { size: 8, add: false }) : null;
    this._note = addText(scene, L.bar.x + L.bar.width, 0, '', theme, 'info', { size: 9, add: false }).setOrigin(1, 0);
    this._outline = new Phaser.GameObjects.Graphics(scene);
    this._typeIcons = [];
    this.add([this._window, this._fill, this._ball, this._icon, this._shiny, this._name, this._gender, this._level, this._hpLabel,
      this._hpBar, this._bars, this._badge, this._badgeText, this._mark, this._note, this._outline]);
    if (this._markText) this.add(this._markText);
    if (this._hpText) this.add(this._hpText);
    this._placeText();
  }

  /** The mon view shown (null: an empty slot, drawn as nothing). */
  get mon() { return this._mon; }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    this._hpBar.setTheme(theme);
    for (const t of [this._name, this._level, this._hpText, this._badgeText, this._markText, this._note]) if (t) setTextStyle(t, theme, 'info');
    setTextStyle(this._shiny, theme, 'info');
    this._shiny.setColor(SHINY_STAR_COLOR);
    setTextStyle(this._hpLabel, theme, 'infoDim');
    this._placeText();
    this._draw();
    return this;
  }

  /**
   * Show a mon view (null hides the card).
   *
   * @param {import('./monView.js').MonView|null} mon
   * @param {{selected?: boolean, swapFrom?: boolean}} [state]
   */
  setMon(mon, { selected = false, swapFrom = false } = {}) {
    this._mon = mon;
    this._state = { selected, swapFrom };
    this.setVisible(!!mon);
    if (mon) this._draw();
    return this;
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _draw() {
    const mon = this._mon;
    if (!mon) return;
    const L = this._lay;
    const theme = this._theme;
    this.setAlpha(mon.selectable === false ? 0.6 : 1);

    this._fill.clear();
    const art = !!theme.windows.card;
    this._window.setRole(art ? cardRole({ ...this._state, fainted: !mon.egg && mon.hp <= 0 }) : 'infoPlayer');
    this._setBall(art);
    if (this._state.selected && !art) {
      const { color, inset, radius } = infoSelectedFill(theme, 'infoPlayer');
      const w = this._w - inset * 2;
      const h = this._h - inset * 2;
      this._fill.fillStyle(color, 1);
      if (radius > 0) this._fill.fillRoundedRect(inset, inset, w, h, radius);
      else this._fill.fillRect(inset, inset, w, h);
    }
    this._outline.clear();
    if (this._state.swapFrom && !art) {
      this._outline.lineStyle(1, theme.colors.exp, 1).strokeRect(1.5, 1.5, this._w - 3, this._h - 3);
    }

    this._name.setText(mon.name ?? '');
    const g = genderMark(mon.gender, mon.name);
    this._gender.setText(g ? g.char : '');
    // FireRed's lighter ♂ ♀ on its blue card.
    if (g) this._gender.setColor(theme.gender?.[g.char] ?? g.color);
    this._gender.x = this._name.x + this._name.displayWidth + 1;
    if (g) centreTextOn(this._gender, L.head, { scene: this.scene, theme, style: 'info', size: L.nameSize });
    setTextStyle(this._level, theme, atLevelCap(mon) ? 'levelCap' : 'info').setText(mon.egg ? '' : `Lv${mon.level}`);
    this._shiny.setVisible(!!mon.shiny);

    this._bars.clear();
    const note = mon.note ?? null;
    this._note.setText(note ?? '').setVisible(!!note);
    // An egg has no HP row either.
    const noHp = !!note || !!mon.egg;
    // The bar's picture has its own HP label.
    this._hpLabel.setVisible(!noHp && !art);
    this._hpBar.setVisible(!noHp && art);
    if (this._hpText) this._hpText.setText(noHp ? '' : `${Math.max(0, mon.hp)}/${mon.maxHp}`);
    if (noHp) {
      this._badge.clear();
      this._badgeText.setText('');
    } else {
      const ratio = mon.maxHp ? mon.hp / mon.maxHp : 0;
      if (art) this._fillHpBar(ratio);
      else drawHpBar(this._bars, L.bar, ratio, theme);
      drawStatusBadge(this._badge, this._badgeText, L.status, mon.hp <= 0 ? 'FAINT' : mon.status);
    }
    if (this._markText) drawMarkBadge(this._mark, this._markText, L.mark, noHp ? null : mon.mark);

    this._setTypes(mon.types ?? []);
    this._setIcon(mon);
  }

  /** The HP in FireRed's bar: three pixels high, its top one darker. */
  _fillHpBar(ratio) {
    const { bar, barRow } = this._lay;
    // Never empty while there is HP left.
    const width = ratio > 0 ? Math.max(1, Math.round(bar.width * Math.min(1, ratio))) : 0;
    if (!width) return;
    const y = Math.round(barRow - 1.5);
    this._bars.fillStyle(hpColor(this._theme, ratio), 1).fillRect(bar.x, y, width, 3);
    this._bars.fillStyle(0x000000, 0.2).fillRect(bar.x, y, width, 1);
  }

  /** The ball behind the icon, open on the cursor's card. */
  _setBall(on) {
    this._ball.setVisible(on);
    if (on) this._ball.setTexture((this._state.selected ? CARD_BALL_OPEN : CARD_BALL).key);
  }

  _setIcon(mon) {
    const tex = pokemonIcon(mon.species, { shiny: !!mon.shiny, gender: mon.gender, forme: mon.forme });
    this._iconKey = tex.key;
    const show = () => {
      // A late load for an icon the card no longer shows (another mon, or the same one now shiny or not) is dropped.
      if (!this.scene || this._mon !== mon || this._iconKey !== tex.key) return;
      this._icon.setTexture(tex.key).setVisible(true);
      const src = this.scene.textures.get(tex.key)?.getSourceImage?.();
      this._icon.setScale(iconScale(src, this._lay.icon.art, this._h, this._canvasScale()));
    };
    this._icon.setVisible(false);
    if (ensureTexture(this.scene, tex, { basePath: this._basePath, done: show })) show();
  }

  /** Canvas pixels per logical unit at this card: the camera's zoom times the containers' scale. */
  _canvasScale() {
    const m = this.getWorldTransformMatrix?.();
    const own = m ? Math.hypot(m.a, m.b) : 1;
    const zoom = this.scene?.cameras?.main?.zoom ?? 1;
    return (own > 0 ? own : 1) * (zoom > 0 ? zoom : 1);
  }

  _setTypes(types) {
    const L = this._lay;
    const spots = typeIconSpots(types, L.types, this._level.x);
    spots.forEach((s, i) => {
      let icon = this._typeIcons[i];
      if (!icon) {
        icon = new Phaser.GameObjects.Image(this.scene, 0, 0, '__DEFAULT').setOrigin(0, 0);
        this._typeIcons[i] = icon;
        this.add(icon);
      }
      const key = typeIcon(s.type).key;
      const has = this.scene.textures.exists(key);
      if (has) {
        icon.setTexture(outlinedTexture(this.scene, key));
        this.scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
      }
      placeIconOnInk(icon, key, s.x, s.y, s.size).setVisible(has);
    });
    for (const icon of this._typeIcons.slice(spots.length)) icon.setVisible(false);
  }

  /**
   * The texts' rows (the theme's font sets where its glyphs sit) and the level slot: the level text starts where
   * `LEVEL_SLOT_TEXT` would, right-aligned, end at `level.right`.
   */
  _placeText() {
    const L = this._lay;
    const at = (style, size) => ({ scene: this.scene, theme: this._theme, style, size });
    centreTextOn(this._name, L.head, at('info', L.nameSize));
    centreTextOn(this._level, L.head, at('info', L.levelSize));
    centreTextOn(this._hpLabel, L.barRow, at('infoDim', 8));
    centreTextOn(this._note, L.barRow, at('info', 9));
    const shown = this._level.text;
    this._level.setText(LEVEL_SLOT_TEXT);
    this._level.x = L.level.right - inkWidth(this._level);
    this._level.setText(shown);
    centreTextOn(this._badgeText, L.status.y + 1 + BADGE.height / 2, at('info', 8));
    if (this._markText) centreTextOn(this._markText, L.mark.y + 1 + BADGE.height / 2, at('info', 8));
  }
}
