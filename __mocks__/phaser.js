/**
 * Jest stub for 'phaser': only scene-layer code imports it; the engine never does. The scene systems a test needs
 * (add, tweens, time …) come from `src/scenes/testing/fakeScene.testUtil.js`.
 */

class EventEmitter {
  constructor() { this._handlers = {}; }

  on(event, fn, ctx) {
    (this._handlers[event] ||= []).push({ fn, ctx, once: false });
    return this;
  }

  once(event, fn, ctx) {
    (this._handlers[event] ||= []).push({ fn, ctx, once: true });
    return this;
  }

  off(event, fn, ctx) {
    if (!this._handlers[event]) return this;
    this._handlers[event] = this._handlers[event].filter(
      h => !(h.fn === fn && (ctx === undefined || h.ctx === ctx))
    );
    return this;
  }

  listenerCount(event) { return (this._handlers[event] || []).length; }

  emit(event, ...args) {
    const handlers = [...(this._handlers[event] || [])];
    this._handlers[event] = (this._handlers[event] || []).filter(h => !h.once);
    for (const h of handlers) h.fn.call(h.ctx, ...args);
    return this;
  }
}

/** Phaser.Data.DataManager: `set` emits `changedata-<key>` (parent, value, previous) on its events. */
class DataManager {
  constructor() {
    this.list = {};
    this.events = new EventEmitter();
  }

  get(key) { return this.list[key]; }

  set(key, value) {
    const previous = this.list[key];
    this.list[key] = value;
    this.events.emit(previous === undefined ? `setdata-${key}` : `changedata-${key}`, this, value, previous);
    return this;
  }
}

class Scene {
  constructor(config) {
    this.sys = { settings: { key: typeof config === 'string' ? config : config?.key } };
    this.events = new EventEmitter();
    this.registry = new DataManager();
  }
}

// ─── Game objects ───────────────────────────────────────────────────────────
// Stand-ins that keep the state a test asserts on (position, visibility, text, texture, tint, children, drawing
// calls) and never render. Every setter chains, as Phaser's do.

class GameObject extends EventEmitter {
  constructor(scene, x = 0, y = 0) {
    super();
    this.scene = scene;
    // Phaser's own field: a subclass defining a getter-only `name` throws here, as it does in the browser.
    this.name = '';
    this.x = x;
    this.y = y;
    this.visible = true;
    this.alpha = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.depth = 0;
    this.angle = 0;
    this.originX = 0.5;
    this.originY = 0.5;
    this.width = 0;
    this.height = 0;
    this.tint = null;
    this.tintFill = false;
    this.active = true;
    this.destroyed = false;
    this.parentContainer = null;
    this._data = {};
  }

  get scale() { return (this.scaleX + this.scaleY) / 2; }
  set scale(v) { this.scaleX = v; this.scaleY = v; }
  get displayWidth() { return this.width * this.scaleX; }
  get displayHeight() { return this.height * this.scaleY; }

  setName(name) { this.name = name; return this; }
  setPosition(x = 0, y = x) { this.x = x; this.y = y; return this; }
  setX(x) { this.x = x; return this; }
  setY(y) { this.y = y; return this; }
  setVisible(v) { this.visible = !!v; return this; }
  setAlpha(a = 1) { this.alpha = a; return this; }
  setScale(x = 1, y = x) { this.scaleX = x; this.scaleY = y; return this; }
  setDepth(d) { this.depth = d; return this; }
  setAngle(a) { this.angle = a; return this; }
  setFlipX(v) { this.flipX = v; return this; }

  setBlendMode(mode) { this.blendMode = mode; return this; }
  setOrigin(x = 0.5, y = x) { this.originX = x; this.originY = y; return this; }
  setSize(w, h) { this.width = w; this.height = h; return this; }
  setDisplaySize(w, h) { this.width = w; this.height = h; this.scaleX = 1; this.scaleY = 1; return this; }
  setScrollFactor() { return this; }
  setInteractive(config) { this.input = { enabled: true, config }; return this; }
  disableInteractive() { if (this.input) this.input.enabled = false; return this; }
  removeInteractive() { this.input = null; return this; }
  setTint(color) { this.tint = color; this.tintFill = false; return this; }
  setTintFill(color) { this.tint = color; this.tintFill = true; return this; }
  clearTint() { this.tint = null; this.tintFill = false; return this; }
  setTexture(key, frame) { this.texture = { key }; if (frame !== undefined) this.frame = { name: frame }; return this; }
  setFrame(frame) { this.frame = { name: frame }; return this; }
  getWorldTransformMatrix() {
    const up = this.parentContainer?.getWorldTransformMatrix() ?? { tx: 0, ty: 0, scaleX: 1, scaleY: 1 };
    return {
      tx: up.tx + (this.x ?? 0) * up.scaleX, ty: up.ty + (this.y ?? 0) * up.scaleY,
      scaleX: up.scaleX * (this.scaleX ?? 1), scaleY: up.scaleY * (this.scaleY ?? 1),
    };
  }
  setMask(mask) { this.mask = mask; return this; }
  clearMask() { this.mask = null; return this; }
  createGeometryMask(shape = this) { return { shape, destroyed: false, destroy() { this.destroyed = true; } }; }
  createBitmapMask(maskObject = this) { return { bitmapMask: maskObject, destroyed: false, destroy() { this.destroyed = true; } }; }
  setPostPipeline(name) { (this.postPipelines ??= []).push({ name, teraColor: null }); return this; }
  getPostPipeline(name) { return (this.postPipelines ?? []).find(p => p.name === name) ?? null; }
  removePostPipeline(name) { this.postPipelines = (this.postPipelines ?? []).filter(p => p.name !== name); return this; }

  setData(key, value) {
    if (typeof key === 'object') Object.assign(this._data, key);
    else this._data[key] = value;
    return this;
  }

  getData(key) { return this._data[key]; }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.active = false;
    this.parentContainer?.remove(this);
    this.emit('destroy', this);
  }
}

class Container extends GameObject {
  constructor(scene, x, y, children) {
    super(scene, x, y);
    this.list = [];
    if (children) this.add(children);
  }

  add(child) {
    for (const c of [].concat(child)) {
      c.parentContainer?.remove(c);
      c.parentContainer = this;
      this.list.push(c);
    }
    return this;
  }

  addAt(child, index = 0) {
    for (const c of [].concat(child).reverse()) {
      c.parentContainer?.remove(c);
      c.parentContainer = this;
      this.list.splice(index, 0, c);
    }
    return this;
  }

  getIndex(child) { return this.list.indexOf(child); }

  remove(child, destroyChild = false) {
    for (const c of [].concat(child)) {
      const i = this.list.indexOf(c);
      if (i < 0) continue;
      this.list.splice(i, 1);
      c.parentContainer = null;
      if (destroyChild) c.destroy();
    }
    return this;
  }

  removeAll(destroyChild = false) {
    return this.remove([...this.list], destroyChild);
  }

  getAll() { return [...this.list]; }

  destroy() {
    for (const c of [...this.list]) c.destroy();
    this.list = [];
    super.destroy();
  }
}

class Image extends GameObject {
  constructor(scene, x, y, texture, frame) {
    super(scene, x, y);
    this.texture = { key: texture };
    this.frame = { name: frame ?? '__BASE' };
  }
}

class Sprite extends Image {
  play(key) { this.anim = key; return this; }
}

class TileSprite extends Image {
  constructor(scene, x, y, width, height, texture, frame) {
    super(scene, x, y, texture, frame);
    this.width = width;
    this.height = height;
    this.tilePositionX = 0;
    this.tilePositionY = 0;
  }
}

class NineSlice extends Image {
  constructor(scene, x, y, texture, frame, width = 0, height = 0, ...slices) {
    super(scene, x, y, texture);
    this.width = width;
    this.height = height;
    this.slices = slices;
  }
}

/** Text: `width` is 6 px a character (before `setScale`), enough for layout that measures it. */
class Text extends GameObject {
  constructor(scene, x, y, text = '', style = {}) {
    super(scene, x, y);
    this.style = { ...style };
    this.setText(text);
  }

  get width() { return this.text.length * 6; }
  set width(_v) { /* measured from the text */ }

  setText(text) { this.text = String(text ?? ''); return this; }
  setColor(color) { this.style.color = color; return this; }
  setStyle(style) { this.style = { ...this.style, ...style }; return this; }
  setShadow(...args) { this.shadow = args; return this; }
  setWordWrapWidth(width) { this.wordWrapWidth = width; return this; }
}

/** Graphics: drawing calls are kept in `commands` (`[name, ...args]`) until `clear()`. */
class Graphics extends GameObject {
  constructor(scene, options) {
    super(scene, options?.x ?? 0, options?.y ?? 0);
    this.commands = [];
  }

  clear() { this.commands = []; return this; }

  /** Records the key; the fake scene's textures decide what exists. */
  generateTexture(key, width, height) { this.generated = { key, width, height }; return this; }
}
for (const name of ['fillStyle', 'lineStyle', 'fillRect', 'fillRoundedRect', 'strokeRect', 'strokeRoundedRect',
  'fillCircle', 'strokeCircle', 'lineBetween', 'fillTriangle', 'fillEllipse', 'fillPoints']) {
  Graphics.prototype[name] = function draw(...args) { this.commands.push([name, ...args]); return this; };
}

class Rectangle extends GameObject {
  constructor(scene, x, y, width = 0, height = 0, fillColor, fillAlpha) {
    super(scene, x, y);
    this.width = width;
    this.height = height;
    this.fillColor = fillColor;
    this.fillAlpha = fillAlpha ?? 1;
  }

  setFillStyle(color, alpha = 1) { this.fillColor = color; this.fillAlpha = alpha; return this; }
}

/** Zone: an invisible hit area. */
class Zone extends GameObject {
  constructor(scene, x, y, width = 1, height = 1) {
    super(scene, x, y);
    this.width = width;
    this.height = height;
  }
}

/** A particle emitter (Phaser 3.60+ `add.particles`): keeps its config and whether it is emitting. */
class ParticleEmitter extends GameObject {
  constructor(scene, x, y, texture, config = {}) {
    super(scene, x, y);
    this.texture = { key: texture };
    this.config = { ...config };
    this.emitting = config.emitting !== false;
  }

  start() { this.emitting = true; return this; }
  stop() { this.emitting = false; return this; }
  setConfig(config) { this.config = { ...config }; return this; }
  setFrequency(f, q) { this.config.frequency = f; if (q != null) this.config.quantity = q; return this; }
  setEmitZone(zone) { this.config.emitZone = zone; return this; }
  killAll() { return this; }
}

const Phaser = {
  AUTO: 0,
  Scene,
  Events: { EventEmitter },
  Data: { DataManager },
  Scale: { FIT: 3, RESIZE: 5, CENTER_BOTH: 1 },
  Math: {
    Clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    Linear: (a, b, t) => a + (b - a) * t,
    FloatBetween: (min, max) => min + (max - min) * 0.5,
  },
  GameObjects: { GameObject, Container, Image, Sprite, TileSprite, NineSlice, Graphics, Rectangle, Text, Zone,
    Particles: { ParticleEmitter } },
  Geom: {
    Rectangle: class GeomRectangle {
      constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height }); }

      static Contains(r, x, y) { return x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height; }
    },
  },
  BlendModes: { NORMAL: 0, ADD: 1, MULTIPLY: 2, SCREEN: 3, DIFFERENCE: 11 },
  Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } },
};

module.exports = Phaser;
module.exports.default = Phaser;
