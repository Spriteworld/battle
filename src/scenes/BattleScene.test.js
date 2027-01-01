import BattleScene, { SCENE_KEY } from './BattleScene.js';
import Battle from '../engine/Battle.js';
import BattleError from '../engine/core/BattleError.js';
import { configFromSetup } from '../dev/harness/HarnessApp.js';
import { presetById } from '../dev/harness/presets.js';
import { VOLUME_KEY } from './audio/volume.js';
import { itemName } from '../engine/text/messages.js';
import { getTheme } from './ui/themes.js';
import { attachFakeSystems } from './testing/fakeScene.testUtil.js';
import { startBattleMusic } from './battle/assets.js';
import DamageNumbers from './battle/DamageNumbers.js';
import BattleFieldView from './battle/BattleFieldView.js';

const configFor = id => configFromSetup(presetById(id));

/**
 * Launch the scene as Phaser would (init → preload → create) over fake systems.
 *
 * @param {object} data launch data; `preset` is a harness preset id for `battle`
 * @param {object} [fake] attachFakeSystems options
 */
function launch({ preset = 'wild-gen3', ...data } = {}, fake = {}) {
  const scene = new BattleScene();
  const h = attachFakeSystems(scene, fake);
  scene.init({ battle: data.battle ?? configFor(preset), ...data });
  scene.preload();
  scene.create();
  return h;
}

const finished = scene => scene.status.phase === 'ended' || scene.status.phase === 'error';

/**
 * Play until the battle ends: run the clock until only input is awaited, then press the key `policy` picks
 * (KeyZ by default, which confirms whatever is shown).
 *
 * @param {ReturnType<typeof launch>} h
 * @param {(scene: BattleScene, n: number) => string|null|undefined} [policy]
 */
async function playOut(h, policy = () => null, maxPresses = 3000) {
  const { scene, clock, press } = h;
  for (let n = 0; n < maxPresses; n++) {
    await clock.run({ until: () => finished(scene) });
    if (finished(scene)) return scene.status;
    press(policy(scene, n) ?? autoKey(scene, n));
  }
  throw new Error(`no end after ${maxPresses} presses (screen ${scene.status.screen})`);
}

/** Confirm, except on a move that can't be picked (no PP, disabled): move off it. */
function autoKey(scene, n) {
  const moves = scene.fight?.menu;
  if (scene.status.screen === 'fight' && scene.backButton?.lit) return 'ArrowDown'; // Up went past the moves
  if (scene.status.screen === 'fight' && moves?.visible && moves.items[moves.index]?.disabled) {
    return ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'][n % 4];
  }
  return 'KeyZ';
}

/** Wait until the scene asks for a screen. */
async function untilScreen(h, kind) {
  const met = await h.clock.run({ until: () => h.scene.status.screen === kind || finished(h.scene) });
  if (!met || h.scene.status.screen !== kind) throw new Error(`no ${kind} screen (at ${h.scene.status.screen})`);
}

/** The command menu's highlighted command. */
const command = scene => scene.commandMenu.items[scene.commandMenu.index]?.value;

/** Keys to move the command cursor onto `id` (FIGHT BAG / POKéMON RUN grid), then confirm. */
function pickCommand(scene, id) {
  if (!scene.commandMenu.visible) return 'KeyZ'; // a message waits first
  const ids = scene.commandMenu.items.map(i => i.value);
  const want = ids.indexOf(id);
  const at = scene.commandMenu.index;
  if (want < 0 || want === at) return 'KeyZ';
  if (want % 2 !== at % 2) return want % 2 > at % 2 ? 'ArrowRight' : 'ArrowLeft';
  return want > at ? 'ArrowDown' : 'ArrowUp';
}

/** A driver that plays a fixed script: `start` returns the first batch, each `submit` the next. */
function scripted(batches, party) {
  let i = 0;
  const responses = [];
  return {
    responses,
    start: () => batches[i++],
    submit(response) {
      responses.push(response);
      return batches[i++];
    },
    getState: () => ({ generation: 3, type: 'wild', sides: [{ party }, { party: [] }] }),
  };
}

const MOVES = [{ id: 'tackle', name: 'Tackle', type: 'NORMAL', pp: 1, maxPp: 35 },
  { id: 'growl', name: 'Growl', type: 'NORMAL', pp: 40, maxPp: 40 }];
const PARTY = [{ partyIndex: 0, name: 'TREECKO', species: 252, level: 5, hp: 10, maxHp: 20, moves: MOVES }];
const A = { battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, name: 'TREECKO', species: 252, level: 5, hp: 10, maxHp: 20,
  exp: 140, expLevel: 135, expNext: 179 };
const B = { battlerIndex: 1, side: 1, slot: 0, partyIndex: 0, name: 'POOCHYENA', species: 261, level: 3, hp: 12, maxHp: 12 };

/** Every step kind the scene plays, then a learn-move, a PP item and a catch prompt. */
const SCRIPT = [
  { events: [
    { type: 'battle:start', generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [] },
    { type: 'switch:in', ...B },
    { type: 'message', text: 'Wild POOCHYENA appeared!' },
    { type: 'switch:in', ...A },
    { type: 'ability:show', battlerIndex: 1, ability: 'RUN_AWAY' },
    { type: 'move:use', battlerIndex: 0, targets: [1], moveType: 'NORMAL' },
    { type: 'move:hit', battlerIndex: 0, target: 1, effectiveness: 2 },
    { type: 'damage', battlerIndex: 1, amount: 6, hp: 6, maxHp: 12, cause: 'move' },
    { type: 'stat:change', battlerIndex: 1, stat: 'ATK', stage: -1, delta: -1 },
    { type: 'status:set', battlerIndex: 1, status: 'POISON' },
    { type: 'volatile:add', battlerIndex: 0, tag: 'SUBSTITUTE' },
    { type: 'substitute:damage', battlerIndex: 0 },
    { type: 'volatile:remove', battlerIndex: 0, tag: 'SUBSTITUTE' },
    { type: 'types:change', battlerIndex: 1, types: ['FIRE'] },
    { type: 'boss:segment-break', battlerIndex: 1, segments: 2, shieldsLeft: 0 },
    { type: 'transform', battlerIndex: 1, species: 132, types: ['NORMAL'] },
    { type: 'weather:set', weather: 'RAIN' },
    { type: 'weather:end' },
    { type: 'exp:gain', battlerIndex: 0, side: 0, partyIndex: 0, exp: 170, expLevel: 135, expNext: 179 },
    { type: 'level:up', battlerIndex: 0, side: 0, partyIndex: 0, level: 6, hp: 13, maxHp: 23, exp: 190, expLevel: 179,
      expNext: 236, oldStats: { hp: 20, attack: 9 }, stats: { hp: 23, attack: 10 } },
    { type: 'switch:out', battlerIndex: 0 },
    { type: 'switch:in', ...A, level: 6 },
    { type: 'run:success', battlerIndex: 1 },
  ], request: { kind: 'learnMove', partyIndex: 0, battlerIndex: 0, pokemon: 'TREECKO', moveId: 'absorb', moveName: 'Absorb',
    moves: MOVES.map((m, index) => ({ ...m, index })) } },
  { events: [{ type: 'message', text: 'TREECKO learned ABSORB!' }], request: { kind: 'commands', turn: 2,
    bag: [{ item: 'ether', count: 1, use: 'pp', ppOne: true }],
    slots: [{ slot: 0, battlerIndex: 0, name: 'TREECKO', moves: MOVES.map((m, moveIndex) => ({ ...m, moveIndex })),
      switchOptions: [], canRun: true }] } },
  { events: [], request: { kind: 'catch', pokemon: { species: 261, name: 'POOCHYENA', level: 3 },
    trainers: [{ owner: 'a', name: 'POOCHYENA', balls: [{ item: 'poke_ball', count: 1 }] }] } },
  { events: [{ type: 'battle:end', outcome: 'win' }], request: { kind: 'end', result: { outcome: 'win' } } },
];

describe('BattleScene', () => {
  let errorSpy;
  beforeEach(() => { errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { errorSpy.mockRestore(); });

  test('init reads the launch data: driver, generation theme, volume, music', () => {
    const scene = new BattleScene();
    expect(scene.sys.settings.key).toBe(SCENE_KEY);
    attachFakeSystems(scene);
    scene.registry.set(VOLUME_KEY, { music: 0.3, sfx: 0.2 });
    scene.init({ battle: configFor('trainer-gen2'), speed: 2, textDelay: null, music: false });
    expect(scene.driver).toBeInstanceOf(Battle);
    expect(scene.generation).toBe(2);
    expect(scene.theme.key).toBe(getTheme(scene.theme.key).key);
    expect(scene.volume).toEqual({ music: 0.3, sfx: 0.2 });
    expect([scene.speed, scene.textDelay, scene._music]).toEqual([2, null, null]);
    expect(scene.status).toEqual({ phase: 'loading', screen: null, result: null, error: null });
    const driver = { start() {}, submit() {}, getState: () => ({ type: 'wild' }) };
    scene.init({ battle: driver });
    expect(scene.driver).toBe(driver);
    expect([scene.generation, scene.textDelay]).toEqual([3, 900]);
  });

  test('launch data formatText fills the game\'s placeholders in the trainer\'s name and every message', async () => {
    const formatText = jest.fn(t => `<${t}>`);
    const h = launch({ preset: 'trainer-gen3', formatText });
    expect(h.scene._enemyName).toMatch(/^<.+>$/);
    await h.clock.run({ until: () => h.scene.message.text !== '' });
    expect(h.scene.message.text).toMatch(/^<.+>$/);
    expect(formatText).toHaveBeenCalled();
  });

  test('no formatText: text is shown as given', async () => {
    const h = launch({ preset: 'trainer-gen3' });
    expect(h.scene._enemyName).not.toMatch(/^</);
    await h.clock.run({ until: () => h.scene.message.text !== '' });
    expect(h.scene.message.text).not.toMatch(/^</);
  });

  test('preload queues the field, the Pokémon, the theme, the music and the balls', () => {
    const scene = new BattleScene();
    const h = attachFakeSystems(scene, { textures: () => false, audio: () => false });
    scene.init({ battle: configFor('catch-gen3'), assets: { basePath: '/assets/', background: 'field' } });
    scene.preload();
    const keys = h.loaded.map(l => l.key);
    expect(keys).toEqual(expect.arrayContaining(['battle-bg-field', 'battle-base-field', 'ball-net']));
    expect(keys.some(k => k.startsWith('pokemon-front-'))).toBe(true);
    expect(keys.some(k => k.startsWith('bgm-'))).toBe(true);
    expect(h.loaded.every(l => l.url.startsWith('/assets/'))).toBe(true);
  });

  test('a wild single plays to the end on the confirm key alone', async () => {
    const onComplete = jest.fn();
    const h = launch({ preset: 'wild-gen3', onComplete });
    const complete = jest.fn();
    h.scene.game.events.on('battle-complete', complete);
    expect(h.camera.zoom).toBeGreaterThan(1);
    const status = await playOut(h);
    expect(status.phase).toBe('ended');
    expect(status.error).toBeNull();
    expect(status.result.outcome).toBeTruthy();
    expect(onComplete).toHaveBeenCalledWith(status.result);
    expect(complete).toHaveBeenCalledWith(status.result);
    expect(h.camera.faded).toEqual({ in: 300 });
    expect(h.tracks[0]).toMatchObject({ loop: true });
    expect(h.tracks.at(-1).playing).toBe(true); // to the end, until the scene goes
    h.scene.fadeMusic(250);
    h.scene.setVolume({ music: 1 }); // the option doesn't bring it back
    await h.clock.run({ until: () => !h.tracks.at(-1).playing });
    expect(h.tracks.at(-1)).toMatchObject({ playing: false, volume: 0 });
    expect(h.played.some(k => k.startsWith('se-'))).toBe(true);
  });

  test('a won trainer battle plays the victory music', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    const status = await playOut(h);
    expect(status.result.outcome).toBe('win');
    expect(h.tracks.at(-1).key).toMatch(/won/);
    expect(h.tracks.at(-1)).toMatchObject({ playing: true, loop: true });
  });

  test('music started before the scene (launch data bgm) carries on instead of starting again', async () => {
    const outside = attachFakeSystems(new BattleScene());
    const battle = configFor('wild-gen3');
    const bgm = startBattleMusic(outside.scene, { battle, volume: { music: 0.5, sfx: 1 } });
    expect(bgm).toMatchObject({ key: 'bgm-battle-wild', loop: true, volume: 0.5, playing: true });
    expect(startBattleMusic(outside.scene, { battle, music: false })).toBeNull();
    expect(startBattleMusic(attachFakeSystems(new BattleScene(), { audio: () => false }).scene, { battle })).toBeNull();

    const h = launch({ battle, bgm, volume: { music: 0.3, sfx: 1 } });
    await untilScreen(h, 'command');
    expect(h.tracks.filter(t => t.key.startsWith('bgm-'))).toEqual([]);
    expect(bgm.playing).toBe(true);
    expect(bgm.volume).toBeLessThanOrEqual(0.3); // the launch's volume, or quieter under a cry
    h.scene.events.emit('shutdown');
    expect(bgm.playing).toBe(false);
  });

  /** A wild battle whose one answer catches the wild Pokémon. */
  const caughtBattle = (result = {}) => scripted([
    { events: [{ type: 'battle:start', generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [] },
      { type: 'switch:in', ...B }, { type: 'switch:in', ...A }],
    request: { kind: 'learnMove', partyIndex: 0, battlerIndex: 0, pokemon: 'TREECKO', moveId: 'absorb',
      moveName: 'Absorb', moves: MOVES.map((m, index) => ({ ...m, index })) } },
    { events: [{ type: 'catch:success', target: 1 }, { type: 'message', text: 'Gotcha!' }, { type: 'battle:end', outcome: 'caught' }],
      request: { kind: 'end', result: { outcome: 'caught', catches: [{ spec: { species: 261 } }], ...result } } },
  ], PARTY);

  test('the learn-move screen shows the categories the battle gives, not the generation\'s', async () => {
    const leaf = { id: 'leaf blade', name: 'LEAF BLADE', type: 'GRASS', category: 'PHYSICAL', pp: 15, maxPp: 15 };
    const h = launch({ battle: scripted([
      { events: [{ type: 'battle:start', generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [] },
        { type: 'switch:in', ...B }, { type: 'switch:in', ...A }],
      request: { kind: 'learnMove', partyIndex: 0, battlerIndex: 0, pokemon: 'TREECKO', moveId: 'razor leaf', moveName: 'RAZOR LEAF',
        moveType: 'GRASS', moveCategory: 'PHYSICAL', movePp: 25, moves: [{ ...leaf, index: 0 }] } },
      { events: [], request: { kind: 'end', result: { outcome: 'won' } } },
    ], PARTY), speed: 4 });
    await untilScreen(h, 'confirm');
    h.press('KeyZ');
    await untilScreen(h, 'learnMove');
    expect(h.scene.learnMove.moves[0].category).toBe('physical');
    expect(h.scene.learnMove.newMove.category).toBe('physical');
  });

  test('a catch plays the caught fanfare as the ball locks, then its music', async () => {
    const h = launch({ battle: caughtBattle() });
    await playOut(h);
    expect(h.tracks.some(t => /won/.test(t.key))).toBe(false);
    const fanfare = h.tracks.find(t => t.key === 'bgm-caught');
    expect(fanfare.playing).toBe(true);
    expect(h.tracks.find(t => t.key === 'bgm-battle-wild')?.playing).not.toBe(true);
    fanfare.finish();
    expect(h.tracks.at(-1)).toMatchObject({ key: 'bgm-battle-caught', playing: true });
  });

  test('a catch plays the victory music when the game brings its own', async () => {
    const h = launch({ battle: caughtBattle(), music: { won: 'own-won' } });
    await playOut(h);
    const won = h.tracks.filter(t => /won/.test(t.key));
    expect(won).toHaveLength(1);
    expect(won[0].playing).toBe(true);
    expect(h.tracks.find(t => t.key === 'bgm-battle-wild')?.playing).not.toBe(true);
  });

  test('onCatch: the game asks about the catch before the battle is over, and can change it', async () => {
    const complete = jest.fn();
    const seen = [];
    const onCatch = jest.fn(async (entry, ui) => {
      expect(complete).not.toHaveBeenCalled();
      const yes = await ui.confirm('Name it?');
      await ui.away(async () => { seen.push(yes, ui.scene.controls.enabled); });
      entry.spec.nickname = 'POOCH';
    });
    const h = launch({ battle: caughtBattle(), onCatch, onComplete: complete });
    const screens = [];
    await playOut(h, (scene) => { screens.push(scene.status.screen); return null; });
    expect(screens).toContain('caught');
    expect(seen).toEqual([true, false]);
    expect(h.scene.controls.enabled).toBe(true);
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ catches: [{ spec: { species: 261, nickname: 'POOCH' } }] }));
  });

  test('onCatch: not asked in a scripted battle; one that fails does not hold up the end', async () => {
    const onCatch = jest.fn(async () => { throw new Error('boom'); });
    await playOut(launch({ battle: caughtBattle({ scripted: true }), onCatch }));
    expect(onCatch).not.toHaveBeenCalled();
    expect((await playOut(launch({ battle: caughtBattle(), onCatch }))).phase).toBe('ended');
    expect(onCatch).toHaveBeenCalledTimes(1);
  });

  test('Pokémon cry as they come out and as they faint, over quieter music', async () => {
    const h = launch({ preset: 'wild-gen3', speed: 4, volume: { music: 0.6, sfx: 1 } });
    const { scene } = h;
    const [mine, wild] = scene.driver.getState().sides.map(side => side.party[0].species);
    await untilScreen(h, 'command');
    const cries = () => h.played.filter(k => k.startsWith('cry-'));
    expect(cries()).toEqual([`cry-${wild}`, `cry-${mine}`]);
    const music = h.tracks.find(t => t.key.startsWith('bgm-'));
    scene._cry(scene.view.battlers[0]);
    expect(music.volume).toBeCloseTo(0.2);
    await h.clock.run({ until: () => music.volume > 0.5 });
    expect(music.volume).toBeCloseTo(0.6);

    const before = cries().length;
    await playOut(h);
    expect(cries().length).toBeGreaterThan(before);
    const heard = cries().length;
    scene._cry({ species: 25, ghost: true });
    expect(cries()).toHaveLength(heard);
  });

  test('two sent out together cry one after the other', async () => {
    const shortCries = async (preset) => {
      const h = launch({ preset, speed: 4 });
      const cry = jest.spyOn(h.scene, '_cry');
      await untilScreen(h, 'command');
      return cry.mock.calls.map(([, opts]) => !!opts?.short);
    };
    // Five wild ones at once, then the player's.
    expect(await shortCries('horde-gen3')).toEqual([true, true, true, true, false, false]);
    // Trainers send theirs out one at a time.
    expect(await shortCries('double-gen3')).toEqual([false, false, false, false]);
  });

  test('no music or sound effects when they are not loaded or muted', async () => {
    const h = launch({ preset: 'wild-gen3', speed: 4, volume: { music: 1, sfx: 0 } }, { audio: () => false });
    await playOut(h);
    expect(h.tracks).toEqual([]);
    expect(h.played).toEqual([]);
  });

  test('textDelay null waits for a key on every message', async () => {
    const h = launch({ preset: 'wild-gen3', textDelay: null });
    await h.clock.run();
    expect(h.scene.status.phase).toBe('playing');
    expect(h.scene.message._waiting ?? h.scene.message.visible).toBeTruthy();
    expect((await playOut(h)).phase).toBe('ended');
  });

  test('B on the commands of a wild battle moves to RUN; in a trainer battle it stays', async () => {
    const h = launch({ speed: 4 });
    await untilScreen(h, 'command');
    h.press('KeyX');
    await h.clock.run();
    expect(h.scene.status.screen).toBe('command');
    expect(command(h.scene)).toBe('run');

    const t = launch({ preset: 'trainer-gen3', speed: 4 });
    await untilScreen(t, 'command');
    t.press('KeyX');
    await t.clock.run();
    expect(command(t.scene)).toBe('fight');
  });

  test('backing out of menus: fight, party and a forbidden run in a trainer battle', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    const { scene, press, clock } = h;
    await untilScreen(h, 'command');
    expect(scene.message.text).toMatch(/What will/);
    expect(scene.infos[0]._bobTween).toBeTruthy();
    press('KeyZ'); // FIGHT
    await untilScreen(h, 'fight');
    expect(scene.fight.menu.visible).toBe(true);
    press('KeyX');
    await untilScreen(h, 'command');
    expect(scene.fight.menu.visible).toBe(false);
    press('ArrowDown'); // POKéMON
    press('KeyZ');
    await untilScreen(h, 'party');
    expect(scene.party.visible).toBe(true);
    press('KeyX');
    await untilScreen(h, 'command');
    expect(scene.party.visible).toBe(false);
    press('ArrowRight'); // RUN
    press('KeyZ');
    await clock.run();
    expect(scene.message.text).toMatch(/no running from a Trainer battle/);
    press('KeyZ');
    await clock.run();
    expect(command(scene)).toBe('run'); // the cursor stays where it was
    expect((await playOut(h, s => (s.status.screen === 'command' ? pickCommand(s, 'fight') : 'KeyZ'))).phase).toBe('ended');
  });

  test('a disabled pick is explained and asked again', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    press('ArrowDown');
    press('KeyZ');
    await untilScreen(h, 'party');
    press('ArrowUp'); // the Pokémon already in battle
    press('KeyZ'); // SHIFT / SUMMARY / CANCEL
    expect(scene.party.mode).toBe('menu');
    press('KeyZ'); // SHIFT
    await h.clock.run();
    expect(scene.message.text).toMatch(/already in battle/i);
    expect(scene.party.visible).toBe(false);
    press('KeyZ');
    await h.clock.run();
    expect(scene.status.screen).toBe('party');
    expect(scene.party.visible).toBe(true);
    press('KeyX');
    await untilScreen(h, 'command');
  });

  test('a shiny party Pokémon: its shiny icon is preloaded and its party card shows it', async () => {
    const battle = configFor('trainer-gen3');
    battle.player.party[1].shiny = true;
    const pre = launch({ battle, speed: 4 }, { textures: k => !k.startsWith('pokemon-icon') });
    const icons = pre.loaded.filter(l => l.key.startsWith('pokemon-icon')).map(l => [l.key, l.url.replace(/^.*?pokemon\//, 'pokemon/')]);
    expect(icons).toEqual(expect.arrayContaining([['pokemon-icon-1', 'pokemon/icons/1.png'], ['pokemon-icon-shiny-4', 'pokemon/icons/shiny/4.png']]));
    expect(icons.map(([k]) => k)).not.toContain('pokemon-icon-4');

    const h = launch({ battle, speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    press('ArrowDown');
    press('KeyZ');
    await untilScreen(h, 'party');
    const cards = scene.party.list.filter(o => o.constructor.name === 'MonCard' && o.visible);
    expect(cards.map(c => [c.mon.name, c.mon.shiny, c._icon.texture.key])).toEqual([
      ['BULBASAUR', false, 'pokemon-icon-1'], ['CHARMANDER', true, 'pokemon-icon-shiny-4'], ['SQUIRTLE', false, 'pokemon-icon-7'],
    ]);
    press('KeyX');
    await untilScreen(h, 'command');
  });

  test('SUMMARY shows a party Pokémon\'s moves and stats, then comes back to the party', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    press('ArrowDown');
    press('KeyZ');
    await untilScreen(h, 'party');
    press('KeyZ');
    press('ArrowDown'); // SUMMARY
    press('KeyZ');
    await h.clock.run();
    expect(scene.party.mode).toBe('summary');
    expect(scene.party.summary.visible).toBe(true);
    press('ArrowRight');
    expect(scene.party.summary.page).toBe('stats');
    press('KeyX');
    expect(scene.party.mode).toBe('list');
    expect(scene.status.screen).toBe('party');
    press('KeyX');
    await untilScreen(h, 'command');
    expect(scene.party.visible).toBe(false);
  });

  test('SUMMARY → MOVES reorders the active Pokémon\'s moves in the battle, and FIGHT shows the new order', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    const ids = () => scene.driver.getState().sides[0].party[0].moves.map(m => m.id);
    const before = ids();
    press('ArrowDown');
    press('KeyZ');
    await untilScreen(h, 'party');
    press('ArrowUp'); // the Pokémon in battle
    press('KeyZ');
    press('ArrowDown'); // SUMMARY
    press('KeyZ');
    await h.clock.run();
    press('ArrowRight'); press('ArrowRight'); // MOVES
    expect(scene.party.summary.page).toBe('moves');
    press('KeyZ'); // pick the first move
    press('KeyZ'); // take it up
    press('ArrowDown');
    press('KeyZ'); // swap with the second
    expect(ids()).toEqual([before[1], before[0], ...before.slice(2)]);
    press('KeyX'); press('KeyX'); // put the pick down, close the summary
    press('KeyX'); // back to the commands
    await untilScreen(h, 'command');
    press('ArrowUp'); press('ArrowLeft'); // FIGHT
    press('KeyZ');
    await untilScreen(h, 'fight');
    expect(scene.fight._details.map(d => d.name)).toEqual(
      scene.driver.getState().sides[0].party[0].moves.map(m => m.name.toUpperCase()));
    expect(scene.driver.serialize().commandLog).toEqual([{ swapMoves: { partyIndex: 0, a: 0, b: 1 } }]);
  });

  test('a double battle asks for targets, which cycle with the arrows', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    const { scene } = h;
    let targeted = 0;
    const status = await playOut(h, (s) => {
      if (s.status.screen === 'target') {
        targeted++;
        expect(s.field._blink).toBeTruthy();
        return targeted % 3 === 1 ? 'ArrowLeft' : targeted % 3 === 2 ? 'ArrowRight' : 'KeyZ';
      }
      return 'KeyZ';
    });
    expect(status.phase).toBe('ended');
    expect(targeted).toBeGreaterThan(0);
    expect(scene.field._blink).toBeNull();
    expect(scene.layout.format).toBe('double');
  });

  test('the second Pokémon\'s command menu backs out to the first one\'s', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    const first = scene.message.text;
    press('KeyX'); // the first can't go back
    await h.clock.run();
    expect(scene.message.text).toBe(first);
    press('KeyZ'); // FIGHT
    await untilScreen(h, 'fight');
    press('KeyZ');
    await h.clock.run({ until: () => scene.status.screen === 'target' || scene.message.text !== first });
    if (scene.status.screen === 'target') press('KeyZ');
    await h.clock.run({ until: () => scene.status.screen === 'command' && scene.message.text !== first });
    expect(scene.message.text).not.toBe(first);
    press('KeyX');
    await h.clock.run({ until: () => scene.message.text === first });
    expect(scene.status.screen).toBe('command');
  });

  test('a target screen backs out to the move list', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    await untilScreen(h, 'command');
    h.press('KeyZ');
    await untilScreen(h, 'fight');
    let sawTarget = false;
    for (let i = 0; i < 4 && !sawTarget; i++) {
      h.press('KeyZ');
      await h.clock.run({ until: () => h.scene.status.screen === 'target' });
      if (h.scene.status.screen === 'target') sawTarget = true;
    }
    expect(sawTarget).toBe(true);
    h.press('KeyX');
    await untilScreen(h, 'fight');
  });

  test('the arrow keys reach BACK: over the moves, and past the first or last target', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    const { scene, press } = h;
    await untilScreen(h, 'command');
    press('KeyZ');
    await untilScreen(h, 'fight');
    press('ArrowUp');
    expect(scene.backButton.lit).toBe(true);
    press('KeyZ');
    await untilScreen(h, 'command');
    expect(scene.backButton.visible).toBe(false);

    const ask = (...codes) => {
      scene.backButton.setVisible(true);
      const picked = scene._targetScreen({ kind: 'ballTarget', targets: [1, 3] });
      codes.forEach(press);
      return { lit: scene.backButton.lit, blinking: !!scene.field._blink, picked };
    };
    for (const codes of [['ArrowUp'], ['ArrowDown', 'ArrowDown']]) {
      const { lit, blinking, picked } = ask(...codes);
      expect([lit, blinking]).toEqual([true, false]);
      press('KeyZ');
      expect([1, 3]).not.toContain(await picked);
    }
    for (const [codes, target] of [[['ArrowUp', 'ArrowDown'], 1], [['ArrowUp', 'ArrowUp'], 3], [['ArrowLeft'], 3], [['ArrowRight', 'ArrowDown', 'ArrowLeft'], 3]]) {
      const { lit, blinking, picked } = ask(...codes);
      expect([lit, blinking]).toEqual([false, true]);
      press('KeyZ');
      expect(await picked).toBe(target);
    }
  });

  test('the target screen says how the move does against each foe, as far as the player may know', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    const { scene } = h;
    await untilScreen(h, 'command');
    const { battlers } = scene.view;
    battlers[1].types = ['WATER'];
    battlers[3].types = ['GROUND'];
    const said = (effectiveness) => {
      scene._data.effectiveness = effectiveness;
      scene._targetScreen({ kind: 'target', move: { id: 'thunderbolt', type: 'ELECTRIC' },
        targets: [1, 3, 2].map(battlerIndex => ({ battlerIndex })) });
      const lines = [1, 3, 2].map(() => {
        const [, note = null] = scene.message.text.split('\n');
        h.press('ArrowRight');
        return note;
      });
      h.press('KeyX');
      return lines;
    };
    expect(said(true)).toEqual(['Super effective', 'No effect', null]); // the ally isn't rated
    expect(said(false)).toEqual([null, null, null]);
    battlers[1].species = 7;
    battlers[3].species = 27;
    expect(said(species => species === 27)).toEqual([null, 'No effect', null]);
  });

  test('the mouse works too: click FIGHT and a move, hover and click a target, right-click to go back', async () => {
    const h = launch({ preset: 'double-gen3', speed: 4 });
    const { scene } = h;
    const zone = (menu, i) => menu.list.find(o => o.itemIndex === i && o.visible);
    const centre = (box) => ({ worldX: box.x + box.spot.width / 2, worldY: box.y + box.spot.height / 2, button: 0 });
    await untilScreen(h, 'command');
    zone(scene.commandMenu, 0).emit('pointerdown', { button: 0 }); // FIGHT
    await untilScreen(h, 'fight');
    let sawTarget = false;
    for (let i = 0; i < 4 && !sawTarget; i++) {
      zone(scene.fight.menu, i).emit('pointerdown', { button: 0 });
      await h.clock.run({ until: () => scene.status.screen === 'target' || scene.status.screen === 'command' });
      sawTarget = scene.status.screen === 'target';
      if (!sawTarget) zone(scene.commandMenu, 0).emit('pointerdown', { button: 0 });
      if (!sawTarget) await untilScreen(h, 'fight');
    }
    expect(sawTarget).toBe(true);
    // Hovering the other enemy's box moves the blink there; a right click backs out to the moves.
    const enemies = [1, 3].filter(bi => scene.infos[bi]?.visible);
    const blinking = bi => scene.field._blink?.sprites.includes(scene.field.sprites[bi]);
    const other = enemies.find(bi => !blinking(bi));
    expect(other).toBeDefined();
    scene.input.emit('pointermove', centre(scene.infos[other]));
    expect(blinking(other)).toBe(true);
    scene.input.emit('pointerdown', { button: 2, rightButtonDown: () => true });
    await untilScreen(h, 'fight');
    // Back in: a left click on the box picks that target and the turn goes on.
    zone(scene.fight.menu, scene.fight.menu.index).emit('pointerdown', { button: 0 });
    await untilScreen(h, 'target');
    scene.input.emit('pointerdown', centre(scene.infos[other]));
    await h.clock.run({ until: () => scene.status.screen !== 'target' });
    expect(scene.status.screen).not.toBe('target');
  });

  test('a ghost: its picture and name, unveiled only with the SILPH SCOPE', async () => {
    const shown = async (preset) => {
      const h = launch({ preset, speed: 4 });
      await untilScreen(h, 'command');
      return [h.scene.field.sprites[1].texture.key, h.scene.view.battlers[1].name];
    };
    expect(await shown('ghost-gen3')).toEqual(['pokemon-front-ghost', 'GHOST']);
    const [key, name] = await shown('ghost-scope-gen3');
    expect(key).toMatch(/105/);
    expect(name).toBe('MAROWAK');
  });

  test('a Safari Zone battle: the player on the field, the ball box, a rock and a ball, then running', async () => {
    const h = launch({ preset: 'safari-gen3', speed: 4 });
    const { scene } = h;
    await untilScreen(h, 'safari');
    expect(scene.field.player.visible).toBe(true);
    expect(scene.field.sprites[0]).toBeUndefined(); // no Pokémon of the player's
    expect(scene.infos[0]?.visible ?? false).toBe(false);
    h.press('KeyX');
    await h.clock.run();
    expect(command(scene)).toBe('run');
    h.press('ArrowUp');
    h.press('ArrowLeft');
    expect(scene.safariBox.balls).toBe(30);
    expect(scene.commandMenu.items.map(i => i.label)).toEqual(['BALL', 'BAIT', 'ROCK', 'RUN']);
    scene.setTheme('light');
    // Keep the wild Pokémon there and the ball failing: the battle's own rolls would do either.
    const battle = scene.driver;
    for (let i = 0; i < 4; i++) battle.rng.force('safariFlee', 0xffff);
    const choose = async (id) => {
      for (let i = 0; i < 40 && scene.status.phase === 'input' && scene.status.screen === 'safari'; i++) {
        h.press(pickCommand(scene, id));
        await h.clock.run({ until: () => true });
      }
      await untilScreen(h, 'safari');
    };
    await choose('rock');
    battle.rng.force('catch', 0xffff);
    await choose('ball');
    expect(scene.safariBox.balls).toBe(29);
    expect(await playOut(h, s => (s.status.screen === 'safari' ? pickCommand(s, 'run') : null)))
      .toMatchObject({ phase: 'ended', error: null, result: { outcome: 'run', safariBalls: 29 } });
  });

  test('the mouse has a way back everywhere: the keys box in the bag, BACK leaves the fight menu', async () => {
    const h = launch({ preset: 'catch-gen3', speed: 4 });
    const { scene } = h;
    const zone = (menu, i) => menu.list.find(o => o.itemIndex === i && o.visible);
    await untilScreen(h, 'command');
    const backZone = scene.backButton.list.find(o => o.constructor.name === 'Zone');
    expect(scene.backButton.visible).toBe(false); // the first command screen has nowhere to go back to
    zone(scene.commandMenu, 1).emit('pointerdown', { button: 0 }); // BAG
    await untilScreen(h, 'bag');
    expect(scene.bag.visible).toBe(true);
    expect(scene.backButton.visible).toBe(false); // the bag has its own way back
    scene.bag._zones[3].emit('pointerdown', { button: 0 }); // X  BACK
    await untilScreen(h, 'command');
    zone(scene.commandMenu, 0).emit('pointerdown', { button: 0 }); // FIGHT
    await untilScreen(h, 'fight');
    expect(scene.backButton.visible).toBe(true);
    backZone.emit('pointerdown', { button: 0 });
    await untilScreen(h, 'command');
    expect(scene.backButton.visible).toBe(false);
    expect(scene.fight.menu.visible).toBe(false);
  });

  test('throwing balls from the bag at a wild Pokémon until it is caught', async () => {
    const h = launch({ preset: 'catch-gen3', speed: 4 });
    const { scene } = h;
    let bagged = 0;
    const status = await playOut(h, (s) => {
      if (s.status.screen === 'command') return pickCommand(s, 'bag');
      if (s.status.screen === 'bag') {
        bagged++;
        expect(s.bag.visible).toBe(true);
        return 'KeyZ';
      }
      return 'KeyZ';
    });
    expect(bagged).toBeGreaterThan(0);
    expect(status.result.caught ?? status.result.outcome).toBeTruthy();
    expect(h.played).toEqual(expect.arrayContaining(['se-ball_throw', 'se-ball_open', 'se-ball_bounce_4']));
  });

  test('a ball at a trainer\'s Pokémon is blocked', async () => {
    const h = launch({ preset: 'catch-trainer', speed: 4 });
    let thrown = false;
    const status = await playOut(h, (s) => {
      if (s.status.screen === 'command' && !thrown) return pickCommand(s, 'bag');
      if (s.status.screen === 'bag') { thrown = true; return 'KeyZ'; }
      if (s.status.screen === 'command') return pickCommand(s, 'fight');
      return 'KeyZ';
    });
    expect(thrown).toBe(true);
    expect(status.phase).toBe('ended');
  });

  test('backing out of the bag', async () => {
    const h = launch({ preset: 'catch-gen3', speed: 4 });
    await untilScreen(h, 'command');
    h.press('ArrowRight');
    h.press('KeyZ');
    await untilScreen(h, 'bag');
    expect(h.scene.bag.visible).toBe(true);
    h.press('KeyX');
    await untilScreen(h, 'command');
    expect(h.scene.bag.visible).toBe(false);
  });

  test('a horde\'s five Pokémon slide in together; a trainer\'s come out one at a time', async () => {
    const peakSendOuts = async (preset) => {
      let inFlight = 0;
      let peak = 0;
      const real = BattleFieldView.prototype.sendOut;
      const spy = jest.spyOn(BattleFieldView.prototype, 'sendOut').mockImplementation(async function (...args) {
        peak = Math.max(peak, ++inFlight);
        try {
          return await real.apply(this, args);
        } finally {
          inFlight--;
        }
      });
      try {
        const h = launch({ preset, speed: 8 });
        await untilScreen(h, 'command');
        return { peak, h };
      } finally {
        spy.mockRestore();
      }
    };
    const horde = await peakSendOuts('horde-gen3');
    expect(horde.peak).toBe(5);
    const enemyBoxes = Object.entries(horde.h.scene.infos).filter(([bi]) => Number(bi) % 2 === 1);
    expect(enemyBoxes.filter(([, box]) => box.visible)).toHaveLength(5);
    expect((await peakSendOuts('double-gen3')).peak).toBe(1);
  });

  test('the formats with boss bars, raids, hordes and triples all play out', async () => {
    for (const preset of ['boss-gen3', 'raid-gen3', 'horde-catch-any-gen3', 'triple-gen3']) {
      const h = launch({ preset, speed: 8 });
      const status = await playOut(h);
      expect([preset, status.phase, status.error]).toEqual([preset, 'ended', null]);
    }
  });

  test('more presets: weather, status, abilities, generations', async () => {
    for (const preset of ['weather-rain', 'status-burn-toxic', 'volatile-seed-bind', 'wild-gen1', 'trainer-ai-gen3',
      'double-gen3-weather', 'catch-exp-gen3']) {
      const h = launch({ preset, speed: 8 });
      const status = await playOut(h);
      expect([preset, status.phase, status.error]).toEqual([preset, 'ended', null]);
    }
  });

  test('indicators: ball trays, types, weather seeded from the config, then synced after each event', async () => {
    const h = launch({ preset: 'weather-rain', speed: 8 });
    const { scene } = h;
    await untilScreen(h, 'command');
    expect(scene.weatherView.weather).toBe('RAIN');
    expect(scene.weatherView.chip.visible).toBe(true);
    expect(scene.huds[0].tray.visible).toBe(true);
    expect(scene.huds[1].tray.visible).toBe(true); // a trainer's party shows
    expect(scene.huds[0].balls.map(b => b.state)).toEqual(['ok', 'empty', 'empty', 'empty', 'empty', 'empty']);
    expect(scene.huds[1].balls.filter(b => b.state === 'ok')).toHaveLength(2);
    // The trainer's name leads the tray, and the row sits above the enemy's box.
    expect(scene.huds[1].trainerName).toBe('SWIMMER');
    expect(scene.huds[1].y + scene.layout.huds[1].height).toBeLessThanOrEqual(scene.infos[1].y);
    expect(scene.huds[0].trainerName).toBe(null);
    expect(scene.infos[0].types).toEqual(['WATER', 'ICE']);
    expect(scene.infos[1].types).toEqual(['FIRE']);
    await playOut(h);
  });

  test('launch data playerName leads the player\'s tray too (formatted like the trainer\'s)', async () => {
    const h = launch({ preset: 'weather-rain', speed: 8, playerName: 'Alice {x}', formatText: t => t.replace('{x}', 'B.') });
    await untilScreen(h, 'command');
    expect(h.scene.huds[0].trainerName).toBe('Alice B.');
    expect(h.scene.huds[1].trainerName).toBe('SWIMMER');
    const hud = h.scene.huds[0];
    // The player's tray runs left, so the name pushes it further left; the balls stay after the name.
    expect(hud.tray.x).toBe(-hud._window.windowWidth);
    expect(hud._ballAt(0)[0]).toBeGreaterThan(hud._name.displayWidth);
    await playOut(h);
  });

  test('a wild battle shows no enemy tray', async () => {
    const h = launch({ preset: 'wild-gen3', speed: 8 });
    await untilScreen(h, 'command');
    expect(h.scene.huds[1].tray.visible).toBe(false);
    expect(h.scene.huds[0].tray.visible).toBe(true);
    expect(h.scene.huds[1].trainerName).toBe(null);
    expect(h.scene.huds[1].y).toBeGreaterThan(h.scene.infos[1].y); // conditions under the box
    await playOut(h);
  });

  test('Reflect goes up on the field and in the HUD row', async () => {
    const h = launch({ preset: 'field-screens', speed: 8 });
    const { scene } = h;
    await untilScreen(h, 'command');
    h.press('KeyZ');
    await untilScreen(h, 'fight');
    h.press('ArrowRight');
    expect(scene.fight.menu.items[scene.fight.menu.index].label).toMatch(/REFLECT/i);
    h.press('KeyZ');
    await h.clock.run({ until: () => scene.sideFx.ids.includes('side:0:REFLECT') });
    expect(scene.huds[0].chips.map(c => c.key)).toContain('REFLECT');
    await playOut(h);
  });

  test('setFov applies at once on a menu, and after the step during an animation', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 }, { width: 1920, height: 1080 });
    const { scene, clock } = h;
    scene.setFov(5); // before the field: just the message box
    expect(scene.fov).toBe(5);
    await untilScreen(h, 'command');
    const before = scene.layout;
    scene.setFov(10);
    expect(scene.layout).not.toBe(before);
    expect(scene.layout.full.width).toBeGreaterThan(before.full.width);
    expect(scene.commandMenu.x).toBe(scene.layout.command.x);
    h.press('KeyZ');
    await untilScreen(h, 'fight');
    h.press('KeyZ');
    await clock.run({ until: () => scene.status.phase === 'playing' && !scene._quiet && clock.pending > 0 });
    scene.setFov(0);
    expect(scene._pendingFov).toBe(0);
    await clock.run({ until: () => scene._pendingFov == null });
    expect(scene.fov).toBe(0);
    await playOut(h);
  });

  test('setTheme re-skins every widget mid-battle', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    await untilScreen(h, 'command');
    const other = getTheme(h.scene.theme.key === 'light' ? 'dark' : 'light');
    h.scene.setTheme(other.key);
    expect(h.scene.theme.key).toBe(other.key);
    expect(h.scene.infos[0]._window.theme.key).toBe(other.key);
    expect(h.scene.commandMenu._theme.key).toBe(other.key);
    expect(h.scene.huds[0]._theme.key).toBe(other.key);
    expect(h.scene.weatherView.chip._theme.key).toBe(other.key);
    expect(h.scene.tooltip._theme.key).toBe(other.key);
    await playOut(h);
  });

  test('setSpeed: scales the scene clock and tweens from the launch speed; a restart starts from its own', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 2 });
    await untilScreen(h, 'command');
    expect(h.scene.currentSpeed).toBe(2);
    h.scene.setSpeed(8);
    expect([h.scene.time.timeScale, h.scene.tweens.timeScale, h.scene.currentSpeed]).toEqual([4, 4, 8]);
    h.scene.setSpeed(1);
    expect([h.scene.time.timeScale, h.scene.tweens.timeScale]).toEqual([0.5, 0.5]);
    h.scene.setSpeed(0).setSpeed('fast');
    expect(h.scene.currentSpeed).toBe(1);
    h.scene.create();
    expect([h.scene.time.timeScale, h.scene.tweens.timeScale, h.scene.currentSpeed]).toEqual([1, 1, 2]);
  });

  test('setPaused: pauses the scene and its sound, resumes both; a shutdown while paused gives the sound back', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    await untilScreen(h, 'command');
    expect(h.scene.paused).toBe(false);
    h.scene.setPaused(true).setPaused(true);
    expect([h.scene.paused, h.scene.sys.isPaused(), h.scene.sound.paused]).toEqual([true, true, true]);
    h.scene.setPaused(false);
    expect([h.scene.paused, h.scene.sound.paused]).toEqual([false, false]);
    h.scene.setPaused(true);
    h.scene.events.emit('shutdown');
    expect(h.scene.sound.paused).toBe(false);
  });

  test('volume: setVolume changes the music at once; the registry drives a scene launched without one', async () => {
    const h = launch({ preset: 'trainer-gen3', speed: 4 });
    await untilScreen(h, 'command');
    const bgm = h.tracks[0];
    h.scene.setVolume({ music: 0.25 });
    expect(bgm.volume).toBe(0.25);
    h.scene.registry.set(VOLUME_KEY, { music: 0.5, sfx: 0.5 });
    h.scene.registry.set(VOLUME_KEY, { music: 0.1, sfx: 0.5 });
    expect(bgm.volume).toBe(0.1);
    h.scene.events.emit('shutdown');
    h.scene.registry.set(VOLUME_KEY, { music: 0.9, sfx: 0.5 });
    expect(bgm.volume).toBe(0.1);
    expect(bgm.playing).toBe(false);

    const own = launch({ preset: 'trainer-gen3', volume: { music: 0.4, sfx: 1 } });
    await untilScreen(own, 'command');
    own.scene.registry.set(VOLUME_KEY, { music: 0.5 });
    own.scene.registry.set(VOLUME_KEY, { music: 0.6 });
    expect(own.scene.volume.music).toBe(0.4);
  });

  test('a resize re-fits the camera', async () => {
    const h = launch({ preset: 'wild-gen3' });
    const zoom = h.camera.zoom;
    h.scene.scale.width = 1920;
    h.scene.scale.height = 1080;
    h.scene.scale.emit('resize');
    expect(h.camera.zoom).toBe(zoom * 2);
  });

  test('an engine refusal is said and the turn asked again', async () => {
    const battle = new Battle(configFor('wild-gen3'));
    let refused = 0;
    const driver = {
      start: () => battle.start(),
      getState: () => battle.getState(),
      submit(response) {
        if (refused++ === 0) throw new BattleError('That won\'t work now.');
        return battle.submit(response);
      },
    };
    const h = launch({ battle: driver, speed: 4 });
    await untilScreen(h, 'command');
    h.press('KeyZ');
    await untilScreen(h, 'fight');
    h.press('KeyZ');
    await h.clock.run();
    expect(h.scene.message.text).toBe('That won\'t work now.');
    expect(refused).toBe(1);
    h.press('KeyZ');
    await untilScreen(h, 'command');
    expect((await playOut(h)).phase).toBe('ended');
  });

  test('any other error stops the scene with status error', async () => {
    const driver = { start() { throw new Error('boom'); }, submit() {}, getState: () => ({ generation: 3 }) };
    const h = launch({ battle: driver });
    await h.clock.run({ until: () => finished(h.scene) });
    expect(h.scene.status.phase).toBe('error');
    expect(h.scene.status.error).toMatch(/boom/);
    expect(errorSpy).toHaveBeenCalled();
  });

  test('a screen the scene has no UI for is an error', async () => {
    const h = launch({ preset: 'wild-gen3' });
    await expect(h.scene._showScreen({ kind: 'nope' })).rejects.toThrow(/no UI for screen nope/);
  });
  test('a scripted battle: every kind of step, then learning a move, a PP item and a catch prompt', async () => {
    const driver = scripted(SCRIPT, PARTY);
    const h = launch({ battle: driver, speed: 4 });
    const { scene, press, clock } = h;
    await untilScreen(h, 'confirm'); // whether to make room comes before the moves
    expect(scene.learnMove.visible).toBe(false);
    press('KeyZ');
    await untilScreen(h, 'learnMove');
    expect(scene.learnMove.prompt).toBe('Forget TACKLE for ABSORB?');
    expect(scene.learnMove.moves.map(m => m.name)).toEqual(['TACKLE', 'GROWL']);
    expect(scene.learnMove.newMove).toMatchObject({ name: 'ABSORB', type: 'GRASS', power: 20 });
    expect(scene.infos[0].list.find(o => o.text === 'Lv6')).toBeTruthy();
    expect(scene.field.sprites[1].visible).toBe(false); // it fled
    expect(scene.weatherView.tint.fillAlpha).toBe(0);
    expect(h.played).toEqual(expect.arrayContaining(['se-hit_strong', 'se-stat_down', 'se-level_up']));

    press('KeyX'); // giving up asks first …
    await untilScreen(h, 'confirm');
    expect(scene.yesNo.visible).toBe(true);
    press('KeyX'); // … backing out asks again
    await untilScreen(h, 'confirm');
    press('KeyZ');
    await untilScreen(h, 'learnMove');
    press('ArrowDown');
    press('ArrowDown');
    press('KeyZ'); // the new move: give up?
    await untilScreen(h, 'confirm');
    press('ArrowDown');
    press('KeyZ'); // NO
    await untilScreen(h, 'confirm');
    press('KeyZ');
    await untilScreen(h, 'learnMove');
    press('KeyZ'); // forget Tackle
    await untilScreen(h, 'command');
    expect(driver.responses[0]).toEqual({ forget: 0 });

    press('KeyX'); // the first command can't go back: the cursor goes to RUN
    await clock.run();
    expect(scene.status.screen).toBe('command');
    press('ArrowUp');
    press('KeyZ');
    await untilScreen(h, 'bag');
    press('KeyZ'); // Ether
    await untilScreen(h, 'party');
    press('KeyZ');
    await untilScreen(h, 'ppMove');
    expect(scene.message.text).toMatch(/Restore which move/);
    expect(scene.listMenu.items.map(i => i.detail)).toEqual(['1/35', '40/40']);
    press('KeyX');
    await untilScreen(h, 'party');
    press('KeyZ');
    await untilScreen(h, 'ppMove');
    press('KeyZ');
    await untilScreen(h, 'catch');
    expect(driver.responses[1]).toEqual({ commands: [{ type: 'item', slot: 0, item: 'ether', target: 0, moveIndex: 0 }] });
    expect(scene.message.text).toMatch(/POOCHYENA, throw a BALL/);
    expect(scene.listMenu.items.map(i => i.label)).toEqual([itemName('poke_ball', 3), 'DON\'T THROW']);
    press('KeyX'); // the only trainer: cancel means don't throw
    expect((await playOut(h)).result).toEqual({ outcome: 'win' });
    expect(driver.responses[2]).toEqual({ catches: [{ owner: 'a', item: null }] });
  });

  describe('move animations', () => {
    /** Every move has an animation: one empty frame. */
    const json = new Proxy({}, { get: (_, key) => (key === 'move-anims'
      ? ['tackle', 'scratch', 'ember', 'growl', 'tail-whip', 'focus-energy'] : [{ graphic: '', frames: [[]], events: {} }]) });

    async function calls(data) {
      const h = launch({ preset: 'wild-gen3', music: false, ...data }, { json });
      await untilScreen(h, 'command');
      const { field } = h.scene;
      const played = jest.spyOn(field, 'moveAnim');
      const lunged = jest.spyOn(field, 'lunge');
      await playOut(h);
      return { played, lunged };
    }

    test('a move plays its animation, with who used it on whom', async () => {
      const { played, lunged } = await calls();
      expect(played).toHaveBeenCalled();
      expect(played.mock.calls.every(([, o]) => o.targets.length && o.user != null)).toBe(true);
      expect(lunged).not.toHaveBeenCalled();
    });

    test('moveAnimations false: the user lunges', async () => {
      const { played, lunged } = await calls({ moveAnimations: false });
      expect(played).not.toHaveBeenCalled();
      expect(lunged).toHaveBeenCalled();
    });
  });

  test('damage numbers: every HP change splashes its number, an attack\'s with the hit\'s crit and effectiveness', async () => {
    const pop = jest.spyOn(DamageNumbers.prototype, 'pop');
    const turn = [
      { type: 'move:use', battlerIndex: 0, targets: [1], moveType: 'NORMAL' },
      { type: 'move:hit', battlerIndex: 0, target: 1, crit: true, effectiveness: 2 },
      { type: 'damage', battlerIndex: 1, amount: 7, hp: 5, maxHp: 12, cause: 'move' },
      { type: 'damage', battlerIndex: 0, amount: 2, hp: 8, maxHp: 20, cause: 'recoil' },
      { type: 'damage', battlerIndex: 1, amount: 1, hp: 4, maxHp: 12, cause: 'poison' },
      { type: 'heal', battlerIndex: 1, amount: 3, hp: 7, maxHp: 12, cause: 'item' },
    ];
    const batches = [
      { events: [
        { type: 'battle:start', generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [] },
        { type: 'switch:in', ...B },
        { type: 'switch:in', ...A },
        ...turn,
        { type: 'battle:end', outcome: 'win' },
      ], request: { kind: 'end', result: { outcome: 'win' } } },
    ];
    try {
      const h = launch({ battle: scripted(batches, PARTY), speed: 4 });
      let shown = null;
      await h.clock.run({ until: () => { shown ??= h.scene.damageNumbers?.count(1) ? 1 : null; return finished(h.scene); } });
      expect(pop.mock.calls.map(([bi, sprite, hit]) => [bi, sprite === h.scene.field.sprites[bi], hit])).toEqual([
        [1, true, { amount: 7, style: 'attack', crit: true, effectiveness: 2 }],
        [0, true, { amount: 2, style: 'plain' }], // the recoil: no crit or effectiveness of its own
        [1, true, { amount: 1, style: 'plain' }],
        [1, true, { amount: 3, style: 'heal' }],
      ]);
      expect(shown).toBe(1);

      pop.mockClear();
      const off = launch({ battle: scripted(batches, PARTY), speed: 4, damageNumbers: false });
      await off.clock.run({ until: () => finished(off.scene) });
      expect(off.scene.status.error).toBeNull();
      expect(pop).not.toHaveBeenCalled();
    } finally {
      pop.mockRestore();
    }
  });

  test('a Terastallized Pokémon\'s box shows its Tera type and a TERA pill in that type\'s colour, on both sides', async () => {
    const batches = [
      { events: [
        { type: 'battle:start', generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [] },
        { type: 'switch:in', ...B, types: ['DARK'] },
        { type: 'switch:in', ...A, types: ['GRASS'] },
        { type: 'tera:activate', battlerIndex: 0, teraType: 'FIRE', types: ['FIRE'] },
        { type: 'message', text: 'TREECKO has Terastallized into the FIRE type!' },
        { type: 'tera:activate', battlerIndex: 1, teraType: 'STELLAR', types: ['DARK'] },
        { type: 'message', text: 'Foe POOCHYENA has Terastallized into the STELLAR type!' },
        { type: 'battle:end', outcome: 'win' },
      ], request: { kind: 'end', result: { outcome: 'win' } } },
    ];
    const h = launch({ battle: scripted(batches, PARTY), speed: 4 });
    const { infos } = h.scene;
    const tera = bi => infos[bi].pills.find(p => p.label === 'TERA');
    let seen = null;
    await h.clock.run({ ms: 60000, until: () => {
      if (!seen && tera(0) && tera(1)) seen = { types: [infos[0].types, infos[1].types], pills: [tera(0), tera(1)] };
      return finished(h.scene);
    } });
    expect(h.scene.status.error).toBeNull();
    expect(seen.types).toEqual([['FIRE'], ['DARK']]);
    expect(seen.pills.map(p => [p.color, p.tooltip])).toEqual([
      [0xf08030, 'Terastallized: Fire type'], [0xffffff, 'Terastallized: Stellar type']]);
    expect(infos[0]._pillObjs[0].visible).toBe(true);
  });

  test('waits for the theme font when there is a document', async () => {
    const load = jest.fn(() => Promise.reject(new Error('offline')));
    global.document = { fonts: { load } };
    try {
      const h = launch({ preset: 'wild-gen3', speed: 8 });
      await untilScreen(h, 'command');
      expect(load).toHaveBeenCalledWith(expect.stringContaining(h.scene.theme.font.family));
    } finally {
      delete global.document;
    }
  });
});

describe('BattleScene command cursor', () => {
  test('starts on FIGHT in the next battle, wherever the last one left it', async () => {
    const h = launch();
    await untilScreen(h, 'command');
    while (command(h.scene) !== 'bag') h.press(pickCommand(h.scene, 'bag'));
    h.press('KeyZ');
    await untilScreen(h, 'bag');
    h.press('KeyX');
    await untilScreen(h, 'command');
    expect(command(h.scene)).toBe('bag'); // kept within the battle

    // Phaser starts the same scene object again.
    const { scene } = h;
    scene.events.emit('shutdown');
    const again = attachFakeSystems(scene);
    scene.init({ battle: configFor('wild-gen3') });
    scene.preload();
    scene.create();
    await untilScreen(again, 'command');
    expect(command(scene)).toBe('fight');
  });
});

describe('BattleScene quick ball button', () => {
  const keyUp = (h, code) => h.scene.input.keyboard.emit('keyup', { code });

  test('R held changes the ball with ◄ ►, X puts it away, and letting go throws', async () => {
    const onThrow = jest.fn();
    const h = launch({ ballButton: { last: null, onThrow } });
    await untilScreen(h, 'command');
    const { ballButton: button, commandMenu } = h.scene;
    expect(button.visible).toBe(true);
    const [first, second] = h.scene._flow.screen.balls.map(b => b.item);
    expect(second).toBeDefined();
    const at = commandMenu.index;
    h.press('KeyR');
    h.press('KeyR'); // the key repeats
    h.press('ArrowRight');
    expect([button.held, button.ball.item, commandMenu.index]).toEqual([true, second, at]);
    h.press('KeyX');
    expect(button.held).toBe(false);
    keyUp(h, 'KeyR');
    expect(onThrow).not.toHaveBeenCalled();
    h.press('KeyR');
    h.press('ArrowLeft');
    keyUp(h, 'KeyR');
    await h.clock.run({ until: () => onThrow.mock.calls.length > 0 });
    expect(onThrow).toHaveBeenCalledWith(first);
    expect(button.visible).toBe(false);
  });

  test('starts on the last ball thrown', async () => {
    const h = launch({ ballButton: { last: 'ultra_ball' } });
    await untilScreen(h, 'command');
    const { balls } = h.scene._flow.screen;
    expect(h.scene.ballButton.ball.item).toBe(balls.some(b => b.item === 'ultra_ball') ? 'ultra_ball' : balls[0].item);
  });

  test('is not there against a trainer, nor unless asked for', async () => {
    for (const data of [{ preset: 'trainer-gen3', ballButton: { last: null } }, {}]) {
      const h = launch(data);
      await untilScreen(h, 'command');
      expect(h.scene.ballButton.visible).toBe(false);
      h.press('KeyR');
      expect(h.scene.ballButton.held).toBe(false);
    }
  });
});
