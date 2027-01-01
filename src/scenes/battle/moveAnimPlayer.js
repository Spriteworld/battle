/**
 * Plays a move animation on the battle field: PokeRogue's player (pagefaultgames/pokerogue, AGPL-3.0,
 * src/data/battle-anims.ts `BattleAnim.play`) on our field. The Pokémon are swapped for copies the animation moves
 * about, its graphics are laid over and behind them, and its sounds and backgrounds go off on their frames.
 *
 * The animations are drawn for PokeRogue's 320×180 single battle, with the user at (106, 116) and the target at
 * (234, 52) by the middle of their sprites; `placeCel` moves each cel to where ours stand.
 */

import Phaser from 'phaser';
import { CEL, FOCUS, unpackCel } from './moveAnimFormat.js';
import { animFiles } from './MoveAnimLoader.js';
import { applyTeraLook } from './teraPipeline.js';

/** Milliseconds a frame lasts. */
export const FRAME_MS = 50;
/** Milliseconds per tick of the wait after the last frame, for the sounds and backgrounds still going. */
const TAIL_MS = 1000 / 60;
/** How long PokeRogue counts a sound for, in ticks per millisecond of it. */
const SOUND_TICKS = 1 / 33.33;

/** Where PokeRogue's user and target are, and its screen. */
const USER_AT = { x: 106, y: 116 };
const TARGET_AT = { x: 234, y: 52 };
const SCREEN = { width: 320, height: 180 };
/** A cel this near one Pokémon (in PokeRogue's pixels) is drawn on it; past `far`, only where its own focus puts it. */
const REACH = { near: 45, far: 100 };
/** A graphic's frame is this wide and high. */
const TILE = 96;

/** Draw depths: over the bases and trainers, under every Pokémon (10+); and over them all, under the weather (40). */
const DEPTH = { bg: 9, overBg: 9.2, behind: 9.5, front: 30 };

/** Backgrounds that are a wave the attacker rides: drawn over every other Pokémon, and under the attacker. */
const WAVE = /^PRAS- (Surf|Muddy Water|Sludge Wave) FG/;

/** Whether an animation has such a wave. */
export function hasWave(anim) {
  return Object.values(anim.events ?? {}).some(list => (list ?? []).some(([kind, name]) => kind === 'b' && WAVE.test(name)));
}

/**
 * @typedef {object} Body a Pokémon on the field
 * @property {number} x @property {number} y the middle of its sprite
 * @property {number} scale its spot's (crowded battles draw everything smaller)
 */

/** How far a cel at (sx, sy) belongs to the Pokémon at `at`, whatever it is focused on: 0 not at all … 1 wholly. */
function reach(sx, sy, at) {
  const w = (REACH.far - Math.hypot(sx - at.x, sy - at.y)) / (REACH.far - REACH.near);
  return Math.max(0, Math.min(1, w));
}

/**
 * Where a cel goes on our field. Many are focused on one Pokémon and drawn at the other (most of all in the enemy's
 * versions). Ours stand further apart than PokeRogue's, so those would fall short of it: as a cel comes near the
 * other Pokémon, that one takes over.
 *
 * @param {ReturnType<typeof unpackCel>} cel
 * @param {{user: Body, target: Body, screen: {width: number, height: number}}} field
 * @returns {{x: number, y: number, scaleX: number, scaleY: number, angle: number}}
 */
export function placeCel(cel, { user, target, screen }) {
  const sx = cel.x + USER_AT.x;
  const sy = cel.y + USER_AT.y;
  const onUser = { x: user.x + (sx - USER_AT.x) * user.scale, y: user.y + (sy - USER_AT.y) * user.scale, scale: user.scale };
  const onTarget = { x: target.x + (sx - TARGET_AT.x) * target.scale, y: target.y + (sy - TARGET_AT.y) * target.scale,
    scale: target.scale };
  const mix = (a, b, w) => ({ x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, scale: a.scale + (b.scale - a.scale) * w });
  let at;
  let flip = cel.mirror ? -1 : 1;
  if (cel.focus === FOCUS.USER) {
    at = mix(onUser, onTarget, reach(sx, sy, TARGET_AT));
  } else if (cel.focus === FOCUS.USER_TARGET) {
    at = {
      x: user.x + (target.x - user.x) * (sx - USER_AT.x) / (TARGET_AT.x - USER_AT.x),
      y: user.y + (target.y - user.y) * (sy - USER_AT.y) / (TARGET_AT.y - USER_AT.y),
      scale: (user.scale + target.scale) / 2,
    };
    if (cel.target === CEL.GRAPHIC && target.x < user.x) flip *= -1;
  } else if (cel.focus === FOCUS.SCREEN) {
    at = {
      x: sx * screen.width / SCREEN.width,
      y: sy * screen.height / SCREEN.height,
      scale: Math.max(screen.width / SCREEN.width, screen.height / SCREEN.height),
    };
  } else {
    at = mix(onTarget, onUser, reach(sx, sy, USER_AT));
  }
  const { x, y, scale } = at;
  return { x, y, scaleX: cel.zoomX / 100 * flip * scale, scaleY: cel.zoomY / 100 * scale, angle: -cel.angle || 0 };
}

/**
 * Where a backdrop's tile goes: its edges on the canvas's own pixels, so its neighbour starts exactly where it ends and
 * no line shows between them. A row of a stretched backdrop can be a little under full size. Null for any other cel.
 * @param {number} zoom canvas pixels per logical pixel
 * @param {number} [blank] empty pixel rows at the top of the tile's picture: those go above its place, over the row before
 */
export function tileBox(cel, at, zoom = 1, blank = 0) {
  if (cel.target !== CEL.GRAPHIC || cel.focus !== FOCUS.SCREEN || cel.angle || cel.zoomX < 90 || cel.zoomY < 90) return null;
  const w = TILE * Math.abs(at.scaleX) / 2;
  const h = TILE * at.scaleY / 2;
  // Just past the pixel's edge: one right on a pixel's middle can go either way, a tile at a time.
  const [left, right, top, bottom] = [at.x - w, at.x + w, at.y - h, at.y + h].map(v => (Math.round(v * zoom) + 0.01) / zoom);
  const scaleY = (bottom - top) / (TILE - blank);
  return { left, top: top - blank * scaleY, scaleX: (right - left) / TILE, scaleY, flipX: at.scaleX < 0 };
}

/** 1 when the first pixel row of a tile's picture is empty (four of Seismic Toss's are drawn like that), else 0. */
function blankTop(textures, key, frame) {
  return [8, TILE / 2, TILE - 8].every(x => textures.getPixelAlpha?.(x, 0, key, frame) === 0) ? 1 : 0;
}

/**
 * The draw depth of a graphic, from its cel's priority: 0 behind the Pokémon, 1 in front of everything, 2 just behind
 * what it is focused on (or right over the animation's background), 3 just in front of it.
 */
export function graphicDepth(cel, { user, target, hasBg }) {
  if (cel.priority === 0) return DEPTH.behind;
  if (cel.priority === 2 && hasBg) return DEPTH.overBg;
  const at = cel.focus === FOCUS.USER ? user : cel.focus === FOCUS.TARGET ? target : null;
  if (!at || (cel.priority !== 2 && cel.priority !== 3)) return DEPTH.front;
  return at + (cel.priority === 2 ? -0.5 : 0.5);
}

/** A tone (RPG Maker's `[red, green, blue, gray]`, −255…255) as a Phaser ColorMatrix. */
export function toneMatrix([r, g, b, gray]) {
  const w = Math.max(0, Math.min(1, gray / 255));
  const luma = [0.299 * w, 0.587 * w, 0.114 * w];
  const row = (i, add) => [...luma.map((l, j) => l + (i === j ? 1 - w : 0)), 0, add];
  return [...row(0, r), ...row(1, g), ...row(2, b), 0, 0, 0, 1, 0];
}

/** Tint a copy with a cel's tone (WebGL; a Terastallized Pokémon keeps its own look). */
function setTone(copy, tone) {
  if (!tone && !copy.toneFx) return;
  copy.toneFx ??= copy.obj.preFX?.addColorMatrix?.();
  copy.toneFx?.set(toneMatrix(tone ?? [0, 0, 0, 0]));
}

const blendOf = blend => (blend === 0 ? Phaser.BlendModes.NORMAL
  : blend === 1 ? Phaser.BlendModes.ADD : Phaser.BlendModes.DIFFERENCE);

/**
 * One animation on one target. `lead` is the first target's: it alone draws the user and brings the backgrounds and
 * sounds, which a move on several targets shares.
 */
class Run {
  constructor(view, anim, { user, target, attacker, lead, volume, onCry, mask }) {
    Object.assign(this, { view, scene: view.scene, anim, user, target, lead, volume, onCry, mask });
    // The attacker passes in front of a Pokémon that stands nearer.
    const front = (hasWave(anim) ? this._waveDepth() : Math.max(user.depth, target.depth)) + 0.2;
    /** Which cels draw the attacker: only the lead's do. */
    this.attackerCel = attacker === user ? CEL.USER : CEL.TARGET;
    this.depths = { user: attacker === user ? front : user.depth, target: attacker === target ? front : target.depth };
    this.bodies = { user: bodyOf(user), target: bodyOf(target), screen: view.layout.full };
    this.copies = { [CEL.USER]: [], [CEL.TARGET]: [], [CEL.GRAPHIC]: [] };
    /** Empty pixel rows at the top of a backdrop tile's picture, by frame. */
    this.blankTops = {};
    this.frame = 0;
    /** Ticks still to go: the frames left, or a sound or background that outlasts them. */
    this.left = anim.frames.length;
  }

  /** Just over every Pokémon on the field, and its Substitute doll. */
  _waveDepth() {
    return Math.max(this.user.depth, this.target.depth, ...Object.values(this.view.sprites ?? {}).map(s => s?.depth ?? 0)) + 0.2;
  }

  /** Draw the next frame; false when there is none. */
  step() {
    const cels = this.anim.frames[this.frame];
    if (!cels) return false;
    const used = { [CEL.USER]: 0, [CEL.TARGET]: 0, [CEL.GRAPHIC]: 0 };
    const spelled = cels.map(unpackCel);
    const both = this.user === this.target && spelled.some(c => c.target === CEL.TARGET);
    for (const cel of spelled) {
      if (cel.target === CEL.USER && both) continue; // one Pokémon in both parts
      if (cel.target === this.attackerCel && !this.lead) continue;
      this._draw(cel, used[cel.target]++);
    }
    for (const kind of Object.keys(this.copies)) this._trim(kind, used[kind]);
    if (this.lead) {
      const base = this.anim.frames.length - this.frame;
      for (const e of this.anim.events[this.frame] ?? []) this.left = Math.max(this.left, base + this._event(e));
    }
    this.frame++;
    this.left--;
    return true;
  }

  _draw(cel, i) {
    const at = placeCel(cel, this.bodies);
    if (cel.target === CEL.GRAPHIC) {
      const key = animFiles.graphic(this.anim.graphic).key;
      if (!this.scene.textures.exists(key)) return;
      const copy = this.copies[CEL.GRAPHIC][i] ??= { obj: this.scene.add.sprite(0, 0, key, cel.graphicFrame).setMask(this.mask) };
      const { user, target } = this.depths;
      let tile = tileBox(cel, at, this.scene.cameras?.main?.zoom);
      if (tile) {
        const blank = this.blankTops[cel.graphicFrame] ??= blankTop(this.scene.textures, key, cel.graphicFrame);
        if (blank) tile = tileBox(cel, at, this.scene.cameras?.main?.zoom, blank);
      }
      copy.obj.setFrame(cel.graphicFrame).setAngle(at.angle);
      // Phaser rounds a sprite's position to a logical pixel, but not its origin.
      if (tile) copy.obj.setPosition(0, 0).setOrigin(-tile.left / (TILE * tile.scaleX), -tile.top / (TILE * tile.scaleY));
      else copy.obj.setPosition(at.x, at.y).setOrigin(0.5, 0.5);
      copy.obj.setScale((tile ?? at).scaleX, (tile ?? at).scaleY).setFlipX(!!tile?.flipX)
        .setDepth(graphicDepth(cel, { user, target, hasBg: !!this.bg })).setAlpha(cel.opacity / 255)
        .setVisible(cel.visible).setBlendMode(blendOf(cel.blend));
      return;
    }
    const isUser = cel.target === CEL.USER;
    const source = isUser ? this.user : this.target;
    let copy = this.copies[cel.target][i];
    if (!copy) {
      copy = { obj: this.scene.add.image(0, 0, source.texture.key) };
      copy.tera = applyTeraLook(copy.obj, source.getData('teraType') ?? null);
      this.copies[cel.target][i] = copy;
    }
    copy.locked = cel.locked;
    const flip = cel.mirror ? -1 : 1;
    copy.obj.setPosition(at.x, at.y).setAngle(at.angle)
      .setScale(source.scaleX * flip * cel.zoomX / 100, source.scaleY * cel.zoomY / 100)
      .setDepth(isUser ? this.depths.user : this.depths.target).setAlpha(source.alpha * cel.opacity / 255)
      .setVisible(cel.visible).setBlendMode(blendOf(cel.blend));
    if (!copy.tera) setTone(copy, cel.tone);
  }

  /** Drop the copies this frame has no cel for; a locked one stays. */
  _trim(kind, count) {
    this.copies[kind] = this.copies[kind].filter((copy, i) => {
      if (!copy || i < count || copy.locked) return !!copy;
      copy.obj.destroy();
      return false;
    });
  }

  /** Set off a sound or background; returns how many ticks it takes. */
  _event([kind, ...args]) {
    if (kind === 's') return this._sound(...args);
    const { width, height } = this.view.layout.full;
    const k = Math.max(width / SCREEN.width, height / SCREEN.height);
    if (kind === 'b') {
      const [name, x, y, opacity] = args;
      const key = name && animFiles.background(name).key;
      this.bg?.destroy();
      this.bg = null;
      if (key && !this.scene.textures.exists(key)) return 0;
      const at = [(x - 320) * k, (y - 284) * k, 896, 576];
      this.bg = key ? this.scene.add.tileSprite(...at, key) : this.scene.add.rectangle(...at, 0x000000);
      this.bg.setOrigin(0, 0).setScale(1.25 * k).setAlpha(opacity / 255)
        .setDepth(WAVE.test(name) ? this._waveDepth() : DEPTH.bg).setMask(this.mask);
      return 0;
    }
    const [x, y, opacity, duration] = args;
    if (this.bg) {
      this.scene.tweens.add({ targets: this.bg, duration: this.view.ms(duration * FRAME_MS),
        ...(x != null ? { x: (x * 0.5 - 320) * k } : {}), ...(y != null ? { y: (y * 0.5 - 284) * k } : {}),
        ...(opacity != null ? { alpha: opacity / 255 } : {}) });
    }
    return duration * 2;
  }

  _sound(name, volume = 100, pitch = 100) {
    if (!name) {
      this.onCry?.();
      return 0;
    }
    const { key } = animFiles.sound(name);
    if (!(this.volume > 0) || !this.scene.cache.audio.exists(key)) return 0;
    this.scene.sound.play(key, { volume: this.volume * volume / 100, rate: pitch / 100 });
    const seconds = this.scene.cache.audio.get?.(key)?.duration;
    return seconds > 0 ? Math.ceil(seconds * 1000 * SOUND_TICKS) : 0;
  }

  /** Take the copies away, leaving the background. */
  clear() {
    for (const kind of Object.keys(this.copies)) {
      for (const copy of this.copies[kind]) copy?.obj.destroy();
      this.copies[kind] = [];
    }
  }

  destroy() {
    this.clear();
    if (this.bg) this.scene.tweens.killTweensOf?.(this.bg);
    this.bg?.destroy();
    this.bg = null;
  }
}

/** Keeps the graphics and backgrounds to the field, above the message box. */
function fieldMask({ scene, layout }) {
  const shape = scene.make.graphics({}, false);
  shape.fillStyle(0xffffff, 1).fillRect(0, 0, layout.full.width, layout.message.y);
  return { shape, mask: shape.createGeometryMask() };
}

/** Where a sprite's middle is (it is anchored at its feet). */
function bodyOf(s) {
  return { x: s.x, y: s.y + (0.5 - s.originY) * s.displayHeight, scale: s.getData('spot')?.scale ?? 1 };
}

/**
 * Play a move's animation and wait for it to end. The Pokémon in it are hidden meanwhile, and come back as they were.
 *
 * @param {import('./BattleFieldView.js').default} view
 * @param {object[]} anims the file (moveAnimFormat.js): one animation, or the player's side's and the enemy's
 * @param {object} opts
 * @param {number} opts.user battlerIndex
 * @param {number[]} opts.targets battler indices
 * @param {number[]} [opts.gone] Pokémon that don't come back (blown away, up in the air)
 * @param {number} [opts.volume] 0–1
 * @param {() => void} [opts.onCry] play the user's cry
 * @param {() => void} [opts.onShown] the Pokémon are back (the sounds may still be going)
 * @returns {Promise<boolean>} false when nobody in it is on the field
 */
export async function playMoveAnim(view, anims, { user, targets, gone = [], volume = 1, onCry = null, onShown = null }) {
  const shown = bi => (view.sprites[bi]?.visible ? view.sprites[bi] : null);
  // A move on somebody behind a Substitute goes for the doll.
  const aimed = [...new Set(targets)].map(bi => shown(bi) && ((bi !== user && view.dollOf(bi)) || shown(bi))).filter(Boolean);
  // One coming back from Fly or Dig is still out of sight as its move starts: the animation brings it in.
  const own = view.sprites[user];
  const from = shown(user) ?? (own?.getData('away') ? own : aimed[0]);
  if (!aimed.length || !from) return false;
  // The enemy's version of an animation has the player's Pokémon as its "user", which stays at the front.
  const swapped = anims.length > 1 && from.getData('spot')?.side === 1;
  const anim = anims[swapped ? 1 : 0];
  const { shape, mask } = fieldMask(view);
  const runs = aimed.map((to, i) => new Run(view, anim, {
    user: swapped ? to : from, target: swapped ? from : to, attacker: from, lead: i === 0, volume, onCry, mask,
  }));

  const sprites = [...new Set([from, ...aimed])];
  const away = new Set(gone.flatMap(bi => [view.sprites[bi], view.dollOf(bi)]));
  const restore = () => sprites.forEach(s => s.setVisible(!away.has(s)));
  let timer = null;
  try {
    sprites.forEach(s => s.setVisible(false));
    await new Promise((resolve, reject) => {
      // Phaser fires a timer once a screen refresh at most: on a slow screen, or a fast battle, take the frames due.
      const { time } = view.scene;
      const start = time.now;
      const ms = view.ms(FRAME_MS);
      let taken = 0;
      const tick = () => {
        const due = Math.round((time.now - start) / ms) + 1;
        try {
          for (; taken < due; taken++) {
            if (!runs.map(run => run.step()).some(Boolean)) {
              resolve();
              return;
            }
          }
        } catch (err) {
          reject(err);
        }
      };
      timer = time.addEvent({ delay: ms, loop: true, callback: tick });
      tick();
    });
    timer.remove();
    runs.forEach(run => run.clear());
    restore();
    onShown?.();
    const tail = runs[0].left;
    if (tail > 0) await view.wait(tail * TAIL_MS);
  } finally {
    timer?.remove();
    runs.forEach(run => run.destroy());
    mask.destroy();
    shape.destroy();
    restore();
  }
  return true;
}
