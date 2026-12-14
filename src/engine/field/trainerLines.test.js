import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { toPages } from './trainerLines.js';

/** The enemy trainer's mid-battle lines (trainerLines.js): start, firstDown, lastSwitchIn, lastLowHp. */
const battle = (o = {}) => new BattleHarness({
  generation: 3,
  type: o.type ?? 'trainer',
  player: o.player ?? [mon('machamp', 50, ['karate_chop', 'splash'])],
  enemy: o.enemy ?? [mon('rattata', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'], { hp: 1 })],
  enemySide: o.type === 'wild' ? {} : { name: 'JOEY', text: o.text ?? {} },
  seed: 1,
}).start();

const ko = h => h.forceHit().forceNoCrit().fight(0);
const types = h => h.events().map(e => (e.type === 'message' ? e.text : e.type));
const ALL = { start: 'Here I go!', firstDown: 'Not bad!', lastSwitchIn: 'My last one!', lastLowHp: 'Hang on!' };

describe('trainerLines: start', () => {
  test('said once both leads are out, before the first turn, inside a trainer slide', () => {
    const h = battle({ text: { start: ['Here I go!', 'Ready?'] } });
    const t = types(h);
    const at = t.indexOf('Here I go!');
    expect(t.slice(at - 1, at + 3)).toEqual(['trainer:return', 'Here I go!', 'Ready?', 'trainer:leave']);
    expect(at).toBeGreaterThan(t.lastIndexOf('switch:in'));
    expect(at).toBeLessThan(t.indexOf('turn:start'));
    expect(h.events('trainer:return')[0]).toEqual(expect.objectContaining({ side: 1, mid: true, lines: ['start'] }));
    expect(h.request.kind).toBe('commands');
  });

  test('not said again on later turns', () => {
    const h = battle({ text: { start: 'Here I go!' }, enemy: [mon('snorlax', 50, ['splash'])], player: [mon('rattata', 5, ['splash'])] });
    h.fight(0).fight(0);
    expect(h.messages().filter(m => m === 'Here I go!')).toHaveLength(1);
  });
});

describe('trainerLines: firstDown and lastSwitchIn', () => {
  test('two Pokémon: firstDown after the faint, lastSwitchIn before the last send-out', () => {
    const h = ko(battle({ text: ALL }));
    const t = types(h);
    const fainted = t.findIndex(e => typeof e === 'string' && e.endsWith('fainted!'));
    const down = t.indexOf('Not bad!');
    const last = t.indexOf('My last one!');
    const sent = t.findIndex(e => typeof e === 'string' && e.includes('sent out PIDGEY'));
    expect(fainted).toBeGreaterThan(-1);
    expect(down).toBeGreaterThan(fainted);
    expect(last).toBeGreaterThan(down);
    expect(sent).toBeGreaterThan(last);
    expect(t.slice(last - 1, last + 2)).toEqual(['trainer:return', 'My last one!', 'trainer:leave']);
  });

  test('three Pokémon: lastSwitchIn only for the third', () => {
    const h = battle({
      text: { lastSwitchIn: 'My last one!' },
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'], { hp: 1 }), mon('zubat', 5, ['splash'], { hp: 1 })],
    });
    ko(h);
    expect(h.messages()).not.toContain('My last one!');
    ko(h);
    const t = h.messages();
    expect(t.indexOf('My last one!')).toBeLessThan(t.findIndex(m => m.includes('sent out ZUBAT')));
  });

  test('a trainer with one Pokémon says neither: their faint ends the battle (the defeat line follows)', () => {
    const h = ko(battle({ text: { ...ALL, defeat: 'Aww!' }, enemy: [mon('rattata', 5, ['splash'], { hp: 1 })] }));
    const t = h.messages();
    expect(t).not.toContain('Not bad!');
    expect(t).not.toContain('My last one!');
    expect(t).toContain('Aww!');
  });
});

describe('trainerLines: lastLowHp', () => {
  test('said after a move once the last Pokémon is at ¼ HP or less, and only once', () => {
    const h = battle({ text: { lastLowHp: 'Hang on!' }, enemy: [mon('snorlax', 50, ['splash'], { hp: 10 })] });
    h.fight(1);
    expect(h.messages().filter(m => m === 'Hang on!')).toHaveLength(1);
    h.fight(1);
    expect(h.messages().filter(m => m === 'Hang on!')).toHaveLength(1);
  });

  test('not while another of the trainer\'s Pokémon can still battle', () => {
    const h = battle({
      text: { lastLowHp: 'Hang on!' },
      enemy: [mon('snorlax', 50, ['splash'], { hp: 10 }), mon('pidgey', 5, ['splash'])],
    });
    h.fight(1);
    expect(h.messages()).not.toContain('Hang on!');
  });

  test('not above ¼ HP', () => {
    const h = battle({ text: { lastLowHp: 'Hang on!' }, enemy: [mon('snorlax', 50, ['splash'])] });
    h.fight(1);
    expect(h.messages()).not.toContain('Hang on!');
  });
});

describe('trainerLines: no lines', () => {
  test('a wild battle has no trainer to slide in', () => {
    const h = ko(battle({ type: 'wild', enemy: [mon('rattata', 5, ['splash'], { hp: 1 })] }));
    expect(h.events('trainer:leave')).toEqual([]);
  });

  test('a trainer without the lines doesn\'t slide in mid-battle', () => {
    const h = ko(battle());
    expect(h.events('trainer:return').filter(e => e.mid)).toEqual([]);
    expect(h.events('trainer:leave')).toEqual([]);
  });

  test('enemy.text takes the mid-battle keys', () => {
    expect(() => battle({ text: ALL })).not.toThrow();
    expect(() => battle({ text: { midFight: 'x' } })).toThrow('enemy.text.midFight: unknown');
  });
});

describe('trainerLines: toPages', () => {
  test('two lines a page', () => {
    // The rival's first defeat line: three lines used to fill the two-line box as one message.
    expect(toPages('WHAT?\nUnbelievable!\nI picked the wrong POKéMON!')).toEqual(['WHAT?\nUnbelievable!', 'I picked the wrong POKéMON!']);
    expect(toPages('Yeah!\nAm I great or what?')).toEqual(['Yeah!\nAm I great or what?']);
  });

  test('a blank line ends the page; blank lines alone make none', () => {
    expect(toPages('One.\n\nTwo\nthree\nfour')).toEqual(['One.', 'Two\nthree', 'four']);
    expect(toPages('\nHi!\n\n\n')).toEqual(['Hi!']);
    expect(toPages('  ')).toEqual([]);
  });

  test('a three-line defeat line is said as two messages', () => {
    const h = battle({ text: { defeat: 'WHAT?\nUnbelievable!\nI picked the wrong POKéMON!' } });
    ko(h); ko(h);
    const m = h.messages();
    const at = m.indexOf('WHAT?\nUnbelievable!');
    expect(at).toBeGreaterThan(-1);
    expect(m[at + 1]).toBe('I picked the wrong POKéMON!');
  });
});
