import { metronomeMoves, getMoveDef } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Moves that use another move: Metronome, Mirror Move, Sleep Talk, Assist, Nature Power
 * (pokeemerald Cmd_metronome, Cmd_trymirrormove, Cmd_trychoosesleeptalkmove,
 * Cmd_assistattackselect, Cmd_callenvironmentattack). Gen 3 unless a test says otherwise; the
 * player's Mew (level 60) is faster than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: o.type ?? 'wild',
  player: [mon(o.species ?? 'mew', 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  field: o.field,
  seed: 1,
}).start();

const texts = h => h.messages();
const id = (name, gen = 3) => getMoveDef(name, gen).id;
/** Force Metronome to pick `name`. */
const metronome = (h, name, gen = 3) => h.force('metronome', metronomeMoves(gen).indexOf(id(name, gen)));
const calls = h => h.events('move:call').map(e => e.calledId);

describe('Metronome', () => {
  test('uses a random move: "used METRONOME!", then the called move', () => {
    const h = duel(['metronome']);
    metronome(h, 'tackle');
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    const t = texts(h);
    expect(t.indexOf('MEW used METRONOME!')).toBeLessThan(t.indexOf('MEW used TACKLE!'));
    expect(calls(h)).toEqual([id('tackle')]);
    expect(h.events('damage').filter(e => e.battlerIndex === 1 && e.cause === 'move')).toHaveLength(1);
  });

  test('uses one PP and stays the last-used move', () => {
    const h = duel(['metronome']);
    metronome(h, 'growl');
    h.forceHit().fight(0);
    const slot = h.player().moves[0];
    expect(slot.pp).toBe(slot.maxPp - 1);
    expect(h.player().summon.lastMoveId).toBe(id('metronome'));
    expect(h.enemy().stages.attack).toBe(-1);
  });

  test('a called two-turn move carries on next turn, with no extra PP', () => {
    const h = duel(['metronome']);
    metronome(h, 'solar beam');
    // The harness plays the locked second turn without a command.
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('MEW absorbed light!');
    expect(texts(h).filter(t => t === 'MEW used SOLAR BEAM!')).toHaveLength(2);
    expect(h.events('damage').filter(e => e.battlerIndex === 1 && e.cause === 'move')).toHaveLength(1);
    const slot = h.player().moves[0];
    expect(slot.pp).toBe(slot.maxPp - 1);
    expect(calls(h)).toHaveLength(1);
  });

  test('a called move is stopped by Protect', () => {
    const h = duel(['metronome'], { species: 'jolteon', level: 60, moves: ['protect'] });
    metronome(h, 'tackle');
    h.forceProtect().fight(0);
    expect(texts(h)).toContain('Wild JOLTEON protected itself!');
  });
});

describe('Mirror Move', () => {
  test('Gen 3: uses the last move the foe used on the user', () => {
    const h = duel(['mirror move', 'splash'], { species: 'jolteon', level: 60, moves: ['growl'] });
    h.forceHit().fight(1);
    h.forceHit().forceHit().fight(0);
    expect(texts(h)).toContain('MEW used GROWL!');
    expect(h.enemy().stages.attack).toBe(-1);
  });

  test('Gen 3: "The MIRROR MOVE failed!" when no move has affected the user', () => {
    const h = duel(['mirror move']);
    h.fight(0);
    expect(texts(h)).toContain('The MIRROR MOVE failed!');
    const slot = h.player().moves[0];
    expect(slot.pp).toBe(slot.maxPp - 1);
  });

  test('Gen 3: moves without the Mirror Move flag are not copied', () => {
    const h = duel(['mirror move', 'splash'], { species: 'jolteon', level: 60, moves: ['swords dance'] });
    h.fight(1).fight(0);
    expect(texts(h)).toContain('The MIRROR MOVE failed!');
  });

  test('Gen 3: a missed move is not recorded', () => {
    const h = duel(['mirror move', 'splash'], { species: 'jolteon', level: 60, moves: ['growl'] });
    h.forceMiss().fight(0);
    expect(texts(h)).toContain('The MIRROR MOVE failed!');
  });

  test('Gen 3: switching out clears it', () => {
    const h = duel(['mirror move', 'splash'], { species: 'jolteon', level: 60, moves: ['growl'] },
      { type: 'trainer', bench: [mon('pikachu', 30, ['splash'])] });
    h.forceHit().fight(1);
    expect(h.player().summon.lastTakenMoveId).toBe(id('growl'));
    h.forceHit().switchTo(1);
    expect(h.battle.field.player.party[0].summon.lastTakenMoveId).toBeNull();
  });

  test("Gen 1: copies the foe's last move, whatever it hit", () => {
    const h = duel(['mirror move'], { species: 'jolteon', level: 60, moves: ['swords dance'] }, { generation: 1 });
    h.fight(0).fight(0);
    expect(texts(h)).toContain('MEW used SWORDS DANCE!');
  });
});

describe('Sleep Talk', () => {
  const asleep = { spec: { status: 'SLEEP', statusTurns: 4 } };

  test('uses another of its moves while asleep, with no PP for that move', () => {
    const h = duel(['sleep talk', 'tackle'], {}, asleep);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    const t = texts(h);
    expect(t.indexOf('MEW is fast asleep.')).toBeLessThan(t.indexOf('MEW used SLEEP TALK!'));
    expect(t).toContain('MEW used TACKLE!');
    expect(h.player().moves[1].pp).toBe(h.player().moves[1].maxPp);
  });

  test('fails when awake', () => {
    const h = duel(['sleep talk', 'tackle']);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(calls(h)).toEqual([]);
  });

  test('fails when every other move is a two-turn move', () => {
    const h = duel(['sleep talk', 'solar beam', 'fly'], {}, asleep);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });
});

describe('Assist', () => {
  test("uses a move of a party member", () => {
    const h = duel(['assist'], {}, { type: 'trainer', bench: [mon('pikachu', 30, ['growl'])] });
    h.forceHit().fight(0);
    expect(texts(h)).toContain('MEW used GROWL!');
    expect(h.enemy().stages.attack).toBe(-1);
  });

  test('fails alone', () => {
    const h = duel(['assist']);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });
});

describe('Nature Power', () => {
  test('turns into Swift indoors', () => {
    const h = duel(['nature power']);
    h.forceNoCrit().forceRoll(0).fight(0);
    const t = texts(h);
    expect(t).toContain('NATURE POWER turned into SWIFT!');
    expect(t).toContain('MEW used SWIFT!');
  });

  test('turns into Shadow Ball in a cave', () => {
    const h = duel(['nature power'], {}, { field: { terrain: 'CAVE' } });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('MEW used SHADOW BALL!');
  });
});
