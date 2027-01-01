import LearnMoveScreen, { learnMoveLayout } from './LearnMoveScreen.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn } from '../testing/fakeScene.testUtil.js';
import { monView } from './testMons.testUtil.js';

const theme = getTheme('dark');
const FRESH = { name: 'ABSORB', type: 'GRASS', category: 'special', power: 20, accuracy: 100, pp: 20, maxPp: 20,
  description: 'Absorbs half the damage inflicted.' };

function open(opts = {}, moves = monView().moves) {
  const { scene } = fakeScene();
  const picks = [];
  const screen = new LearnMoveScreen(scene, { theme, ...opts });
  screen.open(moves, FRESH, { name: 'TREECKO', onPick: i => picks.push(i) });
  return { screen, picks };
}

describe('LearnMoveScreen', () => {
  test('shows the highlighted move and the new one with power, accuracy, PP, category and description', () => {
    const { screen } = open();
    const shown = textsIn(screen);
    for (const s of ['TREECKO', 'POUND', 'LEER', 'ABSORB', '40', '20', '100', 'PHYSICAL', 'SPECIAL', FRESH.description,
      'Pounds the foe with forelegs or tail.']) expect(shown).toContain(s);
    expect(shown).not.toContain('STATUS');
    screen.handle('down');
    expect(textsIn(screen)).toEqual(expect.arrayContaining(['STATUS', 'Frightens the foe with a leer to lower DEFENSE.']));
    expect(screen.prompt).toBe('Forget LEER for ABSORB?');
  });

  test("confirm gives the move; DON'T LEARN and cancel give null", () => {
    const { screen, picks } = open();
    expect(textsIn(screen)).toContain("DON'T LEARN");
    screen.handle('down');
    screen.handle('confirm');
    screen.handle('down');
    expect(screen.prompt).toBe("Don't learn ABSORB?");
    screen.handle('confirm');
    screen.handle('cancel');
    expect(picks).toEqual([1, null, null]);
    screen.handle('down'); // wraps
    expect(screen.index).toBe(0);
  });

  test("an HM move isn't picked, and the prompt says so until the cursor moves", () => {
    const [a, b] = monView().moves;
    const { screen, picks } = open({}, [{ ...a, forgettable: false }, b]);
    screen.handle('confirm');
    expect(picks).toEqual([]);
    expect(screen.prompt).toMatch(/HM/);
    screen.handle('down');
    expect(screen.prompt).toMatch(/^Forget LEER/);
  });

  test('the panes and list fill the rect over the prompt, without overlapping', () => {
    for (const rect of [{ x: 0, y: 0, width: 384, height: 216 }, { x: 4, y: 4, width: 392, height: 292 }]) {
      const L = learnMoveLayout(rect);
      expect(L.current.y + L.current.height).toBeLessThan(L.fresh.y);
      expect(L.fresh.y + L.fresh.height).toBe(L.list.y + L.list.height);
      expect(L.fresh.y + L.fresh.height).toBeLessThanOrEqual(L.message.y);
      expect(L.list.x + L.list.width).toBeLessThan(L.current.x);
    }
  });
});
