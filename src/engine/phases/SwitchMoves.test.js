import { Mechanics, getBattleSpecies } from '@spriteworld/data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Roar / Whirlwind, Teleport, Baton Pass, Pursuit and Beat Up: moves that switch Pokémon,
 * end the battle or reach into the party (pokeemerald BattleScript_EffectRoar / Teleport /
 * BatonPass, BattleScript_PursuitDmgOnSwitchOut, Cmd_trydobeatup; pokecrystal
 * BattleCommand_ForceSwitch / Teleport / BatonPass / Pursuit / BeatUp; pokered
 * SwitchAndTeleportEffect).
 */
const duel = (gen, moves, foe = {}, o = {}) => new BattleHarness({
  generation: gen,
  type: o.type ?? 'wild',
  player: [mon(o.species ?? 'mew', o.level ?? 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {}), ...(foe.bench ?? [])],
  enemySide: o.type === 'trainer' ? { name: 'BOB' } : {},
  seed: 1,
}).start();

const texts = h => h.messages();
const outcome = h => h.battle.outcome;

// ─── Roar / Whirlwind ───────────────────────────────────────────────────────

describe('Roar / Whirlwind', () => {
  test('Gen 3 wild: the wild Pokémon leaves and the battle ends, with no text', () => {
    const h = duel(3, ['roar']);
    h.forceHit().fight(0);
    expect(outcome(h)).toBe('fled');
    expect(h.request.kind).toBe('end');
    expect(texts(h).some(t => /scared|blown|fear/.test(t))).toBe(false);
  });

  test('Gen 1 wild: "ran away scared!" (Roar) / "was blown away!" (Whirlwind)', () => {
    const roar = duel(1, ['roar']);
    roar.fight(0);
    expect(texts(roar)).toContain('Wild KANGASKHAN ran away scared!');
    const whirl = duel(1, ['whirlwind']);
    whirl.fight(0);
    expect(texts(whirl)).toContain('Wild KANGASKHAN was blown away!');
  });

  test('Gen 2 wild: "fled in fear!"', () => {
    const h = duel(2, ['roar']);
    h.force('accuracy', 0).fight(0);
    expect(texts(h)).toContain('Wild KANGASKHAN fled in fear!');
    expect(outcome(h)).toBe('fled');
  });

  test('a lower-level user can fail the level check', () => {
    const h = duel(3, ['roar', 'splash'], {}, { level: 10 });
    h.forceHit().force('forceOut', 0).fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(h.battle.ended).toBe(false);
  });

  test('Gen 3 trainer: a random benched Pokémon is dragged out', () => {
    const h = duel(3, ['roar'], { bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.forceHit().fight(0);
    expect(h.enemy().name).toBe('PIKACHU');
    expect(texts(h).some(t => /PIKACHU was dragged out!/.test(t))).toBe(true);
    expect(h.events('switch:out')[0]).toMatchObject({ battlerIndex: 1, forced: true });
  });

  test('Gen 3 trainer: fails with nobody to drag out', () => {
    const h = duel(3, ['roar'], {}, { type: 'trainer' });
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('"dragged out" comes before Spikes damage', () => {
    const h = duel(3, ['spikes', 'roar'], { bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.fight(0).forceHit().fight(1);
    const t = texts(h);
    const dragged = t.findIndex(x => /dragged out/.test(x));
    const hurt = t.findIndex(x => /hurt by spikes/i.test(x));
    expect(dragged).toBeGreaterThanOrEqual(0);
    expect(hurt).toBeGreaterThan(dragged);
  });

  test('Gen 3: Suction Cups anchors the target', () => {
    const h = duel(3, ['roar'], { species: 'octillery', spec: { ability: 'SUCTION_CUPS' }, bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.forceHit().fight(0);
    expect(texts(h).some(t => /anchors itself with SUCTION CUPS!/.test(t))).toBe(true);
    expect(texts(h)).not.toContain('But it failed!');
    expect(h.enemy().name).toBe('OCTILLERY');
  });

  test('Gen 3: an Ingrained target stays', () => {
    const h = duel(3, ['splash', 'roar'], { moves: ['ingrain'], bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer', level: 5 });
    h.fight(0).forceHit().fight(1);
    expect(texts(h).some(t => /anchored itself with its roots!/.test(t))).toBe(true);
    expect(h.enemy().name).toBe('KANGASKHAN');
  });

  test('Gen 2 trainer: fails when the user moves first (both chose Roar: priority -1)', () => {
    const h = duel(2, ['roar'], { moves: ['roar'], bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.forceHit(2).fight(0);
    expect(texts(h).filter(t => t === 'But it failed!')).toHaveLength(2);
    expect(h.enemy().name).toBe('KANGASKHAN');
  });

  test('Gen 2 trainer: works when the user moves last', () => {
    const h = duel(2, ['roar'], { bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer', level: 5, species: 'slowpoke' });
    h.force('accuracy', 0).fight(0);
    expect(h.enemy().name).toBe('PIKACHU');
  });

  test('Gen 1 trainer: "is unaffected!"', () => {
    const h = duel(1, ['roar'], { bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.fight(0);
    expect(texts(h).some(t => /KANGASKHAN is unaffected!/.test(t))).toBe(true);
  });

  test('goes through a Substitute', () => {
    const h = duel(3, ['splash', 'roar'], { moves: ['substitute'], bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer', level: 5, species: 'slowpoke' });
    h.fight(0).forceHit().force('forceOut', 255).fight(1);
    expect(h.enemy().name).toBe('PIKACHU');
  });
});

// ─── Teleport ───────────────────────────────────────────────────────────────

describe('Teleport', () => {
  test('Gen 3 wild: the user flees', () => {
    const h = duel(3, ['teleport']);
    h.fight(0);
    expect(texts(h)).toContain('MEW fled from battle!');
    expect(outcome(h)).toBe('run');
  });

  test('Gen 1: "ran from battle!"', () => {
    const h = duel(1, ['teleport']);
    h.fight(0);
    expect(texts(h)).toContain('MEW ran from battle!');
  });

  test('Gen 8: the user switches out instead, in a trainer battle too', () => {
    for (const type of ['wild', 'trainer']) {
      const h = duel(8, ['teleport'], {}, { type, bench: [mon('pikachu', 30, ['splash'])] });
      h.fight(0);
      expect(h.request).toMatchObject({ kind: 'switch', reason: 'pivot' });
      h.switchTo(1);
      expect(h.player().name).toBe('PIKACHU');
      expect(h.battle.ended).toBe(false);
    }
    const alone = duel(8, ['teleport']);
    alone.fight(0);
    expect(texts(alone)).toContain('But it failed!');
  });

  test('Gen 8: a wild Pokémon still teleports away', () => {
    const h = duel(8, ['splash'], { moves: ['teleport'] });
    h.fight(0);
    expect(outcome(h)).toBe('fled');
  });

  test('a wild Pokémon teleporting away ends the battle as fled', () => {
    const h = duel(3, ['splash'], { moves: ['teleport'] });
    h.fight(0);
    expect(outcome(h)).toBe('fled');
  });

  test('fails in a trainer battle', () => {
    const h = duel(3, ['teleport'], {}, { type: 'trainer' });
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(h.battle.ended).toBe(false);
  });

  test('Gen 3: a foe\'s Shadow Tag makes it ineffective', () => {
    const h = duel(3, ['teleport'], { species: 'wobbuffet', spec: { ability: 'SHADOW_TAG' } });
    h.fight(0);
    expect(texts(h).some(t => /SHADOW TAG made it ineffective!/.test(t))).toBe(true);
    expect(h.battle.ended).toBe(false);
  });

  test('Gen 3: fails while Mean Look holds the user', () => {
    const h = duel(3, ['splash', 'teleport'], { moves: ['mean look'] }, { level: 5, species: 'abra' });
    h.forceHit().fight(0).fight(1);
    expect(texts(h)).toContain('But it failed!');
  });
});

// ─── Baton Pass ─────────────────────────────────────────────────────────────

describe('Baton Pass', () => {
  const party = () => [mon('pikachu', 30, ['splash'])];

  test('the player picks the replacement, which keeps stat stages', () => {
    const h = duel(3, ['swords dance', 'baton pass'], {}, { bench: party() });
    h.fight(0).fight(1);
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'batonPass', slots: [{ slot: 0, options: [1] }] });
    h.switchTo(1);
    expect(h.player().name).toBe('PIKACHU');
    expect(h.player().summon.stages.attack).toBe(2);
    expect(texts(h)).toContain('Go! PIKACHU!');
    expect(h.events('switch:out')[0]).toMatchObject({ batonPass: true });
  });

  test('passes a Substitute', () => {
    const h = duel(3, ['substitute', 'baton pass'], {}, { bench: party() });
    h.fight(0).fight(1).switchTo(1);
    expect(h.player().hasTag('SUBSTITUTE')).toBe(true);
    expect(h.events('switch:in').at(-1).tags).toContain('SUBSTITUTE'); // the scene shows its doll
  });

  test('a Mean Look trap on the foe stays when its source passes', () => {
    const h = duel(3, ['mean look', 'baton pass'], {}, { bench: party() });
    h.forceHit().fight(0);
    expect(h.enemy().hasTag('TRAPPED')).toBe(true);
    h.fight(1).switchTo(1);
    expect(h.enemy().hasTag('TRAPPED')).toBe(true);
  });

  test('a normal switch drops stat stages', () => {
    const h = duel(3, ['swords dance'], {}, { bench: party() });
    h.fight(0).switchTo(1);
    expect(h.player().summon.stages.attack ?? 0).toBe(0);
  });

  test('fails with nobody to pass to', () => {
    const h = duel(3, ['baton pass']);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('a pick that isn\'t on the bench is refused and the question stays', () => {
    const h = duel(3, ['baton pass'], {}, { bench: party() });
    h.fight(0);
    expect(() => h.switchTo(0)).toThrow("Can't send out party index 0");
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'batonPass' });
    h.submit({ switches: [{ slot: 3, partyIndex: 1 }] }); // no entry for its slot: the first one is used
    expect(h.player().name).toBe('PIKACHU');
  });

  test('a trainer\'s Pokémon passes to its first benched Pokémon', () => {
    const h = duel(3, ['splash'], { moves: ['baton pass'], bench: [mon('pikachu', 30, ['splash'])] }, { type: 'trainer' });
    h.fight(0);
    expect(h.enemy().name).toBe('PIKACHU');
  });
});

// ─── Pursuit ────────────────────────────────────────────────────────────────

describe('Pursuit', () => {
  const pursuer = { species: 'umbreon', moves: ['pursuit'] };
  const dealtTo = (h, battlerIndex) => h.events('damage').filter(e => e.battlerIndex === battlerIndex && e.cause === 'move').map(e => e.amount);

  test('Gen 3: hits the switcher at double power after the withdraw text, before the switch', () => {
    const normal = duel(3, ['splash'], pursuer, { bench: [mon('pikachu', 30, ['splash'])] });
    normal.forceNoCrit().forceRoll(0).fight(0);
    const [base] = dealtTo(normal, 0);
    const h = duel(3, ['splash'], pursuer, { bench: [mon('pikachu', 30, ['splash'])] });
    h.forceNoCrit().forceRoll(0).switchTo(1);
    const [hit] = dealtTo(h, 0);
    expect(hit).toBeGreaterThan(base * 1.8);
    expect(hit).toBeLessThanOrEqual(base * 2 + 2);
    const t = texts(h);
    expect(t.indexOf('MEW, come back!')).toBeLessThan(t.indexOf('Wild UMBREON used PURSUIT!'));
    expect(t.indexOf('Wild UMBREON used PURSUIT!')).toBeLessThan(t.indexOf('Go! PIKACHU!'));
    // The pursuer doesn't move again this turn.
    expect(t.filter(x => /used PURSUIT/.test(x))).toHaveLength(1);
    expect(h.player().name).toBe('PIKACHU');
  });

  test('Gen 3: no accuracy check on the switch hit', () => {
    const h = duel(3, ['splash'], pursuer, { bench: [mon('pikachu', 30, ['splash'])] });
    h.forceMiss().switchTo(1);
    expect(dealtTo(h, 0)).toHaveLength(1);
  });

  test('Gen 2: the switch hit doubles the power, folded in before the formula', () => {
    const normal = duel(2, ['splash'], pursuer, { bench: [mon('pikachu', 30, ['splash'])] });
    normal.forceNoCrit().forceRoll(255).fight(0);
    const [base] = dealtTo(normal, 0);
    const h = duel(2, ['splash'], pursuer, { bench: [mon('pikachu', 30, ['splash'])] });
    h.forceNoCrit().forceRoll(255).switchTo(1);
    const [hit] = dealtTo(h, 0);
    expect(hit).toBeGreaterThan(base * 1.8);
    expect(hit).toBeLessThanOrEqual(base * 2 + 2);
  });

  test('Gen 2: the switch hit is a full turn (full paralysis stops it)', () => {
    const h = duel(2, ['splash'], { ...pursuer, spec: { status: 'PARALYZED' } }, { bench: [mon('pikachu', 30, ['splash'])] });
    h.forceParalysis(true).switchTo(1);
    expect(texts(h)).toContain("Wild UMBREON is paralyzed! It can't move!");
    expect(dealtTo(h, 0)).toEqual([]);
    expect(h.player().name).toBe('PIKACHU');
  });

  test('Gen 3: the switch hit skips the paralysis check', () => {
    const h = duel(3, ['splash'], { ...pursuer, spec: { status: 'PARALYZED' } }, { bench: [mon('pikachu', 30, ['splash'])] });
    h.forceParalysis(true).switchTo(1);
    expect(dealtTo(h, 0)).toHaveLength(1);
  });

  test('Gen 3: a sleeping pursuer waits for its own turn', () => {
    const h = duel(3, ['splash'], { ...pursuer, spec: { status: 'SLEEP', statusTurns: 3 } }, { bench: [mon('pikachu', 30, ['splash'])] });
    h.switchTo(1);
    const t = texts(h);
    expect(t.indexOf('Go! PIKACHU!')).toBeLessThan(t.findIndex(x => /fast asleep/.test(x)));
  });

  test('Gen 3: a frozen or loafing pursuer does not catch the switcher', () => {
    const frozen = duel(3, ['splash'], { ...pursuer, spec: { status: 'FROZEN' } }, { bench: [mon('pikachu', 30, ['splash'])] });
    frozen.forceThaw(false).switchTo(1);
    expect(dealtTo(frozen, 0)).toEqual([]);
    const truant = duel(3, ['splash'], { species: 'slaking', moves: ['pursuit'] }, { bench: [mon('pikachu', 30, ['splash'])] });
    truant.fight(0); // Slaking acts on turn 1, then loafs on turn 2
    truant.switchTo(1);
    expect(texts(truant).filter(x => /used PURSUIT/.test(x))).toHaveLength(1);
    expect(texts(truant)).toContain('Wild SLAKING is loafing around!');
  });

  test('a switcher knocked out by Pursuit does not switch; the player replaces it', () => {
    const h = duel(3, ['splash'], { ...pursuer, level: 100 }, { level: 5, species: 'caterpie', bench: [mon('pikachu', 30, ['splash'])] });
    h.forceNoCrit().forceRoll(0).switchTo(1);
    expect(texts(h)).not.toContain('Go! PIKACHU!');
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'faint' });
  });
});

// ─── Beat Up ────────────────────────────────────────────────────────────────

describe('Beat Up', () => {
  const party = [mon('pikachu', 30, ['splash']), mon('rattata', 20, ['splash'], { status: 'POISONED' }), mon('pidgey', 15, ['splash'], { hp: 0 })];

  test('Gen 3: one strike per healthy party member, from its base Attack', () => {
    const h = duel(3, ['beat up'], {}, { type: 'trainer', bench: party });
    h.forceHit().forceNoCrit(2).fight(0);
    const t = texts(h);
    expect(t).toContain("MEW's attack!");
    expect(t).toContain("PIKACHU's attack!");
    expect(t).not.toContain("RATTATA's attack!");
    expect(t).not.toContain("PIDGEY's attack!");
    const defense = getBattleSpecies('kangaskhan', { generation: 3 }).baseStats.defense;
    const expected = [['mew', 60], ['pikachu', 30]].map(([s, level]) => Mechanics.beatUpDamage({
      attack: getBattleSpecies(s, { generation: 3 }).baseStats.attack, defense, level, power: 10,
    }, 3));
    expect(h.events('damage').filter(e => e.battlerIndex === 1).map(e => e.amount)).toEqual(expected);
    expect(t.some(x => /Hit \d+ time/.test(x))).toBe(false);
  });

  test('Gen 3: hits a Ghost (typeless)', () => {
    const h = duel(3, ['beat up'], { species: 'gengar' });
    h.forceHit().forceNoCrit().fight(0);
    expect(h.events('damage').filter(e => e.battlerIndex === 1)).toHaveLength(1);
  });

  test('Gen 2: each strike checks accuracy and a miss doesn\'t end the move', () => {
    // BrightPowder: Gen 2 never misses with a 100% move otherwise.
    const h = duel(2, ['beat up'], { spec: { item: 'bright_powder' } }, { type: 'trainer', bench: [mon('pikachu', 30, ['splash'])] });
    h.forceMiss().forceHit().forceNoCrit(2).fight(0);
    const t = texts(h);
    expect(t.some(x => /attack missed/i.test(x))).toBe(true);
    expect(t).toContain("PIKACHU's attack!");
    expect(h.events('damage').filter(e => e.battlerIndex === 1)).toHaveLength(1);
  });

  test('Gen 3: Beat Up crits use the attacker\'s ability (Mold Breaker ignores Battle Armor)', () => {
    const crits = ability => {
      const h = duel(3, ['beat up'], { species: 'kabutops', spec: { ability: 'BATTLE_ARMOR' } }, { spec: { ability } });
      h.forceHit().forceCrit().fight(0);
      return h.events('move:hit').filter(e => e.target === 1).map(e => e.crit);
    };
    expect(crits(undefined)).toEqual([false]);
    expect(crits('MOLD_BREAKER')).toEqual([true]);
  });
});
