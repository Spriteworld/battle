import Phaser from 'phaser';
import PartyScreen, { FIELD_PARTY_MENU } from './PartyScreen.js';
import InputController from '../input/InputController.js';
import { getTheme } from '../ui/themes.js';
import { SCREEN_WIDTH, SCREEN_HEIGHT } from '../ui/screen.js';
import { fakeScene, textsIn, flush } from '../testing/fakeScene.testUtil.js';
import { monView } from './testMons.testUtil.js';

const theme = getTheme('dark');
const party = (n = 3, over = {}) => Array.from({ length: n }, (_, i) => monView(i, over[i]));

function makeBattle(opts = {}) {
  const fake = fakeScene(opts.fake);
  const input = new InputController();
  const screen = new PartyScreen(fake.scene, { theme, input, ...opts });
  return { ...fake, input, screen };
}

function makeField(opts = {}) {
  const fake = fakeScene();
  const screen = new PartyScreen(fake.scene, { theme, rect: { x: 0, y: 0, width: 400, height: 300 }, shade: false, ...opts });
  return { ...fake, screen };
}

describe('PartyScreen (battle)', () => {
  test('starts hidden at depth 200; select draws cards, the pane and the prompt', () => {
    const { screen } = makeBattle();
    expect([screen.visible, screen.depth]).toEqual([false, 200]);
    screen.select(party(2), { prompt: 'Choose a POKéMON.' });
    expect(screen.visible).toBe(true);
    expect(textsIn(screen)).toEqual(expect.arrayContaining(['MON0', 'MON1', 'Choose a POKéMON.', 'POUND', 'ADAMANT']));
    expect(screen.list[0]).toBeInstanceOf(Phaser.GameObjects.Rectangle);
  });

  test('confirm opens SHIFT / SUMMARY / CANCEL; SHIFT resolves the pick', async () => {
    const { screen, input } = makeBattle();
    const picked = screen.select(party(3));
    input.dispatch('down');
    input.dispatch('confirm');
    expect(screen.mode).toBe('menu');
    expect(screen.prompt).toBe('Do what with MON1?');
    expect(screen.menu.visible).toBe(true);
    input.dispatch('confirm');
    await expect(picked).resolves.toEqual({ index: 1, value: 'shift' });
    expect(input.dispatch('confirm')).toBe(false);
  });

  test('CANCEL and cancel close only the sub-menu', async () => {
    const { screen, input } = makeBattle();
    screen.select(party(2));
    input.dispatch('confirm');
    input.dispatch('cancel');
    await flush();
    expect([screen.mode, screen.menu.visible, screen.prompt]).toEqual(['list', false, 'Choose a POKéMON.']);
    input.dispatch('confirm');
    input.dispatch('down');
    input.dispatch('down');
    input.dispatch('confirm');
    await flush();
    expect(screen.mode).toBe('list');
  });

  test('SUMMARY opens the summary of the card; closing it comes back to the list', async () => {
    const { screen, input } = makeBattle();
    screen.select(party(3));
    input.dispatch('down');
    input.dispatch('confirm');
    input.dispatch('down');
    input.dispatch('confirm');
    await flush();
    expect(screen.mode).toBe('summary');
    expect(screen.summary.visible).toBe(true);
    input.dispatch('down');
    input.dispatch('cancel');
    expect(screen.mode).toBe('list');
    expect(screen.index).toBe(2);
  });

  test('item mode (no menu) picks on confirm; cancel resolves null unless it can\'t', async () => {
    const { screen, input } = makeBattle();
    const pick = screen.select(party(2), { menu: null });
    input.dispatch('confirm');
    await expect(pick).resolves.toEqual({ index: 0, value: null });
    const forced = screen.select(party(2), { canBack: false, menu: null });
    let done = false;
    forced.then(() => { done = true; });
    input.dispatch('cancel');
    await flush();
    expect(done).toBe(false);
    input.dispatch('confirm');
    await forced;
    const back = screen.select(party(2));
    input.dispatch('cancel');
    await expect(back).resolves.toBeNull();
  });

  test('starts on the first selectable card; an unselectable SHIFT still resolves', async () => {
    const { screen, input } = makeBattle();
    const p = party(3, { 0: { selectable: false } });
    const pick = screen.select(p);
    expect(screen.index).toBe(1);
    input.dispatch('up');
    input.dispatch('confirm');
    input.dispatch('confirm');
    await expect(pick).resolves.toEqual({ index: 0, value: 'shift' });
  });

  test('setScreen centres on a wider screen; setTheme rebuilds an open screen', () => {
    const { screen } = makeBattle({ screen: { width: SCREEN_WIDTH + 100, height: SCREEN_HEIGHT + 20 } });
    screen.select(party(1));
    expect(screen.list[0].width).toBe(SCREEN_WIDTH + 100);
    screen.setScreen(null);
    expect(screen.list[0].width).toBe(SCREEN_WIDTH);
    screen.setTheme(getTheme('light'));
    expect(textsIn(screen)).toContain('MON0');
  });

  test('hide and destroy release the input', () => {
    const { screen, input } = makeBattle();
    screen.select(party(1));
    screen.hide();
    expect(screen.visible).toBe(false);
    expect(input.dispatch('confirm')).toBe(false);
    screen.select(party(1));
    screen.destroy();
    expect(input.dispatch('confirm')).toBe(false);
  });
});

describe('PartyScreen pointer', () => {
  const zones = s => s.list.filter(o => o instanceof Phaser.GameObjects.Zone && o.visible);

  test('hover moves the cursor; a click opens the sub-menu for that card', () => {
    const { screen } = makeBattle();
    screen.select(party(3));
    expect(zones(screen)).toHaveLength(3);
    zones(screen)[2].emit('pointerover');
    expect(screen.index).toBe(2);
    zones(screen)[1].emit('pointerdown', { button: 0 });
    expect([screen.index, screen.mode]).toEqual([1, 'menu']);
    zones(screen)[0].emit('pointerover'); // the sub-menu has the input now
    expect(screen.index).toBe(1);
  });

  test('a right click backs out; the shade takes left clicks', async () => {
    const { screen } = makeBattle();
    const right = { button: 2, rightButtonDown: () => true };
    const back = screen.select(party(2));
    screen.list[0].emit('pointerdown', { button: 0 });
    expect(screen.mode).toBe('list');
    screen.list[0].emit('pointerdown', right);
    await expect(back).resolves.toBeNull();
  });
});

describe('PartyScreen (field, driven by handle)', () => {
  test('`menu` can give each card its own rows; the window grows to fit them', () => {
    const { screen } = makeField();
    const onPick = jest.fn();
    const menu = i => [...(i === 1 ? [{ label: 'SWEET SCENT', value: 'scent' }] : []), ...FIELD_PARTY_MENU];
    screen.open(party(2), { menu, onPick });
    const size = () => ({ w: screen.menu._rect.width, h: screen.menu._rect.height, right: screen.menu._rect.x + screen.menu._rect.width });
    screen.handle('confirm');
    const plain = size();
    expect(screen.menu.items).toHaveLength(3);
    screen.handle('cancel');
    screen.handle('down');
    screen.handle('confirm');
    expect(size()).toEqual({ w: expect.any(Number), h: plain.h + 14, right: plain.right });
    expect(size().w).toBeGreaterThan(plain.w);
    screen.handle('confirm');
    expect(onPick).toHaveBeenCalledWith(1, 'scent');
  });

  test('SWITCH starts a swap; the second card ends it with onSwap', () => {
    const onSwap = jest.fn();
    const { screen } = makeField();
    screen.open(party(3), { menu: FIELD_PARTY_MENU, swap: 'switch', onSwap });
    screen.handle('confirm');
    screen.handle('confirm'); // SWITCH
    expect(screen.mode).toBe('swap');
    expect(screen.prompt).toBe('Move to where?');
    screen.handle('down');
    screen.handle('down');
    screen.handle('confirm');
    expect(onSwap).toHaveBeenCalledWith(0, 2);
    expect(screen.mode).toBe('list');
    screen.setParty([party(3)[2], party(3)[1], party(3)[0]], 2);
    expect(screen.index).toBe(2);
  });

  test('the two cards slide off the list, change and slide back, and keys wait for them', async () => {
    const { screen, clock } = makeField();
    const mons = party(3);
    const names = () => screen._cards.map(c => c._mon?.name);
    const onSwap = jest.fn(() => screen.setParty([mons[2], mons[1], mons[0]], 2));
    screen.open(mons, { menu: FIELD_PARTY_MENU, swap: 'switch', onSwap });
    const [first, , last] = screen._cards;
    const home = first.x;
    for (const key of ['confirm', 'confirm', 'down', 'down', 'confirm']) screen.handle(key);
    expect(onSwap).toHaveBeenCalledTimes(1); // the party has changed; the cards still show it as it was
    expect(names().slice(0, 3)).toEqual(['MON0', 'MON1', 'MON2']);
    expect(screen.handle('up')).toBe(true);
    expect(screen.index).toBe(2);
    await clock.run({ until: () => first.x !== home });
    expect(first.x + screen._layout.cardSize.width).toBeLessThanOrEqual(0);
    expect(last.x).toBe(first.x);
    expect(names().slice(0, 3)).toEqual(['MON2', 'MON1', 'MON0']);
    await clock.run();
    expect([first.x, last.x, first.mask, last.mask]).toEqual([home, home, null, null]);
    screen.handle('up');
    expect(screen.index).toBe(1);
  });

  test('closed or laid out again in the middle of a slide, the cards are where they belong', () => {
    const mons = party(2);
    for (const stop of [s => s.hide(), s => s.setTheme(theme), s => s.destroy()]) {
      const { screen, scene } = makeField();
      screen.open(mons, { menu: FIELD_PARTY_MENU, swap: 'switch', onSwap: () => screen.setParty([mons[1], mons[0]], 1) });
      for (const key of ['confirm', 'confirm', 'down', 'confirm']) screen.handle(key);
      const left = scene.tweens.active.size;
      stop(screen);
      expect(scene.tweens.active.size).toBe(left - 1);
      if (screen._cards[0].scene) expect(screen._cards.map(c => c._mon?.name).slice(0, 2)).toEqual(['MON1', 'MON0']);
    }
  });

  test('with slideMs 0 the cards just change', () => {
    const mons = party(2);
    const { screen } = makeField();
    screen.open(mons, { menu: FIELD_PARTY_MENU, swap: 'switch', slideMs: 0, onSwap: () => screen.setParty([mons[1], mons[0]], 1) });
    for (const key of ['confirm', 'confirm', 'down', 'confirm']) screen.handle(key);
    expect(screen._cards[0]._mon.name).toBe('MON1');
    screen.handle('up');
    expect(screen.index).toBe(0);
  });

  test('cancel ends a swap, then closes; the sub-menu moves with up / down', () => {
    const onClose = jest.fn();
    const onPick = jest.fn();
    const { screen } = makeField();
    screen.open(party(2), { menu: [...FIELD_PARTY_MENU, { label: 'ITEM', value: 'item' }], swap: 'switch', onClose, onPick });
    screen.handle('confirm');
    screen.handle('up'); // wraps to ITEM
    expect(screen.menu.index).toBe(3);
    screen.handle('confirm');
    expect(onPick).toHaveBeenCalledWith(0, 'item');
    screen.handle('confirm');
    screen.handle('confirm');
    expect(screen.mode).toBe('swap');
    screen.handle('cancel');
    expect(screen.mode).toBe('list');
    screen.handle('cancel');
    expect(onClose).toHaveBeenCalled();
    expect(screen.handle('left')).toBe(true);
  });

  test('openSummary goes straight to a mon\'s summary; hidden it ignores actions', () => {
    const { screen } = makeField();
    screen.open(party(3), { menu: FIELD_PARTY_MENU });
    screen.openSummary(1);
    expect([screen.mode, screen.summary.index]).toEqual(['summary', 1]);
    screen.handle('right');
    expect(screen.summary.page).toBe('stats');
    screen.hide();
    expect(screen.handle('confirm')).toBe(false);
  });
});

describe('PartyScreen holes', () => {
  test('up / down step over empty slots', () => {
    const { screen } = makeField();
    screen.open([monView(0), null, monView(2)], { menu: FIELD_PARTY_MENU });
    screen.handle('down');
    expect(screen.index).toBe(2);
    screen.handle('down');
    expect(screen.index).toBe(0);
    screen.handle('up');
    expect(screen.index).toBe(2);
  });
});

describe('PartyScreen summary', () => {
  test('hides the cards, pane and prompt while the summary is open, and shows them after', () => {
    const { screen } = makeField();
    screen.open(party(2), { menu: FIELD_PARTY_MENU, prompt: 'Choose a POKéMON.' });
    screen.openSummary(0);
    const shown = o => o.visible !== false;
    expect(screen.list.filter(shown).some(o => o.constructor.name === 'MonCard')).toBe(false);
    screen.handle('cancel');
    expect(screen.mode).toBe('list');
    expect(screen.list.filter(shown).some(o => o.constructor.name === 'MonCard')).toBe(true);
  });
});

describe('PartyScreen shiny', () => {
  const icons = screen => screen.list.filter(o => o.constructor.name === 'MonCard' && o.visible).map(c => c._icon.texture.key);

  test('a shiny mon\'s card shows its shiny icon; the others keep theirs', () => {
    const { screen } = makeBattle();
    screen.select(party(3, { 1: { shiny: true } }));
    expect(icons(screen)).toEqual(['pokemon-icon-252', 'pokemon-icon-shiny-253', 'pokemon-icon-254']);
  });

  test('setParty and reopening update the icons to the new shiny state', () => {
    const { screen } = makeField();
    screen.open(party(2), { menu: FIELD_PARTY_MENU });
    expect(icons(screen)).toEqual(['pokemon-icon-252', 'pokemon-icon-253']);
    screen.setParty(party(2, { 0: { shiny: true } }));
    expect(icons(screen)).toEqual(['pokemon-icon-shiny-252', 'pokemon-icon-253']);
    screen.hide();
    screen.open(party(2, { 1: { shiny: true } }), { menu: FIELD_PARTY_MENU });
    expect(icons(screen)).toEqual(['pokemon-icon-252', 'pokemon-icon-shiny-253']);
  });

  test('a swap carries the shiny icon to the new slot', () => {
    const { screen } = makeField();
    const mons = party(3, { 0: { shiny: true } });
    screen.open(mons, { menu: FIELD_PARTY_MENU, swap: 'switch', onSwap: () => {} });
    screen.setParty([mons[2], mons[1], mons[0]], 2);
    expect(icons(screen)).toEqual(['pokemon-icon-254', 'pokemon-icon-253', 'pokemon-icon-shiny-252']);
  });

  test('the summary of a shiny mon shows the star and its shiny front sprite', () => {
    const { screen } = makeField();
    screen.open(party(2, { 1: { shiny: true } }), { menu: FIELD_PARTY_MENU });
    screen.openSummary(1);
    const keys = [];
    const walk = (o) => {
      if (o instanceof Phaser.GameObjects.Image && o.visible) keys.push(o.texture.key);
      for (const c of o.list ?? []) walk(c);
    };
    walk(screen.summary);
    expect(keys).toContain('pokemon-front-shiny-253');
    expect(textsIn(screen.summary).join(' ')).toMatch(/★/);
    screen.handle('cancel');
    screen.openSummary(0);
    keys.length = 0;
    walk(screen.summary);
    expect(keys).toContain('pokemon-front-252');
    expect(textsIn(screen.summary).join(' ')).not.toMatch(/★/);
  });
});

describe('PartyScreen (cards only)', () => {
  test('draws the cards without the pane or prompt; the cursor, setParty and the pick work', () => {
    const { screen } = makeField({ rect: { x: 0, y: 0, width: 160, height: 260 }, cardsOnly: true });
    const onPick = jest.fn();
    screen.open(party(2), { prompt: 'Which?', menu: null, onPick });
    expect(textsIn(screen)).toEqual(expect.arrayContaining(['MON0', 'MON1']));
    expect(textsIn(screen)).not.toEqual(expect.arrayContaining(['ADAMANT']));
    expect(screen.prompt).toBe('');
    screen.handle('down');
    screen.setParty(party(2));
    screen.handle('confirm');
    expect(onPick).toHaveBeenCalledWith(1, null);
  });
});

describe('PartyScreen moves', () => {
  const move = (name, over = {}) => ({ name, type: 'NORMAL', category: 'physical', power: 40, accuracy: 100, pp: 10, maxPp: 20,
    description: `${name} does this.`, ...over });
  /** A field screen with MON1's moves open; each change is made on `known`. */
  function openMoves({ known = [move('POUND'), move('CUT', { forgettable: false })], pool = [move('GUST'), move('PECK')] } = {}) {
    const { screen } = makeField();
    const onChange = jest.fn((slot, i) => {
      const [old] = known.splice(slot, 1, pool[i]);
      pool.splice(i, 1, ...(old ? [old] : []));
    });
    const onClose = jest.fn();
    screen.open(party(2), { index: 1 });
    screen.openMoves(1, { views: () => ({ moves: known, choices: pool }), onChange, onClose });
    return { screen, known, onChange, onClose };
  }
  const press = (screen, ...actions) => actions.forEach(a => screen.handle(a));

  test('takes the detail pane\'s place, with the cards still up', () => {
    const { screen } = openMoves();
    expect(screen.mode).toBe('moves');
    expect(screen.prompt).toBe("Change which of MON1's moves?");
    expect(textsIn(screen.movesPane)).toEqual(expect.arrayContaining(['POUND', 'CUT', '10/20', 'GUST', 'PECK', 'POUND does this.']));
    expect(textsIn(screen)).toEqual(expect.arrayContaining(['MON0', 'MON1']));
    expect(screen._pane.visible).toBe(false);
  });

  test('a known move, then the one to use: they swap and the cursor is back on the first list', () => {
    const { screen, known, onChange } = openMoves();
    press(screen, 'confirm');
    expect(screen.prompt).toBe('Swap POUND for which move?');
    press(screen, 'down');
    expect(textsIn(screen.movesPane)).toContain('PECK does this.');
    press(screen, 'confirm');
    expect(onChange).toHaveBeenCalledWith(0, 1);
    expect(known[0].name).toBe('PECK');
    expect(screen.movesPane.snapshot).toMatchObject({ stage: 'slot', slot: 0 });
    expect(screen.mode).toBe('moves');
  });

  test('a free place takes a move; only the first one has the cursor', () => {
    const { screen, onChange } = openMoves();
    press(screen, 'up');
    expect(screen.movesPane.snapshot.slot).toBe(2);
    press(screen, 'confirm', 'confirm');
    expect(onChange).toHaveBeenCalledWith(2, 0);
  });

  test('an HM move stays, and with nothing to use none can be picked', () => {
    const { screen, onChange } = openMoves();
    press(screen, 'down', 'confirm');
    expect(screen.movesPane.snapshot.stage).toBe('slot');
    expect(screen.prompt).not.toMatch(/Change which/);
    const none = openMoves({ pool: [] });
    press(none.screen, 'confirm');
    expect(none.screen.prompt).toBe('There are no other moves to use.');
    expect(textsIn(none.screen.movesPane)).toContain('NO OTHER MOVES');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('cancel goes back a step, then to the cards', () => {
    const { screen, onClose } = openMoves();
    press(screen, 'confirm', 'cancel');
    expect([screen.mode, screen.movesPane.snapshot.stage]).toEqual(['moves', 'slot']);
    press(screen, 'cancel');
    expect([screen.mode, screen.movesPane.visible, screen._pane.visible, screen.index]).toEqual(['list', false, true, 1]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('a click picks a row, a right click backs out, the cards take none', () => {
    const { screen, onChange } = openMoves();
    const zones = () => screen.movesPane.list.filter(o => o instanceof Phaser.GameObjects.Zone);
    const click = { button: 0 };
    zones()[1].emit('pointerdown', click); // the first is the pane's own, for a right click
    expect(screen.movesPane.snapshot.stage).toBe('choice');
    const right = { button: 2, rightButtonDown: () => true };
    zones()[1].emit('pointerdown', right);
    expect(screen.movesPane.snapshot.stage).toBe('slot');
    screen._cards[0].hit.emit('pointerdown', click);
    expect([screen.mode, screen.index]).toEqual(['moves', 1]);
    zones()[1].emit('pointerdown', click);
    zones().at(-1).emit('pointerdown', click);
    expect(onChange).toHaveBeenCalledWith(0, 1);
    screen._cards[0].hit.emit('pointerdown', right);
    expect(screen.mode).toBe('list');
  });

  test('a new theme keeps the place', () => {
    const { screen } = openMoves();
    press(screen, 'confirm', 'down');
    const { snapshot } = screen.movesPane;
    screen.setTheme(getTheme('light'));
    expect(screen.movesPane.snapshot).toEqual(snapshot);
    expect(screen.movesPane.visible).toBe(true);
    expect(screen.prompt).toBe('Swap POUND for which move?');
  });
});
