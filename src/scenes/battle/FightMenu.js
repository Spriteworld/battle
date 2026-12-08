import Phaser from 'phaser';
import Menu from '../ui/Menu.js';
import Window from '../ui/Window.js';
import { addText } from '../ui/UiText.js';
import { typeIcon, categoryIcon } from './assets.js';
import { outlinedTexture } from '../ui/outlineTexture.js';
import { moveDetails } from './labels.js';

/**
 * The fight menu: the moves in a 2×2 grid (PokeRogue's 242px window along the bottom) and, to its right, the
 * highlighted move's type, category, PP, power and accuracy. `select(moves)` resolves with a moveIndex or
 * null on cancel. Moves that can't be picked are listed dimmed; CommandFlow says why when one is confirmed.
 */
export default class FightMenu {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').BattleLayout} layout
   * @param {{theme: object, input: object, generation: number}} opts
   */
  constructor(scene, layout, { theme, input, generation }) {
    this.scene = scene;
    this.generation = generation;
    this._theme = theme;
    this._details = [];
    this.menu = new Menu(scene, layout.moves, {
      theme, input, columns: 2, rowHeight: 16, textSize: 11,
      onMove: index => this._showInfo(index),
    });
    this.menu.setVisible(false);

    const r = layout.moveInfo;
    const info = new Phaser.GameObjects.Container(scene, r.x, r.y).setDepth(111).setVisible(false);
    info.add(new Window(scene, 0, 0, r.width, r.height, { theme, role: 'menu', add: false }));
    this._type = new Phaser.GameObjects.Image(scene, 20, 10, '__DEFAULT').setScale(16 / 128);
    this._category = new Phaser.GameObjects.Image(scene, 50, 10, '__DEFAULT').setScale(16 / 256);
    const row = (y, label, labelStyle) => [
      addText(scene, 8, y, label, theme, labelStyle, { size: 8, add: false }),
      addText(scene, r.width - 8, y, '', theme, 'window', { size: 8, add: false }).setOrigin(1, 0),
    ];
    [this._ppLabel, this._pp] = row(18, 'PP', 'window');
    [this._powLabel, this._pow] = row(27, 'POWER', 'windowDim');
    [this._accLabel, this._acc] = row(36, 'ACC', 'windowDim');
    info.add([this._type, this._category, this._ppLabel, this._pp, this._powLabel, this._pow, this._accLabel, this._acc]);
    scene.add.existing(info);
    this.info = info;
  }

  /**
   * @param {object[]} moves commands-request moves
   * @returns {Promise<number|null>} the move's index in `moves`
   */
  async select(moves) {
    this._details = moves.map(m => moveDetails(m, this.generation));
    this.menu.setItems(moves.map((m, i) => ({ label: this._details[i].name, value: i, disabled: !!m.disabled })),
      Math.min(this.menu.index, moves.length - 1));
    this.menu.setVisible(true);
    this.info.setVisible(true);
    this._showInfo(this.menu.index);
    const picked = await this.menu.select();
    return picked ? picked.item.value : null;
  }

  hide() {
    this.menu.hide();
    this.info.setVisible(false);
  }

  /** Follow a new layout (another FOV): the moves window spans the new width, the info pane keeps its size. */
  setLayout(layout) {
    this.menu.setRect(layout.moves);
    this.info.setPosition(layout.moveInfo.x, layout.moveInfo.y);
  }

  _showInfo(index) {
    const d = this._details[index];
    if (!d) return;
    const tex = this.scene.textures;
    const type = typeIcon(d.type).key;
    const cat = categoryIcon(d.category).key;
    this._type.setVisible(tex.exists(type));
    // Outlined like the info boxes' icons (8 texels: about 1 px at this 16 px size).
    if (tex.exists(type)) this._type.setTexture(outlinedTexture(this.scene, type, { radius: 8 }));
    this._category.setVisible(tex.exists(cat));
    if (tex.exists(cat)) this._category.setTexture(cat);
    this._pp.setText(`${d.pp}/${d.maxPp}`);
    const base = this._theme.text.window.color;
    this._pp.setColor(d.ppColor ?? base);
    this._ppLabel.setColor(d.ppColor ?? base);
    this._pow.setText(d.power ? String(d.power) : '---');
    this._acc.setText(d.accuracy ? String(d.accuracy) : '---');
  }

  destroy() {
    this.menu.destroy();
    this.info.destroy();
  }
}
