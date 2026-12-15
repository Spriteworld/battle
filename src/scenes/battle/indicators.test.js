import { VOLATILE } from '@spriteworld/data';
import { VOLATILE_PILLS, stagePills, volatilePills, infoPills, weatherChip, conditionChips, sideSlotEffects,
  trayBalls, ballPixels, BALL_PIXELS, flowPills, pillTextOn, pillFill, teraPill } from './indicators.js';
import { getTheme } from '../ui/themes.js';

describe('VOLATILE_PILLS', () => {
  test('every key is a data VOLATILE key, with a tone every built-in theme colours', () => {
    const keys = new Set(Object.values(VOLATILE));
    for (const [key, p] of Object.entries(VOLATILE_PILLS)) {
      expect(keys.has(key)).toBe(true);
      for (const t of ['dark', 'light']) expect(getTheme(t).indicators.pill[p.tone]).toEqual(expect.any(Number));
    }
  });

  test('labels are short enough for a pill', () => {
    for (const p of Object.values(VOLATILE_PILLS)) expect(p.label.length).toBeLessThanOrEqual(6);
  });
});

describe('stagePills', () => {
  test('shows non-zero stages in stat order, up and down', () => {
    expect(stagePills({ speed: -1, attack: 2, defense: 0 }, 3)).toEqual([
      { key: 'stage:attack', label: 'ATK+2', tone: 'up', tooltip: 'Attack +2 stages' },
      { key: 'stage:speed', label: 'SPE-1', tone: 'down', tooltip: 'Speed -1 stage' },
    ]);
  });

  test('Gen 1 shows one Special stage', () => {
    const pills = stagePills({ spAttack: 1, spDefense: 1 }, 1);
    expect(pills.map(p => p.label)).toEqual(['SPC+1']);
    expect(pills[0].tooltip).toBe('Special +1 stage');
  });

  test('nothing without stages', () => {
    expect(stagePills(undefined, 3)).toEqual([]);
  });
});

describe('volatilePills', () => {
  test('keeps the pill order and leaves out moment-long tags', () => {
    expect(volatilePills(['PROTECTED', 'CONFUSED', 'SEEDED', 'FLINCHED', 'SUBSTITUTE']).map(p => p.label))
      .toEqual(['SEED', 'CONF']);
  });
});

describe('infoPills', () => {
  test('volatiles first, then stages', () => {
    expect(infoPills({ tags: ['SEEDED'], stages: { attack: -1 } }, 3).map(p => p.label)).toEqual(['SEED', 'ATK-1']);
  });

  test('a Terastallized battler\'s TERA pill comes first', () => {
    expect(infoPills({ teraType: 'WATER', tags: ['SEEDED'], stages: { attack: 1 } }, 9).map(p => p.label))
      .toEqual(['TERA', 'SEED', 'ATK+1']);
  });

  test('no battler, no pills', () => {
    expect(infoPills(null, 3)).toEqual([]);
  });
});

describe('teraPill', () => {
  test('TERA in the Tera type\'s colour (PokeRogue\'s), named in its tooltip', () => {
    expect(teraPill('FIRE')).toEqual({ key: 'tera:FIRE', label: 'TERA', tone: 'neutral', color: 0xf08030,
      tooltip: 'Terastallized: Fire type' });
    expect(teraPill('STELLAR')).toMatchObject({ color: 0xffffff, tooltip: 'Terastallized: Stellar type' });
  });

  test('none without a Tera type', () => {
    expect(teraPill(null)).toBeNull();
    expect(teraPill(undefined)).toBeNull();
  });
});

describe('weatherChip', () => {
  test('label with turns left, and a tooltip', () => {
    expect(weatherChip('RAIN', 3)).toEqual({ key: 'RAIN', label: 'RAIN 3', tone: 'neutral', tooltip: 'Rain: 3 turns left' });
  });

  test('permanent weather has no count', () => {
    expect(weatherChip('SANDSTORM', null)).toMatchObject({ label: 'SAND', tooltip: 'Sandstorm' });
  });

  test('no weather, no chip', () => {
    expect(weatherChip(null)).toBeNull();
    expect(weatherChip('NONE')).toBeNull();
  });
});

describe('conditionChips', () => {
  test('timed conditions show turns, Spikes its layers, in chip order', () => {
    const chips = conditionChips({ SPIKES: { turns: null, layers: 2 }, REFLECT: { turns: 3, layers: null },
      LIGHT_SCREEN: { turns: 5, layers: null } });
    expect(chips.map(c => c.label)).toEqual(['L.SCRN 5', 'REFLCT 3', 'SPIKES ×2']);
    expect(chips[0]).toMatchObject({ tone: 'LIGHT_SCREEN', tooltip: 'Light Screen: special damage is halved (5 turns left)' });
  });

  test('slot effects on the side\'s positions', () => {
    const effects = sideSlotEffects({ 0: { WISH: { turns: 1 } }, 1: { FUTURE_SIGHT: { turns: 2 } } }, 0);
    expect(conditionChips({}, effects).map(c => c.key)).toEqual(['WISH']);
  });

  test('every screen tone has a colour', () => {
    for (const key of ['LIGHT_SCREEN', 'REFLECT', 'SAFEGUARD', 'MIST', 'SPIKES']) {
      expect(getTheme('dark').indicators.screen[key]).toEqual(expect.any(Number));
    }
  });
});

describe('trayBalls', () => {
  const party = [
    { partyIndex: 0, name: 'PIKACHU', level: 12, hp: 20, maxHp: 30, status: null, fainted: false, caught: false, seen: true },
    { partyIndex: 1, name: 'ONIX', level: 14, hp: 30, maxHp: 40, status: 'PARALYSIS', fainted: false, caught: false, seen: true },
    { partyIndex: 2, name: 'GEODUDE', level: 10, hp: 0, maxHp: 25, status: null, fainted: true, caught: false, seen: false },
  ];

  test('states by member, padded to six', () => {
    const balls = trayBalls(party, { own: true });
    expect(balls.map(b => b.state)).toEqual(['ok', 'status', 'fainted', 'empty', 'empty', 'empty']);
  });

  test('the player sees HP and status', () => {
    const balls = trayBalls(party, { own: true });
    expect(balls[0].tooltip).toBe('PIKACHU Lv12\nHP 20/30');
    expect(balls[1].tooltip).toBe('ONIX Lv14\nHP 30/40 PAR');
    expect(balls[2].tooltip).toBe('GEODUDE Lv10\nFNT');
    expect(balls[3].tooltip).toBeNull();
  });

  test('an enemy not seen yet is ???, a seen one shows no HP', () => {
    const balls = trayBalls(party, { own: false });
    expect(balls[1].tooltip).toBe('ONIX Lv14\nPAR');
    expect(balls[2].tooltip).toBe('???');
  });

  test('an unrevealed member is a fine ball marked ??? on either side', () => {
    const unknown = { partyIndex: 3, name: null, level: null, hp: null, maxHp: null, status: null, fainted: false,
      caught: false, seen: false, unrevealed: true };
    for (const own of [true, false]) {
      const balls = trayBalls([...party, unknown], { own });
      expect(balls[3]).toEqual({ state: 'ok', partyIndex: 3, tooltip: '???' });
      expect(balls[4].state).toBe('empty');
    }
  });

  test('a bigger party shows every member', () => {
    expect(trayBalls(Array.from({ length: 8 }, (_, i) => ({ ...party[0], partyIndex: i })))).toHaveLength(8);
  });
});

describe('ballPixels', () => {
  const colors = getTheme('dark').indicators.ball;

  test('every row of the ball is 7 wide, and the runs cover every painted pixel once', () => {
    expect(BALL_PIXELS.every(r => r.length === 7)).toBe(true);
    const runs = ballPixels('ok', colors);
    const painted = BALL_PIXELS.join('').replace(/\./g, '').length;
    expect(runs.reduce((n, r) => n + r.width, 0)).toBe(painted);
  });

  test('the top half takes the state\'s colour; an empty slot is just a faint ring', () => {
    expect(ballPixels('status', colors).find(r => r.y === 1 && r.x === 2).color).toBe(colors.status);
    const empty = ballPixels('empty', colors);
    expect(empty.every(r => r.color === colors.band && r.alpha < 1)).toBe(true);
  });
});

describe('flowPills', () => {
  const size = { height: 8, gap: 1 };
  const more = n => 12 + String(n).length * 4;

  test('fills a row left to right from x, then wraps', () => {
    const out = flowPills([30, 30, 30], { dir: 1, x: 130, rows: 3, maxWidth: 70 }, size, more);
    expect(out.placed).toEqual([{ index: 0, x: 130, y: 0 }, { index: 1, x: 161, y: 0 }, { index: 2, x: 130, y: 9 }]);
    expect(out.more).toBeNull();
  });

  test('runs right to left for the player', () => {
    const out = flowPills([20, 10], { dir: -1, x: -2, rows: 1, maxWidth: 60 }, size, more);
    expect(out.placed).toEqual([{ index: 0, x: -22, y: 0 }, { index: 1, x: -33, y: 0 }]);
  });

  test('too many: the rest go into a +N pill at the end', () => {
    const out = flowPills([30, 30, 30, 30], { dir: 1, x: 0, rows: 1, maxWidth: 70 }, size, more);
    expect(out.placed.map(p => p.index)).toEqual([0]);
    expect(out.more).toEqual({ x: 31, y: 0, count: 3 });
  });
});

describe('pill colours', () => {
  test('dark text on a light fill only', () => {
    expect(pillTextOn(0xf8d048)).toBe('#202028');
    expect(pillTextOn(0x3878e0)).toBeNull();
  });

  test('a condition uses its own colour, a tone its pill colour', () => {
    const theme = getTheme('dark');
    expect(pillFill(theme, 'REFLECT')).toBe(theme.indicators.screen.REFLECT);
    expect(pillFill(theme, 'seed')).toBe(theme.indicators.pill.seed);
    expect(pillFill(theme, 'nope')).toBe(theme.indicators.pill.neutral);
    expect(pillFill(theme, 'neutral', 0xf08030)).toBe(0xf08030);
  });
});
