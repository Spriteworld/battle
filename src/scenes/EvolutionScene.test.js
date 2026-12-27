import EvolutionScene, { EVOLUTION_SCENE_KEY } from './EvolutionScene.js';
import { UI_ACTION_EVENT } from './input/InputController.js';

// ─── Fake Phaser systems ────────────────────────────────────────────────────

/** A game object stub: every method is chainable; visibility and text are recorded. */
function gameObject() {
  const state = { visible: true, text: '', tinted: false };
  const obj = new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'setVisible') return v => { target.visible = v; return obj; };
      if (prop === 'setText') return t => { target.text = t; return obj; };
      if (prop === 'setTintFill') return () => { target.tinted = true; return obj; };
      if (prop === 'clearTint') return () => { target.tinted = false; return obj; };
      return () => obj;
    },
  });
  return obj;
}

function emitter() {
  const handlers = {};
  return {
    handlers,
    on(ev, fn, ctx) { (handlers[ev] ||= []).push(ctx ? fn.bind(ctx) : fn); return this; },
    once(ev, fn, ctx) { return this.on(ev, fn, ctx); },
    off() { return this; },
    emit(ev, ...a) { (handlers[ev] || []).forEach(f => f(...a)); },
  };
}

function launch(data, { volume, cached = true } = {}) {
  const scene = new EvolutionScene();
  if (volume) scene.registry.set('volume', volume);
  const tracks = [];
  const keyboard = emitter();
  const camera = { ...emitter(), fadeIn() {}, flash() {}, fadeOut() { this.emit('camerafadeoutcomplete'); } };
  const gameEvents = emitter();
  const played = [];
  const loaded = [];
  const tweens = [];
  const gamepad = emitter();
  const load = { ...emitter(), image(key) { loaded.push(key); }, audio(key) { loaded.push(key); } };
  Object.assign(scene, {
    textures: { exists: key => key !== 'pokemon-front-2' },
    cache: { audio: { exists: () => cached } },
    load,
    add: new Proxy({}, { get: (_t, kind) => (...args) => {
      const o = gameObject();
      if (kind === 'image') o.texture = args[2];
      return o;
    } }),
    tweens: { add(config) { tweens.push(config); } },
    time: { delayedCall: () => ({ remove() {} }) },
    scale: { width: 960, height: 640, ...emitter() },
    input: { keyboard, ...emitter(), gamepad },
    cameras: { main: camera },
    sound: { add: (key, config) => {
      const track = { key, volume: config?.volume, play: () => played.push(key), stop() {}, destroy() {},
        setVolume(v) { track.volume = v; } };
      tracks.push(track);
      return track;
    } },
    scene: { bringToTop() {}, stop: () => { scene.stopped = true; } },
    game: { events: gameEvents },
  });
  scene.init(data);
  scene.preload();
  scene.create();
  const press = key => keyboard.emit(`keydown-${key}`);
  const run = ms => { for (let t = 0; t < ms; t += 50) scene.update(t, 50); };
  const musicTrack = () => tracks.find(t => t.key.startsWith('bgm-'));
  return { scene, press, run, played, musicTrack, gameEvents, tracks, loaded, load, tweens, gamepad };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('EvolutionScene', () => {
  test('registers under the key character launches', () => {
    expect(EVOLUTION_SCENE_KEY).toBe('EvolutionScene');
    expect(new EvolutionScene().sys.settings.key).toBe('EvolutionScene');
  });

  test('confirm starts the morph; it reveals the new form and completes once with true', () => {
    const onComplete = jest.fn();
    const { scene, press, run, played, gameEvents } = launch({ fromSpecies: 1, toSpecies: 2, fromName: 'BULBASAUR', toName: 'IVYSAUR', onComplete });
    const done = jest.fn();
    gameEvents.on('evolution-complete', done);
    expect(scene.text.text).toBe('What? BULBASAUR is evolving!');
    press('Z');
    expect(scene.state).toBe('morph');
    expect(played).toEqual(['cry-1', 'bgm-evolution']);
    run(5000);
    expect(scene.state).toBe('reveal');
    expect(played.at(-1)).toBe('cry-2');
    expect(scene.toImage.visible).toBe(true);
    expect(scene.toImage.tinted).toBe(false);
    expect(scene.text.text).toBe('Congratulations! Your BULBASAUR evolved into IVYSAUR!');
    press('Z');
    press('Z');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(true);
    expect(done).toHaveBeenCalledWith({ didEvolve: true, fromSpecies: 1, toSpecies: 2 });
    expect(scene.stopped).toBe(true);
  });

  test('music plays at the registry volume and follows a change to it', () => {
    const { scene, press, musicTrack } = launch({ fromSpecies: 1, toSpecies: 2 }, { volume: { music: 0.3, sfx: 1 } });
    press('Z');
    expect(musicTrack().volume).toBe(0.3);
    scene.registry.set('volume', { music: 0.8, sfx: 1 });
    expect(musicTrack().volume).toBe(0.8);
  });

  test('launch data volume wins over the registry and ignores its changes', () => {
    const { scene, press, musicTrack } = launch({ fromSpecies: 1, toSpecies: 2, volume: { music: 0.1 } }, { volume: { music: 0.9 } });
    press('Z');
    expect(musicTrack().volume).toBe(0.1);
    scene.registry.set('volume', { music: 0.5 });
    expect(musicTrack().volume).toBe(0.1);
  });

  test('cancel during the morph stops the evolution', () => {
    const onComplete = jest.fn();
    const { scene, press, run, played } = launch({ fromSpecies: 1, toSpecies: 2, fromName: 'BULBASAUR', onComplete });
    press('Z');
    run(1000);
    press('X');
    expect(scene.text.text).toBe('Huh? BULBASAUR stopped evolving!');
    expect(played.at(-1)).toBe('cry-1');
    expect(scene.fromImage.visible).toBe(true);
    press('Z');
    expect(onComplete).toHaveBeenCalledWith(false);
  });

  test('on-screen controls confirm and cancel through the game bus', () => {
    const onComplete = jest.fn();
    const { scene, run, gameEvents } = launch({ fromSpecies: 1, toSpecies: 2, onComplete });
    gameEvents.emit(UI_ACTION_EVENT, 'confirm');
    expect(scene.state).toBe('morph');
    run(1000);
    gameEvents.emit(UI_ACTION_EVENT, 'cancel');
    expect(scene.state).toBe('cancelled');
    gameEvents.emit(UI_ACTION_EVENT, 'confirm');
    expect(onComplete).toHaveBeenCalledWith(false);
    gameEvents.emit(UI_ACTION_EVENT, 'confirm');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  test('canCancel false ignores the cancel button', () => {
    const onComplete = jest.fn();
    const { scene, press, run } = launch({ fromSpecies: 1, toSpecies: 2, canCancel: false, onComplete });
    press('Z');
    press('X');
    expect(scene.state).toBe('morph');
    run(5000);
    press('X');
    expect(onComplete).toHaveBeenCalledWith(true);
  });

  test('skipAnimation reveals the new form on confirm, with no morph or music', () => {
    const onComplete = jest.fn();
    const { scene, press, played } = launch({ fromSpecies: 1, toSpecies: 2, fromName: 'BULBASAUR', toName: 'IVYSAUR', skipAnimation: true, onComplete });
    expect(scene.text.text).toBe('What? BULBASAUR is evolving!');
    press('Z');
    expect(scene.state).toBe('reveal');
    expect(played).toEqual(['cry-1', 'cry-2']);
    expect(scene.toImage.visible).toBe(true);
    expect(scene.text.text).toBe('Congratulations! Your BULBASAUR evolved into IVYSAUR!');
    press('Z');
    expect(onComplete).toHaveBeenCalledWith(true);
  });

  test('skipAnimation moves the cancel window to the intro; canCancel false still ignores it', () => {
    const cancelled = jest.fn();
    const a = launch({ fromSpecies: 1, toSpecies: 2, fromName: 'BULBASAUR', skipAnimation: true, onComplete: cancelled });
    a.press('X');
    expect(a.scene.text.text).toBe('Huh? BULBASAUR stopped evolving!');
    a.press('Z');
    expect(cancelled).toHaveBeenCalledWith(false);

    const kept = jest.fn();
    const b = launch({ fromSpecies: 1, toSpecies: 2, skipAnimation: true, canCancel: false, onComplete: kept });
    b.press('X');
    expect(b.scene.state).toBe('intro');
    b.press('Z');
    b.press('Z');
    expect(kept).toHaveBeenCalledWith(true);
  });

  test('a missing sprite falls back to the unknown placeholder texture', () => {
    const { scene } = launch({ fromSpecies: 1, toSpecies: 2 });
    expect(scene.fromImage.texture).toBe('pokemon-front-1');
    expect(scene.toImage.texture).toBe('pokemon-front-0');
  });

  test('loads the music only when it is not cached; a failed image is remembered', () => {
    expect(launch({ fromSpecies: 1, toSpecies: 2 }).loaded).not.toContain('bgm-evolution');
    const { loaded, load, scene } = launch({ fromSpecies: 1, toSpecies: 2 }, { cached: false });
    expect(loaded).toContain('bgm-evolution');
    expect(loaded).not.toContain('pokemon-front-1'); // already loaded
    load.emit('loaderror', { key: 'pokemon-front-2' });
    expect(scene.failedTextures.has('pokemon-front-2')).toBe(true);
  });

  test('a click or the gamepad\'s A confirms; B cancels the morph', () => {
    const onComplete = jest.fn();
    const { scene, gamepad } = launch({ fromSpecies: 1, toSpecies: 2, onComplete });
    scene.input.emit('pointerdown');
    expect(scene.state).toBe('morph');
    gamepad.emit('down', null, { index: 3 }); // other buttons do nothing
    expect(scene.state).toBe('morph');
    gamepad.emit('down', null, { index: 1 });
    expect(scene.state).toBe('cancelled');
    gamepad.emit('down', null, { index: 0 });
    expect(onComplete).toHaveBeenCalledWith(false);
  });

  test('sparkles fly out during the morph and are removed when their tween ends', () => {
    const { scene, press, run, tweens } = launch({ fromSpecies: 1, toSpecies: 2 });
    press('Z');
    run(300);
    const sparkle = tweens.find(t => t.ease === 'Quad.easeOut');
    expect(sparkle).toBeTruthy();
    expect(() => sparkle.onComplete()).not.toThrow();
    expect(scene.state).toBe('morph');
  });

  test('a resize lays the scene out again; shutdown stops the music and the listeners', () => {
    const { scene, press, musicTrack } = launch({ fromSpecies: 1, toSpecies: 2 });
    const layout = jest.spyOn(scene, 'layout');
    scene.scale.emit('resize', { width: 1280, height: 720 });
    expect(layout).toHaveBeenCalledWith(1280, 720);
    press('Z');
    const stop = jest.spyOn(musicTrack(), 'stop');
    scene.events.emit('shutdown');
    expect(stop).toHaveBeenCalled();
    expect(scene.music).toBeNull();
  });
});
