import Phaser from 'phaser';
import { BARRIERS, BATTLER_BARRIERS, sideRect, battlerRect, barrierPanels, spikePoints } from './fieldFx.js';
import { ensureFxTextures } from './WeatherView.js';

/** How long a screen takes to go up or down, and one sweep of its sheen (ms at speed 1). */
const FADE_MS = 300;
const SHEEN_MS = 2400;

/**
 * Side conditions and screens on the field itself: Light Screen and Reflect as translucent panels in front of
 * their side's Pokémon (shimmering, with a sheen sweeping across), Safeguard as a glow at their feet, Mist as a
 * drifting haze, Spikes on the ground, and Gen 1's per-Pokémon screens and Mist around that one Pokémon.
 * `sync(view)` diffs against what is drawn, so the scene calls it after every event; new effects fade in and
 * ended ones fade out.
 *
 * ```js
 * const fx = new SideEffectsView(scene, layout, { theme });
 * fx.sync(view);   // view.sideConditions, view.battlers[*].tags
 * ```
 */
export default class SideEffectsView {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} layout a `battleLayout`
   * @param {{theme: object, speed?: number}} opts
   */
  constructor(scene, layout, { theme, speed = 1 }) {
    this.scene = scene;
    this.layout = layout;
    this.theme = theme;
    this.speed = speed;
    /** Drawn effects by id (`side:1:REFLECT`, `battler:2:LIGHT_SCREEN`, `side:0:SPIKES`). */
    this.effects = new Map();
    ensureFxTextures(scene);
  }

  /**
   * Draw what the view says is up, and take down what ended.
   *
   * @param {object} view a viewState BattleView
   */
  sync(view) {
    const want = this._wanted(view);
    for (const [id, fx] of this.effects) {
      if (!want.has(id)) this._remove(id, fx);
    }
    for (const [id, desc] of want) {
      const fx = this.effects.get(id);
      if (!fx) this._add(id, desc, { fade: true });
      else if (desc.layers !== fx.desc.layers || desc.panelIndex !== fx.desc.panelIndex) this._redraw(fx, desc);
    }
    return this;
  }

  /** Redraw everything for a new layout (another FOV). */
  setLayout(layout) {
    this.layout = layout;
    for (const fx of this.effects.values()) this._redraw(fx, fx.desc);
    return this;
  }

  setTheme(theme) {
    this.theme = theme;
    for (const fx of this.effects.values()) this._redraw(fx, fx.desc);
    return this;
  }

  /** Every effect id drawn, for tests and tools. */
  get ids() { return [...this.effects.keys()]; }

  destroy() {
    for (const fx of this.effects.values()) this._dispose(fx);
    this.effects.clear();
  }

  // ─── What to draw ─────────────────────────────────────────────────────────

  _wanted(view) {
    const want = new Map();
    for (const side of [0, 1]) {
      const conds = view.sideConditions?.[side] ?? {};
      const screens = BARRIERS.filter(k => conds[k]);
      screens.forEach((key, panelIndex) => want.set(`side:${side}:${key}`,
        { kind: 'barrier', side, key, panelIndex, keys: screens }));
      if (conds.SAFEGUARD) want.set(`side:${side}:SAFEGUARD`, { kind: 'safeguard', side, key: 'SAFEGUARD' });
      if (conds.MIST) want.set(`side:${side}:MIST`, { kind: 'mist', side, key: 'MIST' });
      if (conds.SPIKES) want.set(`side:${side}:SPIKES`, { kind: 'spikes', side, key: 'SPIKES', layers: conds.SPIKES.layers ?? 1 });
    }
    for (const b of Object.values(view.battlers ?? {})) {
      if (!b.active) continue;
      for (const tag of b.tags ?? []) {
        const key = BATTLER_BARRIERS[tag];
        if (!key) continue;
        const kind = key === 'MIST' ? 'mist' : 'barrier';
        want.set(`battler:${b.battlerIndex}:${key}`, { kind, battlerIndex: b.battlerIndex, side: b.side, key,
          panelIndex: 0, keys: [key] });
      }
    }
    return want;
  }

  /** The box an effect covers: its side's, or its one Pokémon's. */
  _rect(desc) {
    if (desc.battlerIndex != null) {
      const spot = this.layout.battlers[desc.battlerIndex];
      return spot ? battlerRect(spot) : null;
    }
    return sideRect(this.layout, desc.side);
  }

  /** Draw depth: just in front of the side's Pokémon (the enemy's behind the player's). */
  _depth(side) {
    const depths = Object.values(this.layout.battlers).filter(b => b.side === side).map(b => b.depth);
    return (depths.length ? Math.max(...depths) : 10) + 0.5;
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _add(id, desc, { fade }) {
    const fx = { desc, root: null, tweens: [] };
    this.effects.set(id, fx);
    this._build(fx);
    if (fade && fx.root) {
      fx.root.setAlpha(0);
      this.scene.tweens.add({ targets: fx.root, alpha: 1, duration: FADE_MS / this.speed });
    }
  }

  _remove(id, fx) {
    this.effects.delete(id);
    const { root, tweens } = fx;
    if (!root) return;
    fx.emitter?.stop();
    this.scene.tweens.add({ targets: root, alpha: 0, duration: (FADE_MS * 2) / this.speed,
      onComplete: () => {
        for (const t of tweens) t.stop?.();
        root.destroy();
      } });
  }

  _redraw(fx, desc) {
    this._dispose(fx);
    fx.desc = desc;
    this._build(fx);
  }

  _dispose(fx) {
    for (const t of fx.tweens) t.stop?.();
    fx.root?.destroy();
    fx.root = null;
    fx.tweens = [];
    fx.emitter = null;
  }

  /** Each effect draws into its own container (its depth; faded as one). */
  _build(fx) {
    const { desc } = fx;
    const rect = this._rect(desc);
    if (!rect) return;
    const color = this.theme.indicators.screen[desc.key] ?? 0xffffff;
    const front = this._depth(desc.side);
    const depth = { barrier: front + desc.panelIndex * 0.01, safeguard: front - 0.4, mist: front, spikes: 2 }[desc.kind];
    fx.root = this.scene.add.container(0, 0).setDepth(depth);
    if (desc.kind === 'barrier') this._barrier(fx, rect, color);
    else if (desc.kind === 'safeguard') this._safeguard(fx, rect, color);
    else if (desc.kind === 'mist') this._mist(fx, rect);
    else if (desc.kind === 'spikes') this._spikes(fx, rect, color);
  }

  /** A Graphics in the effect's container. */
  _gfx(fx) {
    const g = new Phaser.GameObjects.Graphics(this.scene);
    fx.root.add(g);
    return g;
  }

  /** A screen: a tinted panel with bright edges and faint scan lines, shimmering, a sheen sweeping across it. */
  _barrier(fx, rect, color) {
    const { desc } = fx;
    const panel = barrierPanels(rect, desc.keys, desc.side)[desc.panelIndex] ?? { ...rect };
    const g = this._gfx(fx);
    g.fillStyle(color, 0.16).fillRoundedRect(panel.x, panel.y, panel.width, panel.height, 3);
    for (let y = panel.y + 3; y < panel.y + panel.height - 2; y += 4) g.fillStyle(color, 0.08).fillRect(panel.x + 2, y, panel.width - 4, 1);
    g.lineStyle(1, color, 0.85).strokeRoundedRect(panel.x, panel.y, panel.width, panel.height, 3);
    g.fillStyle(0xffffff, 0.5).fillRect(panel.x + 3, panel.y + 1, panel.width - 6, 1);
    g.setAlpha(0.9);
    fx.tweens.push(this.scene.tweens.add({ targets: g, alpha: 0.65, duration: 900, yoyo: true, repeat: -1,
      ease: 'Sine.easeInOut' }));
    // The sheen: a slanted bright band crossing the panel, then a pause.
    const sheen = this._gfx(fx);
    const pos = { t: 0 };
    const draw = () => {
      sheen.clear();
      const x = panel.x + pos.t * (panel.width + panel.height * 0.5) - panel.height * 0.5;
      const pts = [{ x, y: panel.y + panel.height }, { x: x + 4, y: panel.y + panel.height },
        { x: x + 4 + panel.height * 0.5, y: panel.y }, { x: x + panel.height * 0.5, y: panel.y }]
        .map(p => ({ x: Math.max(panel.x + 1, Math.min(panel.x + panel.width - 1, p.x)), y: p.y }));
      sheen.fillStyle(0xffffff, 0.22).fillPoints(pts, true);
    };
    draw();
    fx.tweens.push(this.scene.tweens.add({ targets: pos, t: 1, duration: SHEEN_MS * 0.4, repeatDelay: SHEEN_MS * 0.6,
      repeat: -1, delay: desc.panelIndex * 400, onUpdate: draw }));
  }

  /** Safeguard: a soft glow at the side's feet, breathing. */
  _safeguard(fx, rect, color) {
    const g = this._gfx(fx);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height - 3;
    for (const [k, a] of [[1, 0.12], [0.75, 0.16], [0.5, 0.22]]) g.fillStyle(color, a).fillEllipse(cx, cy, rect.width * k, 14 * k);
    g.lineStyle(1, color, 0.6).strokeRoundedRect(rect.x + 2, rect.y + 2, rect.width - 4, rect.height - 4, 4);
    g.setAlpha(0.8);
    fx.tweens.push(this.scene.tweens.add({ targets: g, alpha: 0.45, duration: 1200, yoyo: true, repeat: -1,
      ease: 'Sine.easeInOut' }));
  }

  /** Mist: a slow haze drifting around the side (or the one Pokémon). */
  _mist(fx, rect) {
    if (!this.scene.add.particles || !this.scene.textures.exists('fx-mist')) return;
    const e = this.scene.add.particles(0, 0, 'fx-mist', {
      x: { min: rect.x, max: rect.x + rect.width }, y: { min: rect.y + rect.height * 0.3, max: rect.y + rect.height },
      speedX: { min: -6, max: 6 }, speedY: { min: -8, max: -2 }, lifespan: 2400, frequency: 160, quantity: 1,
      alpha: { start: 0.5, end: 0 }, scale: { min: 1, max: 2.2 },
    });
    fx.emitter = e;
    fx.root.add(e);
  }

  /** Spikes: little grey cones on the ground, three a layer. */
  _spikes(fx, rect, color) {
    const g = this._gfx(fx);
    const maxY = this.layout.bottomY - 2;
    for (const s of spikePoints(rect, fx.desc.layers, maxY)) {
      const h = s.size;
      g.fillStyle(0x303038, 1).fillTriangle(s.x - h / 2 - 1, s.y + 1, s.x + h / 2 + 1, s.y + 1, s.x, s.y - h - 1);
      g.fillStyle(color, 1).fillTriangle(s.x - h / 2, s.y, s.x + h / 2, s.y, s.x, s.y - h);
      g.fillStyle(0xffffff, 0.8).fillRect(s.x, s.y - h + 1, 1, 1);
    }
  }
}
