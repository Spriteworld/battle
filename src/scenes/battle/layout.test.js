import { battleLayout, compactInfos, rectsOverlap, BOTTOM_Y, trayWidth, PILL } from './layout.js';
import { SCREEN_WIDTH, SCREEN_HEIGHT, screenSize } from '../ui/screen.js';

const FORMATS = [
  ['single', 1, 1], ['double', 2, 2], ['triple', 3, 3], ['horde', 1, 5], ['boss', 2, 1], ['raid', 4, 1],
  ['sextuple', 6, 6],
];
// The narrowest screen, the widest FOV at 1920×1080 and one between.
const SCREENS = [screenSize(1920, 1080, 0), screenSize(1920, 1080, 5), screenSize(1920, 1080, 10)];
const EACH = FORMATS.flatMap(([f, p, e]) => SCREENS.map(s => [f, `${s.width}×${s.height}`, p, e, s]));

describe('battleLayout', () => {
  test.each(FORMATS)('%s: every battler has a sprite spot and an info box', (format, player, enemy) => {
    const layout = battleLayout(format, { player, enemy });
    const indices = [...Array(player).keys()].map(s => s * 2).concat([...Array(enemy).keys()].map(s => s * 2 + 1));
    expect(Object.keys(layout.battlers).map(Number).sort((a, b) => a - b)).toEqual(indices.sort((a, b) => a - b));
    expect(Object.keys(layout.infos).map(Number).sort((a, b) => a - b)).toEqual(indices);
  });

  test.each(EACH)('%s at %s: info boxes are on screen, above the bottom windows, and never overlap', (format, _, player, enemy, screen) => {
    const { infos, bottomY } = battleLayout(format, { player, enemy }, screen);
    const boxes = Object.values(infos);
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
      expect(box.y + box.height).toBeLessThanOrEqual(bottomY);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(rectsOverlap(boxes[i], boxes[j])).toBe(false);
    }
  });

  test.each(EACH)('%s at %s: the BACK button sits on the bottom row, clear of the info boxes and HUD rows', (format, _, player, enemy, screen) => {
    const { back, bottomY, infos, huds } = battleLayout(format, { player, enemy }, screen);
    expect(back.x).toBeGreaterThanOrEqual(0);
    expect(back.y + back.height).toBeLessThanOrEqual(bottomY);
    expect(back.y + back.height).toBeGreaterThan(bottomY - 4);
    for (const box of Object.values(infos)) expect(rectsOverlap(back, box)).toBe(false);
    for (const hud of Object.values(huds)) expect(rectsOverlap(back, trayRect(hud))).toBe(false);
  });

  test.each(EACH)('%s at %s: the ball button is over BACK, clear of the info boxes and HUD rows', (format, _, player, enemy, screen) => {
    const { ball, back, infos, huds } = battleLayout(format, { player, enemy }, screen);
    expect(rectsOverlap(ball, back)).toBe(false);
    for (const box of Object.values(infos)) expect(rectsOverlap(ball, box)).toBe(false);
    for (const hud of Object.values(huds)) expect(rectsOverlap(ball, trayRect(hud))).toBe(false);
  });

  test.each(EACH)('%s at %s: sprites stand on screen; slot 0 is leftmost', (format, _, player, enemy, screen) => {
    const { battlers } = battleLayout(format, { player, enemy }, screen);
    for (const spot of Object.values(battlers)) {
      expect(spot.x).toBeGreaterThan(0);
      expect(spot.x).toBeLessThan(screen.width);
      expect(spot.y).toBeLessThanOrEqual(screen.height);
    }
    for (const side of [0, 1]) {
      const xs = Object.values(battlers).filter(b => b.side === side).sort((a, b) => a.slot - b.slot).map(b => b.x);
      expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    }
  });

  test.each(EACH)('%s at %s: info boxes stay clear of the other side\'s Pokémon', (format, _, player, enemy, screen) => {
    const { battlers, infos } = battleLayout(format, { player, enemy }, screen);
    // A rough body for each sprite: 48 px wide and 40 tall at scale 1, standing on its spot.
    const body = b => ({ x: b.x - 24 * b.scale, y: b.y - 40 * b.scale, width: 48 * b.scale, height: 40 * b.scale });
    for (const box of Object.values(infos)) {
      for (const b of Object.values(battlers).filter(x => x.side !== box.side)) expect(rectsOverlap(box, body(b))).toBe(false);
    }
  });

  // The HUD row's tray (six balls), as a rect.
  const trayRect = (hud, n = 6) => ({ x: hud.dir === 1 ? hud.x : hud.x - trayWidth(n), y: hud.y, width: trayWidth(n),
    height: hud.height });
  // A box's pill rows, as a rect (a full row of the widest pills).
  const pillRect = box => ({ x: box.pills.dir === 1 ? box.x + box.pills.x : box.x + box.pills.x - box.pills.maxWidth,
    y: box.y, width: box.pills.maxWidth, height: box.pills.rows * (PILL.height + PILL.gap) - PILL.gap });

  test.each(EACH)('%s at %s: both HUD rows are on screen, clear of the info boxes and the bottom windows', (format, _, player, enemy, screen) => {
    const { huds, infos, bottomY } = battleLayout(format, { player, enemy }, screen);
    for (const side of [0, 1]) {
      const hud = huds[side];
      const row = { x: hud.dir === 1 ? hud.x : hud.x - hud.maxWidth, y: hud.y, width: hud.maxWidth, height: hud.height };
      expect(row.x).toBeGreaterThanOrEqual(0);
      expect(row.y).toBeGreaterThanOrEqual(0);
      expect(row.x + row.width).toBeLessThanOrEqual(screen.width);
      expect(row.y + row.height).toBeLessThanOrEqual(bottomY);
      for (const box of Object.values(infos)) expect(rectsOverlap(row, box)).toBe(false);
    }
    // The enemy's row sits under its boxes, the player's above theirs.
    expect(huds[1].dir).toBe(1);
    expect(huds[0].dir).toBe(-1);
    expect(rectsOverlap(trayRect(huds[0]), trayRect(huds[1]))).toBe(false);
  });

  test.each(EACH)('%s at %s, trainer: the enemy row is above its boxes, on screen and clear of every box, pill row and ability bar', (format, _, player, enemy, screen) => {
    const wild = battleLayout(format, { player, enemy }, screen);
    const { huds, infos, bottomY, abilityBars } = battleLayout(format, { player, enemy }, screen, { trainer: true });
    const hud = huds[1];
    const row = { x: hud.x, y: hud.y, width: hud.maxWidth, height: hud.height };
    const enemyBoxes = Object.values(infos).filter(b => b.side === 1);
    expect(row.y).toBeGreaterThanOrEqual(0);
    expect(row.x + row.width).toBeLessThanOrEqual(screen.width);
    expect(row.y + row.height).toBeLessThanOrEqual(Math.min(...enemyBoxes.map(b => b.y)));
    for (const box of Object.values(infos)) {
      expect(rectsOverlap(row, box)).toBe(false);
      expect(box.y + box.height).toBeLessThanOrEqual(bottomY);
      if (box.pills.mode === 'row') expect(rectsOverlap(row, pillRect(box))).toBe(false);
    }
    expect(rectsOverlap(row, abilityBars[1])).toBe(false);
    // The player's side doesn't move.
    expect(huds[0]).toEqual(wild.huds[0]);
    for (const [bi, box] of Object.entries(infos)) if (box.side === 0) expect(box).toEqual(wild.infos[bi]);
  });

  test.each(EACH)('%s at %s: pill rows sit beside their box on the field side, on screen and clear of every box', (format, _, player, enemy, screen) => {
    const { infos, bottomY } = battleLayout(format, { player, enemy }, screen);
    for (const box of Object.values(infos)) {
      expect(box.pills.dir).toBe(box.side === 1 ? 1 : -1);
      if (box.pills.mode !== 'row') continue;
      const r = pillRect(box);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(screen.width);
      expect(r.y + r.height).toBeLessThanOrEqual(bottomY);
      for (const other of Object.values(infos)) expect(rectsOverlap(r, other)).toBe(false);
    }
  });

  test('two columns of boxes show dots instead of a pill row', () => {
    const { infos } = battleLayout('sextuple', { player: 6, enemy: 6 });
    expect(Object.values(infos).every(b => b.pills.mode === 'dots')).toBe(true);
    expect(Object.values(battleLayout('double', { player: 2, enemy: 2 }).infos).every(b => b.pills.mode === 'row'))
      .toBe(true);
  });

  test('the weather chip anchors at the top right', () => {
    const { weather } = battleLayout('single', { player: 1, enemy: 1 });
    expect(weather).toEqual({ x: 380, y: 4, align: 'right' });
  });

  test('a wider FOV spreads the field out; boxes, full-size sprites and the bottom row keep their size', () => {
    const narrow = battleLayout('sextuple', { player: 6, enemy: 6 });
    const wide = battleLayout('sextuple', { player: 6, enemy: 6 }, screenSize(1920, 1080, 10));
    const width = l => l.battlers[11].x - l.battlers[1].x;
    expect(width(wide)).toBeGreaterThan(width(narrow) * 1.4);
    expect(wide.infos[1]).toMatchObject({ width: narrow.infos[1].width, height: narrow.infos[1].height });
    // A crowded side's shrunken sprites get some of their size back; a single's stay at 1.
    expect(wide.battlers[1].scale).toBeGreaterThan(narrow.battlers[1].scale);
    expect(wide.battlers[1].scale).toBeLessThanOrEqual(1);
    expect(battleLayout('single', { player: 1, enemy: 1 }, wide.screen).battlers[1].scale).toBe(1);
    // The lines move apart less than they spread.
    const gap = l => l.battlers[0].y - l.battlers[1].y;
    expect(gap(wide) / gap(narrow)).toBeLessThan(wide.screen.width / narrow.screen.width);
    expect(wide.message).toMatchObject({ x: 0, width: wide.screen.width, height: narrow.message.height });
    expect(wide.message.y + wide.message.height).toBe(wide.screen.height);
    expect(wide.arena.background.scale * 512).toBeGreaterThanOrEqual(wide.screen.width);
  });

  test('the default screen is the narrowest one', () => {
    expect(battleLayout('single', { player: 1, enemy: 1 }).screen).toEqual({ width: SCREEN_WIDTH, height: SCREEN_HEIGHT });
    expect(battleLayout('single', { player: 1, enemy: 1 }).bottomY).toBe(BOTTOM_Y);
  });

  test('6v6: both sides\' boxes are a 2×3 grid, slot 0 in the left column', () => {
    const { infos } = battleLayout('sextuple', { player: 6, enemy: 6 });
    for (const side of [0, 1]) {
      const boxes = [0, 1, 2, 3, 4, 5].map(slot => infos[slot * 2 + side]);
      expect(new Set(boxes.map(b => b.x)).size).toBe(2);
      expect(new Set(boxes.map(b => b.y)).size).toBe(3);
      expect(boxes[0].x).toBeLessThan(boxes[3].x);
      expect(boxes[0].y).toBe(boxes[3].y);
    }
  });

  test('single: PokeRogue\'s enemy feet line, the player\'s feet just above the bottom windows', () => {
    const layout = battleLayout('single', { player: 1, enemy: 1 });
    // PokeRogue's enemy base (236, 80) on 320×180, × 384/320, plus the 4px foot offset.
    expect(layout.battlers[1]).toMatchObject({ x: 283, y: 100, scale: 1 });
    expect(layout.battlers[0]).toMatchObject({ x: 127, scale: 1 });
    expect(layout.battlers[0].y).toBeLessThan(BOTTOM_Y);
    expect(layout.battlers[0].y).toBeGreaterThan(BOTTOM_Y - 8);
    expect(layout.infos[1]).toMatchObject({ variant: 'full', x: 10 });
    expect(layout.infos[0].x + layout.infos[0].width).toBe(SCREEN_WIDTH - 10);
  });

  test('boss and raid bosses get the wide box and a bigger sprite', () => {
    expect(battleLayout('raid', { player: 4, enemy: 1 }).infos[1].variant).toBe('boss');
    expect(battleLayout('raid', { player: 4, enemy: 1 }).battlers[1].scale).toBeGreaterThan(1);
    expect(battleLayout('boss', { player: 2, enemy: 1 }).infos[1].variant).toBe('boss');
    expect(battleLayout('raid', { player: 4, enemy: 1 }).infos[0].variant).toBe('mini');
  });

  test('the bottom row: command and fight windows share the message row', () => {
    const l = battleLayout('single', { player: 1, enemy: 1 });
    for (const r of [l.command, l.moves, l.moveInfo]) {
      expect(r.y).toBe(BOTTOM_Y);
      expect(r.y + r.height).toBe(SCREEN_HEIGHT);
    }
    expect(l.command.x + l.command.width).toBe(SCREEN_WIDTH);
  });

  test.each(EACH)('%s at %s: the ability bars sit on their side\'s edge, clear of the info boxes and bottom row',
    (format, _size, player, enemy, screen) => {
      const l = battleLayout(format, { player, enemy }, screen);
      const { 0: mine, 1: theirs } = l.abilityBars;
      expect(mine.x).toBe(0);
      expect(theirs.x + theirs.width).toBe(l.screen.width);
      for (const bar of [mine, theirs]) {
        expect(bar.y).toBeGreaterThanOrEqual(0);
        expect(bar.y + bar.height).toBeLessThanOrEqual(l.bottomY);
        for (const box of Object.values(l.infos)) expect(rectsOverlap(bar, box)).toBe(false);
      }
    });
});

describe('compactInfos', () => {
  test('a fainted enemy\'s gap closes from the top; the player\'s from the bottom', () => {
    const layout = battleLayout('triple', { player: 3, enemy: 3 });
    const { infos } = layout;
    // Enemy slot 0 (battlerIndex 1) fainted: slots 1 and 2 move up into the first two rows.
    const enemy = compactInfos(layout, [3, 5]);
    expect(enemy[3]).toMatchObject({ y: infos[1].y, slot: 1 });
    expect(enemy[5]).toMatchObject({ y: infos[3].y, slot: 2 });
    // Player slot 2 (battlerIndex 4) fainted: slots 0 and 1 move down beside the bottom windows.
    const player = compactInfos(layout, [0, 2]);
    expect(player[0].y).toBe(infos[2].y);
    expect(player[2].y).toBe(infos[4].y);
  });

  test('with everyone on the field nothing moves', () => {
    const layout = battleLayout('sextuple', { player: 6, enemy: 6 });
    const all = Object.keys(layout.infos).map(Number);
    const spots = compactInfos(layout, all);
    for (const bi of all) expect(spots[bi]).toMatchObject({ x: layout.infos[bi].x, y: layout.infos[bi].y });
  });

  test('the player\'s two columns refill in slot order', () => {
    const layout = battleLayout('sextuple', { player: 6, enemy: 6 });
    const spots = compactInfos(layout, [2, 4, 6, 8, 10]); // slot 0 fainted
    expect(spots[2]).toMatchObject({ x: layout.infos[2].x, y: layout.infos[2].y });
    expect(spots[10]).toMatchObject({ x: layout.infos[10].x, y: layout.infos[10].y });
  });

  test('doubles close up too: the survivor takes the top enemy spot or the bottom player spot', () => {
    const layout = battleLayout('double', { player: 2, enemy: 2 });
    const spots = compactInfos(layout, [0, 3]); // player slot 1 and enemy slot 0 fainted
    expect(spots[0]).toMatchObject({ x: layout.infos[2].x, y: layout.infos[2].y });
    expect(spots[3]).toMatchObject({ x: layout.infos[1].x, y: layout.infos[1].y });
  });

  test('a single battle keeps its spots', () => {
    const layout = battleLayout('single', { player: 1, enemy: 1 });
    expect(compactInfos(layout, [0, 1])).toMatchObject({ 0: layout.infos[0], 1: layout.infos[1] });
  });
});
