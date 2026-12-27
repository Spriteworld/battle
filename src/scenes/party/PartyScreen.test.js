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
