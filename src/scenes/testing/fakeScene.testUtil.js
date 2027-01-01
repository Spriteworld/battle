/**
 * Test helper: the Phaser scene systems the battle UI uses (add, make, tweens, time, textures, load, sound, cameras,
 * scale, input, game events), over the game-object stand-ins in `__mocks__/phaser.js`. Nothing renders and no real
 * time passes: tweens and timers wait on a manual clock that `clock.run()` advances event by event, so a test can
 * stop on any frame of an animation. Not a test file (Jest only runs `*.test.js`).
 *
 * ```js
 * const { scene, clock } = fakeScene();
 * const box = new MessageBox(scene, rect, { theme, input });
 * const done = box.show('Hello');
 * await clock.run();          // types it out, then sits idle waiting for confirm
 * input.dispatch('confirm');
 * await done;
 * ```
 */
import Phaser from 'phaser';

const TWEEN_KEYS = new Set(['targets', 'duration', 'delay', 'ease', 'yoyo', 'repeat', 'hold', 'repeatDelay',
  'onComplete', 'onUpdate', 'onStart', 'onStop', 'onYoyo', 'onRepeat', 'callbackScope', 'paused', 'persist']);

/** Let every pending promise chain run (a macrotask turn drains the microtasks). */
export const flush = () => new Promise(resolve => setImmediate(resolve));

/**
 * A manual clock: callbacks run in time order as `run` advances to each.
 *
 * @returns {{now: number, schedule: Function, pending: number, run: Function}}
 */
export function createClock() {
  let now = 0;
  let seq = 0;
  const timers = [];
  const clock = {
    get now() { return now; },
    /** Timers still waiting. */
    get pending() { return timers.length; },
    /**
     * Run `fn` `delay` ms from now; `loop` runs it again every `delay` ms until removed.
     *
     * @returns {{remove: () => void}}
     */
    schedule(delay, fn, { loop = false } = {}) {
      const timer = { at: now + Math.max(0, delay), seq: seq++, fn, loop, delay: Math.max(1, delay) };
      timers.push(timer);
      return { remove: () => { const i = timers.indexOf(timer); if (i >= 0) timers.splice(i, 1); } };
    },
    /**
     * Advance until nothing is left to run (only waiting for input or an endless tween), `until()` holds, or
     * `ms` more milliseconds have passed.
     *
     * @param {{until?: () => boolean, ms?: number, maxSteps?: number}} [opts]
     * @returns {Promise<boolean>} true when `until` was met
     */
    async run({ until, ms = Infinity, maxSteps = 200000 } = {}) {
      const end = now + ms;
      for (let step = 0; ; step++) {
        await flush();
        if (until?.()) return true;
        if (step > maxSteps) throw new Error(`clock: still busy after ${maxSteps} steps`);
        timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
        const next = timers[0];
        if (!next || next.at > end) {
          if (Number.isFinite(end)) now = end;
          return false;
        }
        now = next.at;
        if (next.loop) next.at += next.delay;
        else timers.shift();
        next.fn();
      }
    },
  };
  return clock;
}

/** Where a tween sends a property: a number, `{from, to}`, or `'+=n'` / `'-=n'`. */
function endValue(start, value) {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'to' in value) return value.to;
  if (typeof value === 'string' && /^[+-]=/.test(value)) return start + (value[0] === '-' ? -1 : 1) * Number(value.slice(2));
  return value;
}

/** The tween manager: a finite tween lands on its end values when its time is up; an endless one waits for stop(). */
function createTweens(clock) {
  const active = new Set();
  const make = (config, { counter = false } = {}) => {
    const targets = counter ? [] : [].concat(config.targets ?? []);
    const props = Object.keys(config).filter(k => !TWEEN_KEYS.has(k) && !(counter && (k === 'from' || k === 'to')));
    const starts = targets.map(t => Object.fromEntries(props.map(p => [p, t[p]])));
    const repeat = config.repeat ?? 0;
    const endless = repeat < 0;
    const runs = (repeat + 1) * (config.yoyo ? 2 : 1);
    const total = (config.delay ?? 0) + (config.duration ?? 0) * runs;
    let value = counter ? config.from ?? 0 : 0;
    let timer = null;
    const tween = {
      config,
      targets,
      isPlaying: () => active.has(tween),
      getValue: () => value,
      stop() {
        if (!active.has(tween)) return tween;
        active.delete(tween);
        timer?.remove();
        config.onStop?.(tween);
        return tween;
      },
      remove() { return tween.stop(); },
      /** Finish now (a test jumping a finite tween to its end). */
      complete() {
        if (!active.has(tween)) return;
        active.delete(tween);
        timer?.remove();
        targets.forEach((t, i) => {
          for (const p of props) t[p] = config.yoyo ? starts[i][p] : endValue(starts[i][p], config[p]);
        });
        if (counter) value = config.to;
        config.onUpdate?.(tween, targets[0]);
        config.onComplete?.(tween, targets);
      },
    };
    active.add(tween);
    if (!endless) timer = clock.schedule(total, () => tween.complete());
    return tween;
  };
  return {
    active,
    add: config => make(config),
    addCounter: config => make(config, { counter: true }),
    killTweensOf(target) {
      for (const t of [...active]) if (t.targets.includes(target)) t.stop();
    },
  };
}

/**
 * Add fake scene systems to a scene (a `new Phaser.Scene()` or a real scene class under test, e.g. BattleScene).
 *
 * @param {object} scene
 * @param {object} [opts]
 * @param {(key: string) => boolean} [opts.textures] which texture keys are loaded (default: all)
 * @param {(key: string) => boolean} [opts.audio] which audio keys are loaded (default: all)
 * @param {Record<string, object>} [opts.json] the JSON cache, by key (default: empty)
 * @param {number} [opts.width=960] canvas width
 * @param {number} [opts.height=540] canvas height
 * @param {ReturnType<typeof createClock>} [opts.clock]
 * @returns {{scene: object, clock: ReturnType<typeof createClock>, press: (code: string) => void, loaded: object[],
 *   played: object[], tracks: object[], displayList: object[]}}
 */
export function attachFakeSystems(scene, { textures = () => true, audio = () => true, json = {}, width = 960, height = 540,
  clock = createClock() } = {}) {
  const displayList = [];
  const loaded = [];
  const played = [];
  const tracks = [];
  const keyboard = new Phaser.Events.EventEmitter();
  const camera = Object.assign(new Phaser.Events.EventEmitter(), {
    zoom: 1, faded: null,
    setViewport(x, y, width, height) { Object.assign(this, { x, y, width, height }); return this; },
    setZoom(z) { this.zoom = z; return this; },
    centerOn(x, y) { this.center = { x, y }; return this; },
    setBackgroundColor() { return this; },
    fadeIn(ms) { this.faded = { in: ms }; return this; },
    fadeOut(ms) { this.faded = { out: ms }; clock.schedule(ms, () => this.emit('camerafadeoutcomplete')); return this; },
    flash() { return this; },
    shake() { return this; },
  });
  const put = (o) => { displayList.push(o); return o; };
  const { GameObjects: G } = Phaser;
  Object.assign(scene, {
    add: {
      existing: put,
      image: (x, y, key, frame) => put(new G.Image(scene, x, y, key, frame)),
      sprite: (x, y, key, frame) => put(new G.Sprite(scene, x, y, key, frame)),
      tileSprite: (x, y, w, h, key, frame) => put(new G.TileSprite(scene, x, y, w, h, key, frame)),
      rectangle: (x, y, w, h, color, alpha) => put(new G.Rectangle(scene, x, y, w, h, color, alpha)),
      text: (x, y, text, style) => put(new G.Text(scene, x, y, text, style)),
      graphics: options => put(new G.Graphics(scene, options)),
      container: (x, y, children) => put(new G.Container(scene, x, y, children)),
      zone: (x, y, w, h) => put(new G.Zone(scene, x, y, w, h)),
      particles: (x, y, key, config) => put(new G.Particles.ParticleEmitter(scene, x, y, key, config)),
    },
    make: {
      text: ({ x, y, text, style }, addToScene = true) => {
        const t = new G.Text(scene, x, y, text, style);
        return addToScene ? put(t) : t;
      },
      graphics: (config = {}, addToScene = true) => {
        const g = new G.Graphics(scene, config);
        return addToScene ? put(g) : g;
      },
    },
    textures: {
      exists: key => !!key && textures(key),
      get: () => ({ getSourceImage: () => ({ width: 64, height: 64 }), setFilter() {} }),
      getPixelAlpha: () => 255,
    },
    anims: {
      created: {},
      exists(key) { return key in this.created; },
      create(config) { this.created[config.key] = config; return config; },
      generateFrameNames: (key, { start = 0, end = 0 } = {}) => Array.from({ length: end - start + 1 }, (_, i) => ({ key, frame: String(start + i) })),
    },
    load: Object.assign(new Phaser.Events.EventEmitter(), {
      image: (key, url) => loaded.push({ kind: 'image', key, url }),
      audio: (key, url) => loaded.push({ kind: 'audio', key, url }),
      spritesheet: (key, url) => loaded.push({ kind: 'spritesheet', key, url }),
      atlas: (key, url, json) => loaded.push({ kind: 'atlas', key, url, json }),
      json: (key, url) => loaded.push({ kind: 'json', key, url }),
      start() {},
    }),
    cache: { audio: { exists: key => audio(key), get: () => undefined }, json: { get: key => json[key] } },
    sound: {
      add(key, config = {}) {
        const ended = [];
        const track = { key, volume: config.volume, loop: !!config.loop, playing: false,
          get isPlaying() { return track.playing; },
          play() { track.playing = true; played.push(key); return track; },
          /** Listen for `complete`; `finish()` plays the track out. */
          once(event, callback) { if (event === 'complete') ended.push(callback); return track; },
          finish() { track.playing = false; for (const callback of ended.splice(0)) callback(); },
          stop() { track.playing = false; return track; },
          setVolume(v) { track.volume = v; return track; },
          destroy() {} };
        tracks.push(track);
        return track;
      },
      play(key) { played.push(key); return true; },
      paused: false,
      pauseAll() { this.paused = true; },
      resumeAll() { this.paused = false; },
    },
    tweens: createTweens(clock),
    time: {
      get now() { return clock.now; },
      delayedCall: (delay, callback, args = [], ctx) => clock.schedule(delay, () => callback.apply(ctx, args)),
      addEvent: ({ delay, loop, repeat, callback, callbackScope, args = [] }) => {
        let left = repeat ?? 0;
        const call = () => callback.apply(callbackScope, args);
        if (loop) return clock.schedule(delay, call, { loop: true });
        if (left > 0) {
          const t = clock.schedule(delay, () => { call(); if (--left < 0) t.remove(); }, { loop: true });
          return t;
        }
        return clock.schedule(delay, call);
      },
    },
    cameras: { main: camera },
    scale: Object.assign(new Phaser.Events.EventEmitter(), { width, height }),
    input: Object.assign(new Phaser.Events.EventEmitter(), { keyboard, gamepad: null }),
    game: { events: new Phaser.Events.EventEmitter() },
    scene: Object.assign(scene.scene && typeof scene.scene === 'object' ? scene.scene : {}, {
      bringToTop() {}, stop() { scene.stopped = true; }, start() {}, launch() {},
    }),
  });
  // Phaser's scene pause, as a flag (the fake clock doesn't stop for it).
  scene.sys = Object.assign(scene.sys ?? {}, {
    _paused: false,
    pause() { this._paused = true; },
    resume() { this._paused = false; },
    isPaused() { return this._paused; },
  });
  const press = code => keyboard.emit('keydown', { code, preventDefault() {} });
  return { scene, clock, press, loaded, played, tracks, displayList, camera };
}

/**
 * A bare scene with fake systems, for building widgets.
 *
 * @param {Parameters<typeof attachFakeSystems>[1]} [opts]
 */
export function fakeScene(opts) {
  return attachFakeSystems(new Phaser.Scene('fake'), opts);
}

/** Every Text in a game object tree (a container's children, recursively). */
export function textsIn(root) {
  const out = [];
  const walk = (o) => {
    if (o instanceof Phaser.GameObjects.Text) out.push(o.text);
    for (const c of o.list ?? []) walk(c);
  };
  walk(root);
  return out;
}
