import SideHud from './SideHud.js';
import Tooltip from '../ui/Tooltip.js';
import { battleLayout, trayWidth, TRAY } from './layout.js';
import { trayBalls, conditionChips } from './indicators.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const dark = getTheme('dark');
const single = battleLayout('single', { player: 1, enemy: 1 });

const party = [
  { partyIndex: 0, name: 'TREECKO', level: 5, hp: 20, maxHp: 20, status: null, fainted: false, seen: true },
  { partyIndex: 1, name: 'WURMPLE', level: 4, hp: 0, maxHp: 17, status: null, fainted: true, seen: true },
  { partyIndex: 2, name: 'RALTS', level: 6, hp: 9, maxHp: 19, status: 'POISON', fainted: false, seen: false },
];

function make(side = 1, opts = {}) {
  const fake = fakeScene();
  const tooltip = new Tooltip(fake.scene, { theme: dark, bounds: single.full });
  const hud = new SideHud(fake.scene, single.huds[side], { theme: dark, tooltip, ...opts });
  return { ...fake, tooltip, hud };
}

describe('SideHud', () => {
  test('sits at its HUD spot over the field', () => {
    const { hud } = make(1);
    expect([hud.x, hud.y]).toEqual([single.huds[1].x, single.huds[1].y]);
    expect(hud.depth).toBe(50);
  });

  test('a trainer\'s name leads the tray, the balls and chips after it; it can change or go', () => {
    const { hud } = make(1, { name: 'SWIMMER' });
    hud.setBalls(trayBalls(party)).setChips(conditionChips({ REFLECT: { turns: 5 } }));
    const room = Math.ceil(hud._name.displayWidth) + 3;
    expect(hud.trainerName).toBe('SWIMMER');
    expect(hud._name.visible).toBe(true);
    expect(hud._name.x).toBe(TRAY.padX);
    expect(hud.trayWidth).toBe(trayWidth(6) + room);
    expect(hud._ballHits[0].x).toBe(TRAY.padX + room);
    expect(hud._chipObjs[0].x).toBe(hud.trayWidth + 2);
    hud.setTrainerName('ACE TRAINER KATE');
    expect(hud.trayWidth).toBe(trayWidth(6) + Math.ceil(hud._name.displayWidth) + 3);
    expect(hud._chipObjs[0].x).toBe(hud.trayWidth + 2);
    hud.setTrainerName(null);
    expect(hud.trainerName).toBe(null);
    expect(hud.trayWidth).toBe(trayWidth(6));
    expect(hud._ballHits[0].x).toBe(TRAY.padX);
  });

  test('the name restyles with the theme', () => {
    const { hud } = make(1, { name: 'SWIMMER' });
    const light = getTheme('light');
    hud.setTheme(light);
    expect(hud._name.getData('uiStyle').styleName).toBe('info');
    expect(hud._name.style.color).toBe(light.text.info.color);
  });

  test('a tray with one ball per slot, sized to fit; the enemy\'s runs right, the player\'s left', () => {
    const enemy = make(1).hud.setBalls(trayBalls(party));
    expect(enemy.balls.map(b => b.state)).toEqual(['ok', 'fainted', 'status', 'empty', 'empty', 'empty']);
    expect(enemy.trayWidth).toBe(trayWidth(6));
    expect(enemy.tray.x).toBe(0);
    expect(enemy._ballHits.filter(h => h.visible)).toHaveLength(6);
    expect(enemy._ballHits[1].x).toBe(TRAY.padX + TRAY.ball + TRAY.gap);
    expect(enemy._ballGfx.commands.some(c => c[0] === 'fillRect')).toBe(true);
    const player = make(0).hud.setBalls(trayBalls(party, { own: true }));
    expect(player.tray.x).toBe(-trayWidth(6));
  });

  test('hovering a ball names it; an enemy not yet seen is ???; an empty slot shows nothing', () => {
    const { hud, tooltip } = make(1);
    hud.setBalls(trayBalls(party));
    hud._ballHits[0].emit('pointerover');
    expect(tooltip.text).toBe('TREECKO Lv5');
    hud._ballHits[2].emit('pointerover');
    expect(tooltip.text).toBe('???');
    hud._ballHits[2].emit('pointerout');
    hud._ballHits[4].emit('pointerover');
    expect(tooltip.visible).toBe(false);
  });

  test('the same balls twice redraws nothing; a change redraws', () => {
    const { hud } = make(1);
    hud.setBalls(trayBalls(party));
    const n = hud._ballGfx.commands.length;
    hud.setBalls(trayBalls(party));
    expect(hud._ballGfx.commands.length).toBe(n);
    hud.setBalls(trayBalls(party.map(m => ({ ...m, fainted: true }))));
    expect(hud.balls.every(b => b.state === 'fainted' || b.state === 'empty')).toBe(true);
  });

  test('chips follow the tray in its direction', () => {
    const chips = conditionChips({ REFLECT: { turns: 5 }, SPIKES: { layers: 2 } });
    const enemy = make(1).hud.setBalls(trayBalls(party)).setChips(chips);
    const [a, b] = enemy._chipObjs;
    expect(enemy.chips.map(c => c.label)).toEqual(['REFLCT 5', 'SPIKES ×2']);
    expect(a.x).toBe(trayWidth(6) + 2);
    expect(b.x).toBe(a.x + a.pillWidth + 2);
    const player = make(0).hud.setBalls(trayBalls(party, { own: true })).setChips(chips);
    const p = player._chipObjs[0];
    expect(p.x + p.pillWidth).toBe(-(trayWidth(6) + 2));
  });

  test('a wild enemy has no tray: the chips start at the spot; fewer chips hide the rest', () => {
    const { hud } = make(1, { showTray: false });
    hud.setBalls(trayBalls(party)).setChips(conditionChips({ MIST: { turns: 3 }, SAFEGUARD: { turns: 2 } }));
    expect(hud.tray.visible).toBe(false);
    expect(hud.trayWidth).toBe(0);
    expect(hud._chipObjs[0].x).toBe(0);
    hud.setChips(conditionChips({ MIST: { turns: 2 } }));
    expect(hud._chipObjs.filter(c => c.visible)).toHaveLength(1);
    hud.setTrayShown(true);
    expect(hud._chipObjs[0].x).toBe(trayWidth(6) + 2);
  });

  test('slideIn brings the tray in from behind its edge', async () => {
    const { hud, clock } = make(1);
    hud.setBalls(trayBalls(party));
    const done = hud.slideIn();
    expect(hud.tray.x).toBe(-48);
    expect(hud.tray.alpha).toBe(0);
    await clock.run();
    await done;
    expect([hud.tray.x, hud.tray.alpha]).toEqual([0, 1]);
  });

  test('place moves it to a new spot; setTheme recolours the balls', () => {
    const { hud } = make(0);
    hud.setBalls(trayBalls(party, { own: true }));
    const wide = battleLayout('single', { player: 1, enemy: 1 }, { width: 512, height: 216 });
    hud.place(wide.huds[0]);
    expect(hud.x).toBe(wide.huds[0].x);
    const light = getTheme('light');
    hud.setTheme(light);
    const colors = hud._ballGfx.commands.filter(c => c[0] === 'fillStyle').map(c => c[1]);
    expect(colors).toContain(light.indicators.ball.ok);
  });
});
