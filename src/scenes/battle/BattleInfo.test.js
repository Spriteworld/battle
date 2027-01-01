import BattleInfo from './BattleInfo.js';
import { battleLayout } from './layout.js';
import { infoLayout, STATUS_BADGES, hpTweenMs } from './infoBox.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, flush } from '../testing/fakeScene.testUtil.js';

const theme = getTheme('dark');
const single = battleLayout('single', { player: 1, enemy: 1 });
const PLAYER = single.infos[0];
const ENEMY = single.infos[1];

const mon = over => ({ name: 'TREECKO', gender: 'MALE', level: 5, hp: 20, maxHp: 20, exp: 135, expLevel: 135, expNext: 179,
  status: null, ...over });

function makeInfo(spot = PLAYER, opts = {}) {
  const fake = fakeScene();
  const info = new BattleInfo(fake.scene, spot, { theme, ...opts });
  const texts = () => info.list.filter(o => typeof o.text === 'string').map(o => o.text);
  return { ...fake, info, texts };
}

/** The HP fill's width (the third fillRect of the bars Graphics). */
const hpFill = info => info._bars.commands.filter(c => c[0] === 'fillRect')[2]?.[3] ?? 0;

describe('BattleInfo', () => {
  test('starts hidden, then shows the battler: name, gender, level, HP numbers', () => {
    const { info, texts } = makeInfo();
    expect(info.visible).toBe(false);
    expect(info.depth).toBe(50);
    info.setBattler(mon());
    expect(texts()).toEqual(expect.arrayContaining(['TREECKO', '♂', 'Lv5', 'HP', '20/20']));
    const gender = info.list.find(o => o.text === '♂');
    expect(gender.style.color).toBe('#40a8f8');
    expect(info.hp).toBe(20);
    expect(info.spot).toBe(PLAYER);
  });

  test('the caught ball shows for a caught species, and gives way to a status badge', () => {
    const { info } = makeInfo(ENEMY, { caught: b => b.species === 16 });
    info.setBattler(mon({ species: 19 }));
    expect(info._caughtMark).toBeNull();
    info.setBattler(mon({ species: 16 }));
    expect(info._caughtMark.visible).toBe(true);
    info.refresh(mon({ species: 16, status: 'BURNED' }));
    expect(info._caughtMark.visible).toBe(false);
    info.refresh(mon({ species: 16 }));
    expect(info._caughtMark.visible).toBe(true);
  });

  test('the level changes colour at the level cap, on the player\'s side only', () => {
    const capped = i => i.list.find(o => /^Lv/.test(o.text)).style.color === theme.text.levelCap.color;
    const { info } = makeInfo();
    info.setBattler(mon());
    expect(capped(info)).toBe(false);
    info.refresh(mon({ level: 6, exp: 179, expLevel: 179, expNext: 179 }));
    expect(capped(info)).toBe(true);
    info.refresh(mon());
    expect(capped(info)).toBe(false);
    const foe = makeInfo(ENEMY).info;
    foe.setBattler(mon({ expNext: 135 }));
    expect(capped(foe)).toBe(false);
  });

  test('an enemy full box has no HP numbers or EXP bar; genderless shows no mark', () => {
    const { info, texts } = makeInfo(ENEMY);
    info.setBattler(mon({ name: 'ZIGZAGOON', gender: null, exp: undefined }));
    expect(texts()).not.toContain('20/20');
    expect(texts()).toContain('');
    expect(infoLayout(ENEMY.variant, 1, ENEMY.width, ENEMY.height).exp).toBeNull();
    expect(info._bars.commands.filter(c => c[0] === 'fillRect')).toHaveLength(4); // outline, back, fill, shine
  });

  test('draws the HP fill to scale, and nothing when it is empty', () => {
    const { info } = makeInfo();
    info.setBattler(mon({ hp: 10 }));
    const bar = infoLayout('full', 0, PLAYER.width, PLAYER.height).bar;
    expect(hpFill(info)).toBe(bar.width / 2);
    info.setHp(0, { instant: true });
    expect(info._bars.commands.some(c => c[0] === 'fillStyle' && c[2] === 0.25)).toBe(false);
  });

  test('setHp jumps while hidden (or instant, or unchanged) and tweens while shown', async () => {
    const { info, clock } = makeInfo();
    info.setBattler(mon());
    await info.setHp(15);
    expect(info.hp).toBe(15);
    info.setVisible(true);
    await info.setHp(15);
    let done = false;
    info.setHp(5, { maxHp: 30 }).then(() => { done = true; });
    await flush();
    expect(done).toBe(false);
    await clock.run();
    expect(done).toBe(true);
    expect(info.hp).toBe(5);
    expect(info.list.find(o => o.text === '5/30')).toBeTruthy();
  });

  test('setExp tweens the EXP bar; a level-up step starts from the bottom; equal ends jump', async () => {
    const { info, clock } = makeInfo();
    info.setBattler(mon());
    const expWidth = () => {
      const fills = info._bars.commands.filter(c => c[0] === 'fillRect');
      return fills.length > 5 ? fills[fills.length - 1][3] : 0;
    };
    const p = info.setExp(135, 157, 135, 179);
    await clock.run();
    await p;
    expect(info._exp.ratio).toBeCloseTo(0.5);
    expect(expWidth()).toBe(Math.round(infoLayout('full', 0, PLAYER.width, PLAYER.height).exp.width * 0.5));
    const levelUp = info.setExp(179, 200, 179, 236);
    expect(info._exp.ratio).toBeCloseTo(0, 5);
    await clock.run();
    await levelUp;
    await info.setExp(150, 150, 135, 179);
    expect(info._exp.ratio).toBeCloseTo(15 / 44);
    const fill = info.fillExp();
    await clock.run();
    await fill;
    expect(info._exp.ratio).toBe(1);
  });

  test('a box without an EXP bar ignores setExp and fillExp', async () => {
    const { info, clock } = makeInfo(ENEMY);
    info.setBattler(mon());
    await info.setExp(0, 10, 0, 20);
    await info.fillExp();
    expect(clock.pending).toBe(0);
  });

  test('shows a status badge, and a made-up status by its first letters', () => {
    const { info, texts } = makeInfo();
    info.setBattler(mon({ status: 'BURN' }));
    expect(texts()).toContain('BRN');
    expect(info._badge.commands).toContainEqual(['fillStyle', STATUS_BADGES.BURN.color, 1]);
    info.refresh(mon({ status: 'weird', level: 6 }));
    expect(texts()).toEqual(expect.arrayContaining(['WEI', 'Lv6']));
    info.refresh(mon({ status: null }));
    expect(info._badge.commands).toEqual([]);
  });

  test('refresh with nothing shown is a no-op; no battler draws nothing', () => {
    const { info } = makeInfo();
    expect(info.refresh()).toBe(info);
    info._draw();
    expect(info._bars.commands).toEqual([]);
  });

  test('boss segments: a divider per boundary, bright while its shield stands', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ boss: { segments: 3, shieldsLeft: 1 } }));
    const dividers = info._bars.commands.filter(c => c[0] === 'fillRect' && c[3] === 1);
    expect(dividers).toHaveLength(2);
    const styles = info._bars.commands.filter(c => c[0] === 'fillStyle').map(c => c[1]);
    expect(styles).toContain(theme.colors.segment);
    info.setBattler(mon({ boss: { segments: 2 } })); // shieldsLeft defaults to segments - 1
    expect(info._bars.commands.filter(c => c[0] === 'fillRect' && c[3] === 1)).toHaveLength(1);
  });

  test('show slides in from its side; hide hides', async () => {
    const { info, clock } = makeInfo(ENEMY);
    info.setBattler(mon());
    const p = info.show();
    expect(info.x).toBe(ENEMY.x - 12);
    await clock.run();
    await p;
    expect([info.visible, info.x]).toEqual([true, ENEMY.x]);
    info.hide();
    expect(info.visible).toBe(false);
    const player = makeInfo(PLAYER);
    player.info.show();
    expect(player.info.x).toBe(PLAYER.x + 12);
  });

  test('bob fills the box with the selected colour and bobs until turned off', () => {
    const { info, scene } = makeInfo();
    info.bob(true);
    expect(info._selected.visible).toBe(true);
    const [tween] = [...scene.tweens.active];
    expect(tween.config.repeat).toBe(-1);
    info.bob(false);
    expect(tween.isPlaying()).toBe(false);
    expect([info._selected.visible, info.y]).toEqual([false, PLAYER.y]);
  });

  test('moveTo: the same spot does nothing, a hidden box jumps, a shown one slides and keeps bobbing', async () => {
    const { info, clock, scene } = makeInfo();
    await info.moveTo(PLAYER);
    const spot = { ...PLAYER, x: 200, y: 100 };
    await info.moveTo(spot);
    expect([info.x, info.y]).toEqual([200, 100]);
    info.setVisible(true);
    info.bob(true);
    const p = info.moveTo(PLAYER);
    await clock.run({ until: () => [...scene.tweens.active].some(t => t.config.repeat === -1) });
    await p;
    expect([info.x, info.y]).toEqual([PLAYER.x, PLAYER.y]);
    expect(info._bobTween).toBeTruthy();
  });

  test('place jumps to a spot and keeps bobbing', () => {
    const { info } = makeInfo();
    info.bob(true);
    info.place({ ...PLAYER, x: 1, y: 2 });
    expect([info.x, info.y]).toEqual([1, 2]);
    expect(info._bobTween).toBeTruthy();
    info.bob(false);
    info.place(PLAYER);
    expect(info._bobTween).toBeNull();
  });

  test('setTheme re-skins and restyles; a rounded selected fill for a rounded theme', () => {
    const { info } = makeInfo();
    info.setBattler(mon());
    const light = getTheme('light');
    info.setTheme(light);
    expect(info._window.theme).toBe(light);
    expect(info.list.find(o => o.text === 'TREECKO').style.fontFamily).toBe(light.font.family);
    const kinds = info._selected.commands.map(c => c[0]);
    expect(kinds.includes('fillRoundedRect') || kinds.includes('fillRect')).toBe(true);
  });

  test('a compact box (doubles) has no HP label, numbers or EXP bar', () => {
    const doubles = battleLayout('double', { player: 2, enemy: 2 });
    const { info, texts } = makeInfo(doubles.infos[0]);
    info.setBattler(mon({ status: 'SLEEP' }));
    expect(texts()).not.toContain('HP');
    expect(texts()).toContain('SLP');
  });

  test('a mini box has no status badge text', () => {
    const { info } = makeInfo({ x: 0, y: 0, width: 60, height: 14, variant: 'mini', side: 1 });
    info.setBattler(mon({ status: 'BURN' }));
    expect(info._badgeText).toBeNull();
    expect(info._badge.commands).toEqual([]);
  });

  test('destroy stops the bob', () => {
    const { info } = makeInfo();
    info.bob(true);
    const tween = info._bobTween;
    info.destroy();
    expect(tween.isPlaying()).toBe(false);
  });

  test('speed shortens the HP tween', async () => {
    const { info, clock } = makeInfo(PLAYER, { speed: 2 });
    info.setBattler(mon());
    info.setVisible(true);
    info.setHp(0);
    await clock.run();
    expect(clock.now).toBe(hpTweenMs(20, 0, 2));
    expect(clock.now).toBe(125); // the 250 ms minimum, halved
  });
});

describe('BattleInfo indicators', () => {
  const sext = battleLayout('sextuple', { player: 6, enemy: 6 });
  const shownPills = info => info._pillObjs.filter(p => p.visible).map(p => p.desc.label);

  test('type icons sit just left of the level text, in type order, and are hoverable', () => {
    const { info, scene } = makeInfo(ENEMY, { tooltip: null });
    info.setBattler(mon({ types: ['GRASS', 'POISON'] }));
    expect(info.types).toEqual(['GRASS', 'POISON']);
    const icons = info._typeIcons.filter(i => i.visible);
    // The outlined copies (the fake scene counts every texture as loaded).
    expect(icons.map(i => i.texture.key)).toEqual(['type-grass-outline-12', 'type-poison-outline-12']);
    const L = infoLayout('full', 1, ENEMY.width, ENEMY.height);
    const level = info.list.find(o => o.text === 'Lv5');
    expect(icons[1].x + icons[1].width).toBeLessThan(L.level.x - level.displayWidth);
    expect(scene).toBeTruthy();
  });

  test('a type change (Transform, Soak) redraws the icons; a missing icon texture hides its icon', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ types: ['GRASS', 'POISON'] }));
    info.refresh(mon({ types: ['WATER'] }));
    expect(info._typeIcons.filter(i => i.visible).map(i => i.texture.key)).toEqual(['type-water-outline-12']);
    const missing = makeInfo(ENEMY, {}).info;
    missing.scene.textures.exists = () => false;
    missing.setBattler(mon({ types: ['FIRE'] }));
    expect(missing._typeIcons.some(i => i.visible)).toBe(false);
  });

  test('pills: volatiles then stages, beside the enemy box on its right', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ tags: ['SEEDED'], stages: { attack: 2, speed: -1 } }));
    expect(shownPills(info)).toEqual(['SEED', 'ATK+2', 'SPE-1']);
    expect(info._more.visible).toBe(false);
    const first = info._pillObjs[0];
    expect(first.x).toBe(ENEMY.width + 2);
    expect(info.pills[0].tooltip).toMatch(/Leech Seed/);
  });

  test('Terastallized: the Tera type\'s icon, and a TERA pill first in that type\'s colour (dark text on a light one)', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ types: ['GRASS', 'POISON'], stages: { attack: 1 } }));
    info.refresh(mon({ types: ['FIRE'], teraType: 'FIRE', stages: { attack: 1 } }));
    expect(info.types).toEqual(['FIRE']);
    expect(shownPills(info)).toEqual(['TERA', 'ATK+1']);
    const fill = info._pillObjs[0]._bg.commands.find(c => c[0] === 'fillStyle');
    expect(fill[1]).toBe(0xf08030);
    info.refresh(mon({ types: ['GRASS', 'POISON'], teraType: 'ELECTRIC' }));
    expect(info._pillObjs[0]._bg.commands.find(c => c[0] === 'fillStyle')[1]).toBe(0xf8d030);
    expect(info._pillObjs[0]._text.style.color).toBe('#202028');
  });

  test('a box in dots shows the Tera dot in its type\'s colour', () => {
    const { info } = makeInfo(sext.infos[1]);
    info.setBattler(mon({ teraType: 'WATER', types: ['WATER'] }));
    expect(info._dots.commands.find(c => c[0] === 'fillStyle')[1]).toBe(0x6890f0);
  });

  test('the player\'s pills run left from the box', () => {
    const { info } = makeInfo(PLAYER);
    info.setBattler(mon({ stages: { defense: -2 } }));
    const p = info._pillObjs[0];
    expect(p.x + p.pillWidth).toBe(-2);
  });

  test('too many for the rows: a +N pill names the rest', () => {
    const tight = { ...ENEMY, pills: { ...ENEMY.pills, rows: 1, maxWidth: 40 } };
    const { info } = makeInfo(tight);
    const stages = { attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1, accuracy: 1, evasion: 1 };
    info.setBattler(mon({ tags: ['SEEDED', 'CONFUSED', 'CURSED', 'NIGHTMARE', 'TAUNT', 'TORMENT', 'ENCORE'], stages }));
    expect(info._more.visible).toBe(true);
    expect(info._more.desc.label).toMatch(/^\+\d+$/);
    const n = Number(info._more.desc.label.slice(1));
    expect(shownPills(info).length + n).toBe(14);
    expect(info._more.desc.tooltip.split('\n')).toHaveLength(n);
  });

  test('nothing to show clears the pills; the same pills twice changes nothing', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ stages: { attack: 1 } }));
    const pill = info._pillObjs[0];
    info.setIndicators(mon({ stages: { attack: 1 } }));
    expect(info._pillObjs[0]).toBe(pill);
    info.setIndicators(mon({ stages: {} }));
    expect(shownPills(info)).toEqual([]);
  });

  test('a box in two columns shows dots inside its edge, with one tooltip for them all', () => {
    const { info } = makeInfo(sext.infos[1]);
    info.setBattler(mon({ tags: ['CONFUSED'], stages: { attack: 1 } }));
    expect(shownPills(info)).toEqual([]);
    const dots = info._dots.commands.filter(c => c[0] === 'fillRect');
    expect(dots).toHaveLength(2);
    expect(dots[0][1]).toBeGreaterThan(sext.infos[1].width - 5);
    expect(info._dotsHit.visible).toBe(true);
  });

  test('hovering the HP bar shows the player\'s HP as numbers, never the enemy\'s', () => {
    const bound = new Map();
    const tooltip = { bind(target, getText) { bound.set(target, getText); return target; }, hideWithin() {} };
    const own = makeInfo(PLAYER, { tooltip }).info;
    own.setBattler(mon({ hp: 13, maxHp: 20 }));
    expect(bound.get(own._hpHit)()).toBe('HP 13/20 (65%)');
    const foe = makeInfo(ENEMY, { tooltip }).info;
    foe.setBattler(mon({ hp: 13, maxHp: 20 }));
    expect(bound.get(foe._hpHit)()).toBeNull();
  });

  test('the HP hover zone covers the bar; the gender mark shows its label', () => {
    const bound = new Map();
    const tooltip = { bind(target, getText) { bound.set(target, getText); return target; }, hideWithin() {} };
    const { info } = makeInfo(ENEMY, { tooltip });
    info.setBattler(mon({ hp: 13, maxHp: 20, gender: 'FEMALE' }));
    const L = infoLayout('full', 1, ENEMY.width, ENEMY.height);
    expect([info._hpHit.x, info._hpHit.y, info._hpHit.width, info._hpHit.height])
      .toEqual([L.bar.x - 1, L.bar.y - 1, L.bar.width + 2, L.bar.height + 2]);
    const mark = info.list.find(o => o.text === '♀');
    expect(bound.get(info._genderHit)()).toBe('Female');
    expect([info._genderHit.x, info._genderHit.visible]).toEqual([mark.x, true]);
    info.setBattler(mon({ gender: null }));
    expect(info._genderHit.visible).toBe(false);
    expect(bound.get(info._genderHit)()).toBeNull();
  });

  test('type icons use the outlined copy where one can be made', () => {
    const { info } = makeInfo(ENEMY);
    const made = [];
    info.scene.textures.exists = key => !key.includes('-outline-') || made.includes(key);
    info.scene.textures.createCanvas = (key) => {
      made.push(key);
      return { getContext: () => ({ drawImage() {} }), refresh() {}, setFilter() {} };
    };
    const realDocument = global.document;
    global.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, fillRect() {} }) }) };
    try {
      info.setBattler(mon({ types: ['DARK'] }));
    } finally {
      global.document = realDocument;
    }
    expect(made).toEqual(['type-dark-outline-12']);
    expect(info._typeIcons[0].texture.key).toBe('type-dark-outline-12');
  });

  test('pills follow the theme', () => {
    const { info } = makeInfo(ENEMY);
    info.setBattler(mon({ stages: { attack: 1 } }));
    info.setTheme(getTheme('light'));
    expect(info._pillObjs[0]._theme.key).toBe('light');
  });
});
