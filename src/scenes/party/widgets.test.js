import Phaser from 'phaser';
import MonCard, { SHINY_STAR_COLOR, iconScale } from './MonCard.js';
import MonDetailPane from './MonDetailPane.js';
import SummaryScreen from './SummaryScreen.js';
import { drawHpBar, drawExpBar, drawStatusBadge, drawPokerusMark, POKERUS_MARK } from '../battle/unitFrame.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn } from '../testing/fakeScene.testUtil.js';
import { monView } from './testMons.testUtil.js';
import { eggMonView } from './monView.js';

const theme = getTheme('dark');
const images = root => {
  const out = [];
  const walk = (o) => {
    if (o instanceof Phaser.GameObjects.Image && o.visible) out.push(o.texture.key);
    for (const c of o.list ?? []) walk(c);
  };
  walk(root);
  return out;
};

describe('unitFrame', () => {
  test('drawHpBar fills by the ratio and splits a boss bar', () => {
    const { scene } = fakeScene();
    const g = new Phaser.GameObjects.Graphics(scene);
    const spy = jest.spyOn(g, 'fillRect');
    drawHpBar(g, { x: 0, y: 0, width: 40, height: 4 }, 0.5, theme);
    expect(spy.mock.calls.some(c => c[2] === 20)).toBe(true);
    spy.mockClear();
    drawHpBar(g, { x: 0, y: 0, width: 40, height: 4 }, 0, theme);
    expect(spy.mock.calls.some(c => c[2] === 0)).toBe(false);
  });

  test('drawExpBar and drawStatusBadge', () => {
    const { scene } = fakeScene();
    const g = new Phaser.GameObjects.Graphics(scene);
    expect(() => drawExpBar(g, { x: 0, y: 0, width: 40, height: 2 }, 0.3, theme)).not.toThrow();
    const t = new Phaser.GameObjects.Text(scene, 0, 0, '', {});
    expect(drawStatusBadge(g, t, { x: 0, y: 0 }, 'POISON')).toBeTruthy();
    expect(t.text).toBe('PSN');
    expect(drawStatusBadge(g, t, { x: 0, y: 0 }, null)).toBeNull();
    expect(t.text).toBe('');
  });

  test('drawPokerusMark: a PKRS pill while infected, a pixel face once cured, nothing otherwise', () => {
    const { scene } = fakeScene();
    const g = new Phaser.GameObjects.Graphics(scene);
    const t = new Phaser.GameObjects.Text(scene, 0, 0, '', {});
    const w = drawPokerusMark(g, t, { x: 10, y: 4 }, 'infected');
    expect(t.text).toBe('PKRS');
    expect(t.x).toBe(12);
    expect(w).toBeGreaterThan(0);
    expect(g.commands).toContainEqual(['fillRoundedRect', 10, 5, w, 8, 2]);
    expect(g.commands).toContainEqual(['fillStyle', POKERUS_MARK.color, 1]);
    expect(drawPokerusMark(g, t, { x: 10, y: 4 }, 'cured')).toBe(POKERUS_MARK.face);
    expect(t.text).toBe('');
    const pixels = g.commands.filter(c => c[0] === 'fillRect');
    expect(pixels.length).toBeGreaterThan(20);
    expect(pixels.every(c => c[1] >= 10 && c[1] < 10 + POKERUS_MARK.face && c[3] === 1 && c[4] === 1)).toBe(true);
    expect(drawPokerusMark(g, t, { x: 10, y: 4 }, null)).toBe(0);
    expect(g.commands).toEqual([]);
  });
});

describe('iconScale', () => {
  const icon = { width: 68, height: 56 };
  const canvasPx = (scale, k) => scale * k; // canvas pixels per icon pixel

  test('draws a whole number of canvas pixels per icon pixel', () => {
    // battle: 384×216 at zoom 5, a 28-high card, art 32 → 2.35 px would be uneven; 2 it is
    expect(canvasPx(iconScale(icon, 32, 28, 5), 5)).toBeCloseTo(2);
    // character's 1920×1024 canvas: zoom 4.74
    expect(canvasPx(iconScale(icon, 32, 28, 4.74), 4.74)).toBeCloseTo(2);
    // character's pause menu: the party screen scaled 2, a 42-high card, art 43 → 1
    expect(canvasPx(iconScale(icon, 43, 42, 2), 2)).toBeCloseTo(1);
  });

  test('never taller than the card, never under one pixel per icon pixel', () => {
    expect(canvasPx(iconScale(icon, 60, 28, 5), 5)).toBeCloseTo(2); // 3 would be 168 px in a 140 px card
    expect(canvasPx(iconScale(icon, 10, 10, 1), 1)).toBe(1);
    expect(iconScale(undefined, 32, 28, 0)).toBeGreaterThan(0);
  });
});

describe('MonCard', () => {
  const make = (h = 28, fake) => {
    const f = fakeScene(fake);
    return { ...f, card: new MonCard(f.scene, { x: 4, y: 4, width: 150, height: h }, { theme }) };
  };

  test('shows name, gender, level, type and icon; a tall card shows HP numbers', () => {
    const { card } = make(42);
    card.setMon(monView(0, { hp: 7 }));
    expect(textsIn(card)).toEqual(expect.arrayContaining(['MON0', '♂', 'Lv5', 'HP', '7/20']));
    expect(images(card)).toEqual(expect.arrayContaining(['pokemon-icon-252', expect.stringMatching(/^type-grass/)]));
    expect(card.visible).toBe(true);
  });

  test('the level changes colour at the level cap', () => {
    const { card } = make();
    const capped = () => card.list.find(o => /^Lv/.test(o.text)).style.color === theme.text.levelCap.color;
    card.setMon(monView(0));
    expect(capped()).toBe(false);
    for (const expNext of [100, null]) {
      card.setMon(monView(0, { expLevel: 100, expNext }));
      expect(capped()).toBe(true);
    }
    card.setMon(monView(0, { expLevel: undefined, expNext: undefined }));
    expect(capped()).toBe(false);
  });

  test('a short card has no numbers; a fainted mon shows FNT; an empty slot hides', () => {
    const { card } = make(28);
    card.setMon(monView(1, { hp: 0 }));
    expect(textsIn(card)).not.toContain('0/20');
    expect(textsIn(card)).toContain('FNT');
    card.setMon(null);
    expect(card.visible).toBe(false);
  });

  test('dims an unselectable mon and loads a missing icon', () => {
    const { card, loaded, scene } = make(28, { textures: k => !k.startsWith('pokemon-icon') });
    card.setMon(monView(0, { selectable: false }));
    expect(card.alpha).toBe(0.6);
    expect(loaded.map(l => l.key)).toContain('pokemon-icon-252');
    expect(images(card)).not.toContain('pokemon-icon-252');
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-pokemon-icon-252');
    expect(images(card)).toContain('pokemon-icon-252');
  });

  test('a shiny mon shows its shiny icon; the icon follows the shiny state when the mon changes', () => {
    const { card } = make(28);
    card.setMon(monView(0, { shiny: true }));
    expect(images(card)).toContain('pokemon-icon-shiny-252');
    expect(images(card)).not.toContain('pokemon-icon-252');
    card.setMon(monView(0));
    expect(images(card)).toContain('pokemon-icon-252');
    expect(images(card)).not.toContain('pokemon-icon-shiny-252');
    card.setMon(monView(0, { shiny: true }));
    expect(images(card)).toContain('pokemon-icon-shiny-252');
  });

  test('a note takes the HP row: no HP, numbers or status; without one the row comes back', () => {
    const { card } = make(42);
    card.setMon(monView(0, { hp: 7, status: 'BURNED', note: 'NOT ABLE' }));
    const shown = () => card.list.filter(o => o instanceof Phaser.GameObjects.Text && o.visible && o.text).map(o => o.text);
    expect(shown()).toContain('NOT ABLE');
    expect(shown()).not.toEqual(expect.arrayContaining(['HP']));
    expect(textsIn(card)).not.toContain('7/20');
    expect(textsIn(card)).not.toContain('BRN');
    expect(card._bars.commands).toEqual([]);
    card.setMon(monView(0, { hp: 7, status: 'BURNED' }));
    expect(shown()).toEqual(expect.arrayContaining(['HP', '7/20', 'BRN']));
    expect(shown()).not.toContain('NOT ABLE');
  });

  test('a mark is a badge beside the HP and status; a short card, an egg and a noted card show none', () => {
    const { card } = make(42);
    card.setMon(monView(0, { hp: 7, status: 'BURNED', mark: 'EVOLVE' }));
    expect(textsIn(card)).toEqual(expect.arrayContaining(['EVOLVE', '7/20', 'BRN']));
    card.setMon(monView(0, { hp: 7, mark: 'EVOLVE', note: 'ABLE' }));
    expect(textsIn(card)).not.toContain('EVOLVE');
    card.setMon({ ...eggMonView(5), mark: 'EVOLVE' });
    expect(textsIn(card)).not.toContain('EVOLVE');
    card.setMon(monView(0, { hp: 7 }));
    expect(textsIn(card)).not.toContain('EVOLVE');
    const short = make(28).card;
    short.setMon(monView(0, { mark: 'EVOLVE' }));
    expect(textsIn(short)).not.toContain('EVOLVE');
  });

  test('the card shows the status badge only: Pokérus is left to the summary', () => {
    const { card } = make(28);
    card.setMon(monView(0, { pokerus: 'infected', status: 'BURNED' }));
    expect(textsIn(card)).toContain('BRN');
    expect(textsIn(card)).not.toContain('PKRS');
    expect(card._badge.commands).toContainEqual(['fillStyle', 0xf08030, 1]);
  });

  test('a shiny mon has a ★ in the card corner, hidden again for a plain one', () => {
    const { card } = make(28);
    const star = () => card.list.find(o => o instanceof Phaser.GameObjects.Text && o.text === '★');
    card.setMon(monView(0, { shiny: true }));
    expect(star()?.visible).toBe(true);
    expect(star().style.color).toBe(SHINY_STAR_COLOR);
    expect(card.list.indexOf(star())).toBeGreaterThan(card.list.indexOf(card._icon)); // drawn over the icon
    card.setMon(monView(0));
    expect(star().visible).toBe(false);
    card.setTheme(getTheme('light')).setMon(monView(0, { shiny: true }));
    expect(star().visible).toBe(true);
    expect(star().style.color).toBe(SHINY_STAR_COLOR);
  });

  test('loads a missing shiny icon from icons/shiny/ and shows it when it lands', () => {
    const { card, loaded, scene } = make(28, { textures: k => !k.startsWith('pokemon-icon') });
    card.setMon(monView(0, { shiny: true }));
    expect(loaded.find(l => l.key === 'pokemon-icon-shiny-252')?.url).toMatch(/pokemon\/icons\/shiny\/252\.png$/);
    expect(images(card)).not.toContain('pokemon-icon-shiny-252');
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-pokemon-icon-shiny-252');
    expect(images(card)).toContain('pokemon-icon-shiny-252');
  });

  test('a late plain icon does not replace the shiny one the card now shows', () => {
    const { card, scene } = make(28, { textures: k => !k.startsWith('pokemon-icon') });
    card.setMon(monView(0));
    const shiny = monView(0, { shiny: true });
    card.setMon(shiny);
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-pokemon-icon-252');
    expect(images(card)).not.toContain('pokemon-icon-252');
    scene.load.emit('filecomplete-image-pokemon-icon-shiny-252');
    expect(images(card)).toEqual(expect.arrayContaining(['pokemon-icon-shiny-252']));
    expect(images(card)).not.toContain('pokemon-icon-252');
  });

  test('the same mon made shiny in place switches icon on the next setMon', () => {
    const { card, scene } = make(28, { textures: k => !k.startsWith('pokemon-icon') });
    const mon = monView(0);
    card.setMon(mon);
    mon.shiny = true;
    card.setMon(mon);
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-pokemon-icon-252');
    expect(images(card)).not.toContain('pokemon-icon-252');
    scene.load.emit('filecomplete-image-pokemon-icon-shiny-252');
    expect(images(card)).toContain('pokemon-icon-shiny-252');
  });

  test('selected and swap states redraw; setTheme keeps the mon', () => {
    const { card } = make();
    card.setMon(monView(0), { selected: true, swapFrom: true });
    expect(card.setTheme(getTheme('light'))).toBe(card);
    expect(card.mon.name).toBe('MON0');
  });
});

describe('MonDetailPane', () => {
  const make = (generation = 3) => {
    const f = fakeScene();
    return new MonDetailPane(f.scene, { x: 160, y: 4, width: 220, height: 180 }, { theme, generation });
  };

  test('shows the header, HP, stats with IVs, moves with PP, ability and nature', () => {
    const pane = make();
    pane.setMon(monView(0, { item: 'ORAN BERRY' }));
    expect(textsIn(pane)).toEqual(expect.arrayContaining(['MON0', 'Lv5', '20/20', 'ATTACK', '11', '▲', 'SP. ATK', '▼',
      'POUND', '35/35', 'LEER', '2/30', '-', 'ABILITY', 'OVERGROW', 'NATURE', 'ADAMANT']));
  });

  test('a shiny mon gets a ★ after its gender; a plain one none, and the pane updates when the mon changes', () => {
    const pane = make();
    pane.setMon(monView(0, { shiny: true }));
    expect(textsIn(pane)).toEqual(expect.arrayContaining(['MON0', '♂', '★']));
    pane.setMon(monView(0));
    expect(textsIn(pane)).not.toContain('★');
    pane.setMon(monView(1, { shiny: true, gender: null }));
    expect(textsIn(pane)).toContain('★');
  });

  test('no Pokérus mark in the pane (the summary shows it)', () => {
    const pane = make();
    pane.setMon(monView(0, { pokerus: 'infected' }));
    expect(textsIn(pane)).not.toContain('PKRS');
  });

  test('Gen 1 shows SPECIAL; null clears the pane', () => {
    const pane = make(1);
    pane.setMon(monView(0, { nature: null, ability: null }));
    expect(textsIn(pane)).toContain('SPECIAL');
    expect(textsIn(pane)).not.toContain('SP. DEF');
    pane.setMon(null);
    expect(textsIn(pane)).toEqual([]);
    expect(pane.setTheme(getTheme('light'))).toBe(pane);
  });
});

describe('SummaryScreen', () => {
  const party = [monView(0), null, monView(2, { pokerus: 'infected', info: [{ label: 'OT', value: 'RED' }] })];
  const make = (fake) => {
    const f = fakeScene(fake);
    return { ...f, s: new SummaryScreen(f.scene, { x: 0, y: 0, width: 384, height: 216 }, { theme }) };
  };

  test('says each Pokémon it turns to, for its cry, but not an egg', () => {
    const shown = [];
    const s = new SummaryScreen(fakeScene().scene, { x: 0, y: 0, width: 384, height: 216 }, { theme,
      onShowMon: mon => shown.push(mon.name) });
    s.open([monView(0), eggMonView(41), monView(2)], 0);
    s.handle('right');
    s.handle('down');
    s.handle('down');
    expect(shown).toEqual(['MON0', 'MON2']);
  });

  test('opens on INFO and pages with left / right (wrapping)', () => {
    const { s } = make();
    s.open(party, 0);
    expect(s.visible).toBe(true);
    expect(s.page).toBe('info');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['MON0', 'No.252', 'INFO', 'STATS', 'MOVES', 'SPECIES', 'TREECKO',
      'ABILITY', 'OVERGROW', 'Ups GRASS moves in a pinch.', 'TRAINER MEMO', 'ADAMANT nature.']));
    s.handle('right');
    expect(s.page).toBe('stats');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['ATTACK', '11', 'EXP. POINTS', '120', 'NEXT LV.', '80']));
    s.handle('right');
    expect(s.page).toBe('moves');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['POUND', 'PP 35/35']));
    expect(textsIn(s)).not.toContain('POWER 40'); // a move's details show once it is picked
    s.handle('right');
    expect(s.page).toBe('info');
    s.handle('left');
    expect(s.page).toBe('moves');
  });

  test('up / down skip empty slots and wrap; INFO shows host rows and Pokérus', () => {
    const { s } = make();
    s.open(party, 0, { page: 'info' });
    s.handle('down');
    expect(s.index).toBe(2);
    expect(textsIn(s)).toEqual(expect.arrayContaining(['OT', 'RED', 'POKéRUS', 'INFECTED']));
    s.handle('down');
    expect(s.index).toBe(0);
    s.handle('up');
    expect(s.index).toBe(2);
  });

  test('INFO shows OT/ with the name and ID No., and the trainer memo with where it was met', () => {
    const { s } = make();
    const met = { otId: '00042', otName: 'Red', metLevel: 5, metLocation: 'ROUTE 1' };
    s.open([monView(0, met), monView(1)], 0, { page: 'info' });
    expect(textsIn(s)).toEqual(expect.arrayContaining(['OT/', 'RED', 'ID No.00042', 'ADAMANT nature,\nmet at Lv5,\nROUTE 1.']));
    s.handle('down');
    expect(textsIn(s)).not.toContain('OT/');
    expect(textsIn(s)).toContain('ADAMANT nature.');
  });

  test('the left column shows the ball it was caught in, loading its icon', () => {
    const { s, loaded, scene } = make({ textures: k => !k.startsWith('ball-great') });
    s.open([monView(0, { ball: 'great_ball' }), monView(1)], 0);
    expect(loaded.map(l => l.key)).toContain('ball-great');
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-ball-great');
    expect(images(s)).toContain('ball-great');
    s.handle('down');
    expect(images(s)).not.toContain('ball-great');
  });

  test('STATS: confirm cycles the stats, IVs and EVs, each with the right hint', () => {
    const { s } = make();
    s.open([monView(0)], 0, { page: 'stats' });
    expect(s.statView).toBe('stat');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['STATS', 'IVs', 'EVs', '20/20', '13', '◄► PAGE   ▲▼ POKéMON   Z IV/EV   X BACK']));
    expect(s.handle('confirm')).toBe(true);
    expect(s.statView).toBe('iv');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['31', '20', '15']));
    expect(textsIn(s)).not.toContain('20/20');
    s.handle('confirm');
    expect(s.statView).toBe('ev');
    expect(textsIn(s)).toEqual(expect.arrayContaining(['4', '255', '252']));
    s.handle('confirm');
    expect(s.statView).toBe('stat');
  });

  test('MOVES: confirm picks a move, ▲▼ move the pick; its description shows under the moves, the keys stay in the message box', () => {
    const { s } = make();
    s.open([monView(0), monView(1)], 0, { page: 'moves' });
    expect(s.moveCursor).toBeNull();
    expect(textsIn(s)).toContain('◄► PAGE   ▲▼ POKéMON   Z DETAILS   X BACK');
    s.handle('confirm');
    expect(s.moveCursor).toBe(0);
    expect(textsIn(s)).toEqual(expect.arrayContaining(['POWER 40', 'ACC 100', 'Pounds the foe with forelegs or tail.', '▲▼ MOVE   X BACK']));
    s.handle('down');
    expect(s.moveCursor).toBe(1);
    expect(textsIn(s)).toContain('Frightens the foe with a leer to lower DEFENSE.');
    s.handle('down');
    expect(s.moveCursor).toBe(0);
    // While a move is picked, left / right and up / down don't leave it; cancel puts it down without closing.
    s.handle('right');
    expect([s.page, s.index]).toEqual(['moves', 0]);
    s.handle('cancel');
    expect(s.moveCursor).toBeNull();
    expect(s.visible).toBe(true);
    expect(textsIn(s)).toContain('◄► PAGE   ▲▼ POKéMON   Z DETAILS   X BACK');
  });

  test('MOVES: with onSwapMoves, confirm takes the picked move up and confirm again swaps it with the pick', () => {
    const { s } = make();
    const swaps = [];
    const party = [monView(0), monView(1)];
    const names = () => party[0].moves.map(m => m.name);
    const before = names();
    s.open(party, 0, { page: 'moves', onSwapMoves: (...args) => { swaps.push(args); } });
    s.handle('confirm');
    expect(textsIn(s)).toContain('▲▼ MOVE   Z SWAP   X BACK');
    s.handle('confirm');
    expect(s.swapFrom).toBe(0);
    expect(textsIn(s)).toEqual(expect.arrayContaining(['Swap with which move?', '▲▼ MOVE   Z SWAP   X CANCEL']));
    s.handle('down');
    s.handle('confirm');
    expect(swaps).toEqual([[0, 0, 1]]);
    expect(names()).toEqual([before[1], before[0]]);
    expect([s.swapFrom, s.moveCursor]).toEqual([null, 1]);
    // Cancel puts a taken-up move back, then the pick down.
    s.handle('confirm');
    s.handle('cancel');
    expect([s.swapFrom, s.moveCursor]).toEqual([null, 1]);
    // Refused (the battle says no): nothing moves.
    s.open(party, 0, { page: 'moves', onSwapMoves: () => false });
    s.handle('confirm'); s.handle('confirm'); s.handle('down'); s.handle('confirm');
    expect(names()).toEqual([before[1], before[0]]);
  });

  test('MOVES: without onSwapMoves, confirm on a picked move does nothing', () => {
    const { s } = make();
    const party = [monView(0)];
    s.open(party, 0, { page: 'moves' });
    s.handle('confirm');
    expect(s.hint).toBe('▲▼ MOVE   X BACK');
    s.handle('confirm');
    expect(s.swapFrom).toBeNull();
  });

  test('MOVES: confirm does nothing for a Pokémon with no moves', () => {
    const { s } = make();
    s.open([monView(0, { moves: [] })], 0, { page: 'moves' });
    expect(s.handle('confirm')).toBe(true);
    expect(s.moveCursor).toBeNull();
  });

  test('STATS keeps the EXP rows at the level cap, with NEXT LV. 0', () => {
    const { s } = make();
    for (const expNext of [null, 1000]) {
      s.open([monView(0, { level: 100, exp: 1000, expLevel: 1000, expNext })], 0, { page: 'stats' });
      expect(textsIn(s)).toEqual(expect.arrayContaining(['EXP. POINTS', '1000', 'NEXT LV.', '0']));
    }
    s.open([monView(0, { exp: undefined, expLevel: undefined, expNext: undefined })], 0, { page: 'stats' });
    expect(textsIn(s)).not.toContain('EXP. POINTS');
  });

  test('the left column shows the status badge, then the PKRS pill or the cured face', () => {
    const { s } = make();
    const marks = () => s.list.filter(o => o instanceof Phaser.GameObjects.Graphics).flatMap(g => g.commands);
    s.open([monView(0, { status: 'SLEEP', pokerus: 'infected' }), monView(1, { pokerus: 'cured' }), monView(2)], 0);
    expect(textsIn(s)).toEqual(expect.arrayContaining(['SLP', 'PKRS']));
    // each label is drawn over its pill: the pill's Graphics comes first in the display list
    const label = s.list.find(o => o.text === 'PKRS');
    const pill = s.list.find(o => o.commands?.some(c => c[0] === 'fillStyle' && c[1] === POKERUS_MARK.color));
    expect(s.list.indexOf(pill)).toBeLessThan(s.list.indexOf(label));
    s.handle('down');
    expect(textsIn(s)).not.toContain('PKRS');
    expect(marks()).toContainEqual(['fillStyle', POKERUS_MARK.color, 1]);
    s.handle('down');
    expect(marks()).not.toContainEqual(['fillStyle', POKERUS_MARK.color, 1]);
  });

  test('cancel closes with the shown index; hidden it ignores actions', () => {
    const { s } = make();
    const onClose = jest.fn();
    s.open(party, 2, { onClose });
    expect(s.handle('cancel')).toBe(true);
    expect(onClose).toHaveBeenCalledWith(2);
    expect(s.visible).toBe(false);
    expect(textsIn(s)).toEqual([]);
    expect(s.handle('right')).toBe(false);
  });

  test('loads a missing front sprite and shows it when it lands', () => {
    const { s, loaded, scene } = make({ textures: k => !k.startsWith('pokemon-front') });
    s.open(party, 0);
    expect(loaded.map(l => l.key)).toEqual(['pokemon-front-252']);
    scene.textures.exists = () => true;
    scene.load.emit('filecomplete-image-pokemon-front-252');
    expect(images(s)).toContain('pokemon-front-252');
    s.setTheme(getTheme('light'));
    s.setRect({ x: 0, y: 0, width: 400, height: 300 });
    expect(textsIn(s)).toContain('MON0');
  });
});

describe('an egg', () => {
  test('MonCard shows its name and icon only', () => {
    const { scene } = fakeScene();
    const card = new MonCard(scene, { x: 4, y: 4, width: 150, height: 42 }, { theme });
    card.setMon(monView(0));
    card.setMon(eggMonView(3));
    const shown = textsIn(card).filter(Boolean);
    expect(shown).toContain('EGG');
    for (const t of ['Lv5', '0/0', 'FNT', '♂']) expect(shown).not.toContain(t);
    expect(images(card)).toContain('pokemon-icon-egg');
    card.setMon(monView(0));
    expect(textsIn(card)).toEqual(expect.arrayContaining(['Lv5', 'HP', '20/20']));
  });

  test('MonDetailPane shows how close it is to hatching', () => {
    const { scene } = fakeScene();
    const pane = new MonDetailPane(scene, { x: 160, y: 4, width: 220, height: 180 }, { theme });
    pane.setMon(eggMonView(3));
    expect(textsIn(pane)).toEqual(['EGG', "It's making sounds. It's almost ready to hatch!"]);
  });

  test('SummaryScreen has the one page; ▼ goes on to a Pokémon on the page it was on', () => {
    const { scene } = fakeScene();
    const s = new SummaryScreen(scene, { x: 0, y: 0, width: 384, height: 216 }, { theme });
    s.open([eggMonView(41), monView(1)], 0, { page: 'stats' });
    expect(s.page).toBe('info');
    const shown = textsIn(s).filter(Boolean);
    expect(shown).toEqual(expect.arrayContaining(['EGG', 'INFO', 'It looks like this EGG will take a long time to hatch.']));
    for (const t of ['STATS', 'MOVES', 'FNT', 'TRAINER MEMO', 'ABILITY']) expect(shown).not.toContain(t);
    expect(shown.some(t => /^Lv\d/.test(t))).toBe(false);
    s.handle('right');
    s.handle('confirm');
    expect(s.page).toBe('info');
    s.handle('down');
    expect(s.page).toBe('stats');
  });
});
