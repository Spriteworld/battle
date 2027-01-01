import fs from 'fs';
import path from 'path';
import BattleFieldView from './BattleFieldView.js';
import { battleLayout } from './layout.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';
import { coverScreen, digAtUser, packAnim, unpackCel, moveAnimName, animAssets } from './moveAnimFormat.js';
import { placeCel, tileBox, graphicDepth, toneMatrix } from './moveAnimPlayer.js';
import MoveAnimLoader from './MoveAnimLoader.js';

const cel = (over = {}) => ({ x: 0, y: 0, zoomX: 100, zoomY: 100, visible: true, opacity: 255, target: 2, ...over });
const RAW = {
  id: 1, graphic: 'PRAS- Slash', hue: 0, position: 1,
  frames: [
    [cel({ target: 0, focus: 2 }), cel({ target: 1, x: 128, y: -64, focus: 1 }), cel({ graphicFrame: 3, priority: 1 })],
    [cel({ target: 0, focus: 2, x: 10 }), cel({ target: 1, x: 128, y: -64, focus: 1, tone: [10, 0, 0, 0] })],
  ],
  frameTimedEvents: {
    0: [{ eventType: 'AnimTimedSoundEvent', resourceName: 'PRSFX- A+B.wav', volume: 80, pitch: 100 },
      { eventType: 'AnimTimedAddBgEvent', resourceName: 'Bg', opacity: 0 }],
    1: [{ eventType: 'AnimTimedUpdateBgEvent', opacity: 255, duration: 4 }],
  },
};

describe('moveAnimFormat', () => {
  test('a cel survives packing, with PokeRogue\'s defaults for what it leaves out', () => {
    const [anim] = packAnim(RAW);
    expect(unpackCel(anim.frames[0][2])).toMatchObject({ target: 2, graphicFrame: 3, zoomX: 100, opacity: 255, focus: 1,
      priority: 1, visible: true, mirror: false, locked: false, tone: null });
    expect(unpackCel(anim.frames[1][1])).toMatchObject({ x: 128, y: -64, tone: [10, 0, 0, 0] });
    expect(anim.events[1]).toEqual([['u', null, null, 255, 4]]);
  });

  test('names and assets', () => {
    expect(['will-o-wisp', 'king\'s shield', 'u-turn', 'vice grip'].map(moveAnimName))
      .toEqual(['will-o-wisp', 'kings-shield', 'u-turn', 'vice-grip']);
    expect(animAssets(packAnim([RAW, RAW]))).toEqual({ graphics: ['PRAS- Slash'], backgrounds: ['Bg'], sounds: ['PRSFX- A+B.wav'] });
  });
});

describe('coverScreen', () => {
  const tile = (x, y, over = {}) => cel({ x, y, focus: 4, ...over });
  const edges = (c) => {
    const { x, y, zoomX, zoomY } = unpackCel(c);
    return { left: x + 106 - 0.48 * zoomX, right: x + 106 + 0.48 * zoomX, top: y + 116 - 0.48 * zoomY, bottom: y + 116 + 0.48 * zoomY };
  };

  test('a backdrop short of the screen\'s edges is stretched over them, without gaps between its tiles', () => {
    const [{ frames: [row] }] = packAnim({ frames: [[-65, 30].flatMap(y => [tile(-48, y), tile(48, y - 0.5), tile(144, y)])] });
    const [a, b, c, below] = row.map(edges);
    expect(a.left).toBeLessThanOrEqual(0);
    expect(a.top).toBeLessThanOrEqual(0);
    expect(c.right).toBeGreaterThanOrEqual(320);
    expect(a.right).toBeCloseTo(b.left, 1);
    expect(b.right).toBeCloseTo(c.left, 1);
    expect(a.bottom).toBeCloseTo(below.top, 1);
    expect(coverScreen(row)).toBe(row);
  });

  test('one that covers it already, and anything that is no backdrop, stay as they are', () => {
    const packed = cels => cels.map(c => packAnim({ frames: [[c]] })[0].frames[0][0]);
    for (const cels of [
      [-68, 28].flatMap(y => [-106, -10, 86, 182].map(x => tile(x, y))),
      [-48, 48, 144].map(x => tile(x, -65)), // one row is a picture
      [tile(0, 0), tile(96, 0)],
      [0, 50, 100].map(x => tile(x, 0)),
      [-65, 30].flatMap(y => [-48, 48, 144].map(x => tile(x, y, { focus: 1 }))),
    ]) {
      const row = packed(cels);
      expect(coverScreen(row)).toBe(row);
    }
  });
});

test('no animation has a backdrop that stops short of the screen\'s edges', () => {
  const dir = path.resolve(__dirname, '../../../public/battlescene/anims/data');
  const short = fs.readdirSync(dir).filter(file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    .some(anim => anim.frames.some(cels => coverScreen(cels) !== cels)));
  expect(short).toEqual([]);
});

test('Dig comes up out of a hole under the user', () => {
  const file = path.resolve(__dirname, '../../../public/battlescene/anims/data/dig.json');
  const anims = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(digAtUser('dig', anims)).toEqual(anims);
  const cels = anims[0].frames[10].map(unpackCel);
  const holes = cels.filter(c => c.target === 2 && c.graphicFrame === 0);
  expect(holes.map(c => [c.x, c.focus])).toEqual([[128, 1], [0, 2]]);
  expect(cels.find(c => c.target === 0)).toMatchObject({ x: 0, y: -16, focus: 2 });
});

describe('placeCel', () => {
  const field = { user: { x: 100, y: 150, scale: 1 }, target: { x: 300, y: 60, scale: 0.5 }, screen: { width: 384, height: 216 } };
  const at = over => placeCel(unpackCel(packAnim({ frames: [[cel(over)]] })[0].frames[0][0]), field);

  test('the user\'s and target\'s home cels land on our Pokémon', () => {
    expect(at({ focus: 2 })).toMatchObject({ x: 100, y: 150, scaleX: 1 });
    expect(at({ focus: 1, x: 128, y: -64 })).toMatchObject({ x: 300, y: 60, scaleX: 0.5 });
    expect(at({ focus: 3 })).toMatchObject({ x: 100, y: 150 });
    expect(at({ focus: 3, x: 64, y: -32 })).toMatchObject({ x: 200, y: 105 });
  });

  test('a cel focused on one Pokémon and drawn at the other lands on the other', () => {
    expect(at({ focus: 1, x: 0, y: 0 })).toMatchObject({ x: 100, y: 150, scaleX: 1 });
    expect(at({ focus: 1, x: 10, y: -20 })).toMatchObject({ x: 110, y: 130 });
    expect(at({ focus: 2, x: 128, y: -64 })).toMatchObject({ x: 300, y: 60, scaleX: 0.5 });
    // Its own Pokémon keeps what is around it, and what falls past it.
    expect(at({ focus: 1, x: 108, y: -44 })).toMatchObject({ x: 290, y: 70, scaleX: 0.5 });
    expect(at({ focus: 1, x: 128, y: 36 })).toMatchObject({ x: 300, y: 110 });
    // On the way across it never jumps.
    const xs = Array.from({ length: 129 }, (_, x) => at({ focus: 1, x, y: -x / 2 }).x);
    expect(xs.every((x, i) => !i || (x > xs[i - 1] && x - xs[i - 1] < 8))).toBe(true);
  });

  test('an enemy\'s Close Combat and Barrier are drawn where the Pokémon are', () => {
    const read = name => JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../../public/battlescene/anims/data/${name}.json`), 'utf8'))[1];
    const cels = name => read(name).frames.flat().map(unpackCel);
    const hits = cels('close-combat').filter(c => c.target === 2 && c.visible && c.opacity);
    expect(hits.length).toBeGreaterThan(50);
    for (const c of hits) expect(placeCel(c, field)).toMatchObject({ x: 100 + c.x, y: 150 + c.y });
    for (const c of cels('barrier').filter(c => c.target === 0)) expect(placeCel(c, field)).toMatchObject({ x: 100, y: 150 });
  });

  test('a graphic between them turns round when they face the other way; a mirrored one flips', () => {
    expect(placeCel(unpackCel([2, 0, 0, 0, 100, 100, 0, 255, 2, 0, 0, 3]), { ...field, user: field.target, target: field.user }).scaleX)
      .toBeLessThan(0);
    expect(at({ focus: 2, mirror: true }).scaleX).toBe(-1);
  });

  test('a screen cel keeps its place on the screen', () => {
    expect(at({ focus: 4, x: 54, y: -26 })).toMatchObject({ x: 192, y: 108 });
  });

  test('a backdrop\'s tiles meet on the canvas\'s own pixels', () => {
    const spell = over => unpackCel(packAnim({ frames: [[cel(over)]] })[0].frames[0][0]);
    const box = over => tileBox(spell(over), at(over), 2.5);
    const [a, b] = [-48, 48].map(x => box({ focus: 4, x, y: -65 }));
    const right = a.left + 96 * a.scaleX;
    expect(right).toBeCloseTo(b.left, 9);
    expect([a.left, a.top, right].map(v => Math.abs(v * 2.5 - Math.round(v * 2.5))).every(d => d < 0.02)).toBe(true);
    expect(box({ focus: 4, mirror: true })).toMatchObject({ flipX: true });
    // Seismic Toss's two rows: the lower one is squeezed a little.
    const upper = box({ focus: 4, y: -67.5, zoomX: 112.5, zoomY: 105.21 });
    const lower = box({ focus: 4, y: 30.5, zoomX: 115.28, zoomY: 98.96 });
    expect(upper.top + 96 * upper.scaleY).toBeCloseTo(lower.top, 9);
    // A picture whose first row is empty: what is drawn of it starts where the row above ends.
    const low = { focus: 4, y: 30.5, zoomX: 115.28, zoomY: 98.96 };
    const blank = tileBox(spell(low), at(low), 2.5, 1);
    expect(blank.top + blank.scaleY).toBeCloseTo(lower.top, 9);
    expect(blank.top + 96 * blank.scaleY).toBeCloseTo(lower.top + 96 * lower.scaleY, 9);
    expect(box({ focus: 1 })).toBeNull();
    expect(box({ focus: 4, zoomX: 50, zoomY: 50 })).toBeNull();
  });
});

test('graphicDepth: behind all, in front, and either side of what it is focused on', () => {
  const d = { user: 20, target: 10, hasBg: false };
  const depth = (priority, focus, over = {}) => graphicDepth({ priority, focus }, { ...d, ...over });
  expect(depth(0, 1)).toBeLessThan(10);
  expect(depth(1, 1)).toBeGreaterThan(20);
  expect([depth(2, 1), depth(3, 1), depth(2, 2), depth(3, 2)]).toEqual([9.5, 10.5, 19.5, 20.5]);
  expect(depth(2, 1, { hasBg: true })).toBeLessThan(depth(0, 1));
});

test('toneMatrix: no tone changes nothing; full gray is even', () => {
  expect(toneMatrix([0, 0, 0, 0])).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  const m = toneMatrix([5, 0, 0, 255]);
  expect(m.slice(0, 3)).toEqual(m.slice(5, 8));
  expect(m[4]).toBe(5);
});

describe('playMoveAnim', () => {
  function setup({ battlers = 2 } = {}) {
    const h = fakeScene();
    const view = new BattleFieldView(h.scene, battleLayout(battlers === 2 ? 'single' : 'double', { player: battlers / 2, enemy: battlers / 2 }));
    for (let bi = 0; bi < battlers; bi++) view.place({ battlerIndex: bi, side: bi % 2, species: 1 }).setVisible(true);
    const before = h.displayList.filter(o => !o.destroyed).length;
    return { ...h, view, before, live: () => h.displayList.filter(o => !o.destroyed).length };
  }

  test('hides the Pokémon behind copies, plays its sound, then puts everything back', async () => {
    const { view, clock, played, before, live } = setup();
    view.sprites[1].setAlpha(0.45);
    const spots = [0, 1].map(bi => [view.sprites[bi].x, view.sprites[bi].y]);
    const done = view.moveAnim(packAnim(RAW), { user: 0, targets: [1] });
    expect([view.sprites[0].visible, view.sprites[1].visible]).toEqual([false, false]);
    expect(live()).toBe(before + 4); // two copies, the graphic and the background
    expect(played).toEqual(['move-anim-se-PRSFX- A+B.wav']);
    await clock.run();
    expect(await done).toBe(true);
    expect(live()).toBe(before);
    expect([view.sprites[0].visible, view.sprites[1].visible, view.sprites[1].alpha]).toEqual([true, true, 0.45]);
    expect([0, 1].map(bi => [view.sprites[bi].x, view.sprites[bi].y])).toEqual(spots);
  });

  test('graphics and backgrounds are kept to the field, above the message box', async () => {
    const { scene, view, clock, displayList } = setup();
    const shapes = [];
    const { graphics } = scene.make;
    scene.make.graphics = (...args) => { const g = graphics(...args); g.fillRect = jest.fn(() => g); shapes.push(g); return g; };
    const shown = displayList.length;
    const done = view.moveAnim(packAnim(RAW), { user: 0, targets: [1] });
    expect(shapes.map(g => g.fillRect.mock.calls)).toEqual([[[0, 0, view.layout.full.width, view.layout.message.y]]]);
    const masked = displayList.slice(shown).filter(o => o.mask);
    expect(masked.map(o => o.texture.key).sort()).toEqual(['move-anim-bg-Bg', 'move-anim-gfx-PRAS- Slash']);
    await clock.run();
    await done;
    expect(shapes[0].destroyed).toBe(true);
  });

  test.each([[0, 1], [1, 0]])('Surf\'s wave is over the Pokémon it hits and under its user (%i on %i)', async (user, target) => {
    const { view, clock, displayList, before } = setup({ battlers: 4 });
    const wave = { ...RAW, frames: [[cel({ target: 0, focus: 2 }), cel({ target: 1, focus: 1, x: 128, y: -64 })]],
      frameTimedEvents: { 0: [{ ...RAW.frameTimedEvents[0].find(e => e.eventType === 'AnimTimedAddBgEvent'), resourceName: 'PRAS- Surf FG' }] } };
    const done = view.moveAnim(packAnim([wave, wave]), { user, targets: [target] });
    const copies = displayList.slice(before);
    const bg = copies.find(o => o.texture?.key === 'move-anim-bg-PRAS- Surf FG');
    const at = bi => copies.find(o => o !== bg && o.x === view.sprites[bi].x);
    expect(at(user).depth).toBeGreaterThan(bg.depth);
    for (const s of [at(target), ...Object.values(view.sprites)]) expect(bg.depth).toBeGreaterThan(s.depth);
    await clock.run();
    await done;
  });

  test('a move on a Pokémon behind a Substitute goes for the doll', async () => {
    const { view, clock } = setup();
    view.substitute(1, true, { landed: true });
    const shown = jest.fn();
    const done = view.moveAnim(packAnim(RAW), { user: 0, targets: [1], onShown: shown });
    expect([view.sprites[0].visible, view.sprites[1].visible, view.dollOf(1).visible]).toEqual([false, true, false]);
    expect(shown).not.toHaveBeenCalled();
    await clock.run();
    await done;
    expect(view.dollOf(1).visible).toBe(true);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  test('a screen too slow for every frame skips ahead, and the animation takes no longer', async () => {
    const { view, clock, scene } = setup();
    const { addEvent } = scene.time;
    scene.time.addEvent = opts => addEvent({ ...opts, delay: 400 }); // one refresh every 400 ms
    const long = { ...RAW, frames: Array(17).fill(RAW.frames[0]) }; // 850 ms
    const start = clock.now;
    const done = view.moveAnim(packAnim(long), { user: 0, targets: [1] });
    await clock.run();
    expect(await done).toBe(true);
    expect(clock.now - start).toBeLessThan(1600);
  });

  test('several targets: the user and the sound come once, the graphic on each', async () => {
    const { view, clock, played, before, live } = setup({ battlers: 4 });
    const done = view.moveAnim(packAnim(RAW), { user: 0, targets: [1, 3] });
    expect(live()).toBe(before + 1 + 2 + 2 + 1);
    expect(played).toHaveLength(1);
    await clock.run();
    await done;
    expect(live()).toBe(before);
  });

  test('an enemy plays the second version, with the player\'s Pokémon as its user', async () => {
    const { view, clock, displayList, before } = setup();
    const enemy = { ...RAW, frames: [[cel({ target: 1, focus: 1, x: 128, y: -64 })]], frameTimedEvents: {} };
    const done = view.moveAnim(packAnim([RAW, enemy]), { user: 1, targets: [0] });
    const copies = displayList.slice(before);
    expect(copies).toHaveLength(1);
    expect(copies[0].x).toBe(view.sprites[1].x);
    await clock.run();
    await done;
  });

  test('coming up from Dig, the copy is the user\'s, where it stands, and the user is back after it', async () => {
    const { view, clock, displayList, before } = setup();
    view.setAway(0, true);
    const own = { ...RAW, frames: [[cel({ target: 0, focus: 2 })]], frameTimedEvents: {} };
    const done = view.moveAnim(packAnim(own), { user: 0, targets: [1] });
    const copies = displayList.slice(before);
    expect(copies).toHaveLength(1);
    expect(copies[0].x).toBe(view.sprites[0].x);
    await clock.run();
    await done;
    expect([view.sprites[0].visible, view.sprites[1].visible]).toEqual([true, true]);
  });

  test('a target underground is not brought up by a move on it', async () => {
    const { view } = setup();
    view.setAway(1, true);
    expect(await view.moveAnim(packAnim(RAW), { user: 0, targets: [1] })).toBe(false);
    expect(view.sprites[1].visible).toBe(false);
  });

  test('a target blown away stays out of sight; nobody there plays nothing', async () => {
    const { view, clock } = setup();
    const done = view.moveAnim(packAnim(RAW), { user: 0, targets: [1], gone: [1] });
    await clock.run();
    await done;
    expect([view.sprites[0].visible, view.sprites[1].visible]).toEqual([true, false]);
    expect(await view.moveAnim(packAnim(RAW), { user: 0, targets: [1] })).toBe(false);
  });
});

describe('MoveAnimLoader', () => {
  const setup = () => {
    const json = { 'move-anims': ['slash', 'tackle', 'tail-whip', 'focus-energy', 'fly', 'fly-charging'] };
    const h = fakeScene({ json, textures: () => false, audio: () => false });
    return { ...h, json, loader: new MoveAnimLoader(h.scene, { basePath: '/a/' }) };
  };

  test('nameFor: its own, its charging one, or the stand-in for its kind', () => {
    const { loader } = setup();
    expect(loader.nameFor({ name: 'fly', category: 'PHYSICAL' })).toBe('fly');
    expect(loader.nameFor({ name: 'fly' }, { charging: true })).toBe('fly-charging');
    expect(loader.nameFor({ name: 'slash' }, { charging: true })).toBeNull();
    expect(loader.nameFor({ name: 'max flare', category: 'SPECIAL' })).toBe('tackle');
    expect(loader.nameFor({ name: 'x', category: 'STATUS' }, { self: true })).toBe('focus-energy');
    expect(loader.nameFor({ name: 'x', category: 'STATUS' })).toBe('tail-whip');
  });

  test('loads the data, then its files once each; a file that fails is left out', async () => {
    const { loader, loaded, scene, json } = setup();
    const done = loader.load('slash');
    expect(loader.load('slash')).toBe(done);
    expect(loaded.map(f => f.url)).toEqual(['/a/battlescene/anims/data/slash.json']);
    json['move-anim-slash'] = packAnim(RAW);
    scene.load.emit('filecomplete-json-move-anim-slash');
    await new Promise(process.nextTick);
    expect(loaded.slice(1).map(f => f.url)).toEqual(['/a/battlescene/anims/images/PRAS-%20Slash.png',
      '/a/battlescene/anims/images/Bg.png', '/a/battlescene/anims/sounds/PRSFX-%20A+B.wav']);
    scene.load.emit('filecomplete-spritesheet-move-anim-gfx-PRAS- Slash');
    scene.load.emit('filecomplete-image-move-anim-bg-Bg');
    scene.load.emit('loaderror', { key: 'move-anim-se-PRSFX- A+B.wav' });
    expect(await done).toBe(json['move-anim-slash']);
  });

  test('a file that can\'t be read does not hold the animation up', async () => {
    const { loader, scene, json } = setup();
    const done = loader.load('slash');
    json['move-anim-slash'] = packAnim(RAW);
    scene.load.emit('filecomplete-json-move-anim-slash');
    await new Promise(process.nextTick);
    scene.load.emit('complete');
    expect(await done).toBe(json['move-anim-slash']);
  });

  test('data that fails to load, or no such animation: null', async () => {
    const { loader, scene } = setup();
    const done = loader.load('slash');
    scene.load.emit('loaderror', { key: 'move-anim-slash' });
    expect(await done).toBeNull();
    expect(await loader.load('nope')).toBeNull();
  });
});
