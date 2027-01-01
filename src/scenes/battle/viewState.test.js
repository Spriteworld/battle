import { VOLATILE } from '@spriteworld/data';
import Battle from '../../engine/Battle.js';
import { createView, applyEvent, seedView } from './viewState.js';
import { playPreset } from './playthrough.testUtil.js';
import { configFromSetup } from '../../dev/harness/HarnessApp.js';
import { presetById } from '../../dev/harness/presets.js';

const PRESETS = ['wild-gen3', 'trainer-gen3', 'double-gen3', 'triple-gen3', 'raid-gen3', 'catch-gen3', 'weather-rain',
  'weather-sandstorm', 'status-burn-toxic', 'volatile-seed-bind', 'volatile-perish-song', 'field-screens',
  'field-mist-sport', 'spikes-gen3', 'wild-gen1', 'trainer-gen2'];

/**
 * Play a preset, applying each batch to a view seeded the way the scene seeds it, and compare the view with the
 * engine's state at every request (when the scene waits for input).
 */
function playChecked(id, check, policy) {
  const view = seedView(createView(), new Battle(configFromSetup(presetById(id))).getState());
  const { battle } = playPreset(id, {
    policy,
    onEvents: (evs, b) => {
      for (const e of evs) applyEvent(view, e);
      check(view, b.getState());
    },
  });
  return { battle, view };
}

const VOLATILES = new Set(Object.values(VOLATILE));

/**
 * A move policy: each battler uses the moves named in `names` once each, in order, then its first usable move
 * that isn't in `avoid`.
 */
function prefer(names, avoid = ['Explosion', 'Self-Destruct']) {
  const used = new Map();
  const norm = n => String(n).toLowerCase();
  return {
    move: (screen) => {
      const done = used.get(screen.battlerIndex) ?? new Set();
      used.set(screen.battlerIndex, done);
      const usable = screen.moves.filter(m => !m.disabled);
      const next = names.find(n => !done.has(n) && usable.some(m => norm(m.name) === norm(n)));
      if (next) {
        done.add(next);
        return usable.find(m => norm(m.name) === norm(next)).moveIndex;
      }
      return (usable.find(m => !avoid.map(norm).includes(norm(m.name))) ?? usable[0])?.moveIndex;
    },
  };
}

/** A move policy that cycles through each battler's usable moves, so status moves (screens, Leech Seed) get used. */
function rotateMoves() {
  const used = new Map();
  return {
    move: (screen) => {
      const usable = screen.moves.filter(m => !m.disabled);
      const n = used.get(screen.battlerIndex) ?? 0;
      used.set(screen.battlerIndex, n + 1);
      return usable[n % usable.length]?.moveIndex;
    },
  };
}

describe('seedView', () => {
  test('copies both parties; only the player side starts seen', () => {
    const state = new Battle(configFromSetup(presetById('trainer-gen3'))).getState();
    const view = seedView(createView(), state);
    expect(view.parties[0]).toHaveLength(state.sides[0].party.length);
    expect(view.parties[1]).toHaveLength(state.sides[1].party.length);
    expect(view.parties[0].every(p => p.seen)).toBe(true);
    expect(view.parties[1].some(p => p.seen)).toBe(false);
    expect(view.parties[1][0]).toMatchObject({ partyIndex: 0, name: state.sides[1].party[0].name, fainted: false });
  });

  test('a side\'s teamSize past its party adds unrevealed, unseen members', () => {
    const state = { sides: [
      { index: 0, teamSize: 3, party: [{ name: 'A', species: 1, level: 5, hp: 10, maxHp: 10 }] },
      { index: 1, teamSize: 2, party: [{ name: 'B', species: 4, level: 5, hp: 10, maxHp: 10 }] },
    ] };
    const view = seedView(createView(), state);
    expect(view.parties[0].map(p => [p.partyIndex, p.seen, !!p.unrevealed]))
      .toEqual([[0, true, false], [1, false, true], [2, false, true]]);
    expect(view.parties[1].map(p => [p.partyIndex, p.seen, !!p.unrevealed])).toEqual([[0, false, false], [1, false, true]]);
    expect(view.parties[0][1]).toMatchObject({ fainted: false, caught: false, status: null });
  });

  test('a Safari Zone battle\'s SAFARI BALLs, counted down as they are thrown', () => {
    const view = seedView(createView(), new Battle(configFromSetup(presetById('safari-gen3'))).getState());
    expect(view.safari).toEqual({ balls: 30 });
    applyEvent(view, { type: 'safari:balls', balls: 29 });
    expect(view.safari).toEqual({ balls: 29 });
    expect(seedView(createView(), new Battle(configFromSetup(presetById('wild-gen3'))).getState()).safari).toBeNull();
  });

  test('takes the weather the battle starts with', () => {
    const state = new Battle(configFromSetup(presetById('weather-sandstorm'))).getState();
    expect(seedView(createView(), state).weather).toBe('SANDSTORM');
  });
});

describe('applyEvent (against the engine)', () => {
  test.each(PRESETS)('%s (status moves first): side conditions, weather, parties and tags follow the engine at every request', (id) => {
    playChecked(id, (view, state) => {
      for (const side of [0, 1]) {
        const engine = state.field.conditions[side] ?? {};
        const shown = view.sideConditions[side] ?? {};
        expect(Object.keys(shown).sort()).toEqual(Object.keys(engine).sort());
        for (const [key, c] of Object.entries(engine)) {
          expect(shown[key].turns).toBe(c.turns ?? null);
          if (c.layers != null) expect(shown[key].layers).toBe(c.layers);
        }
      }
      expect(view.weather).toBe(state.field.weather ?? null);
      for (const side of state.sides) {
        side.party.forEach((p, i) => {
          const m = view.parties[side.index][i];
          expect(m.fainted).toBe(p.hp <= 0);
          if (!m.caught) expect([m.hp, m.status ?? null]).toEqual([p.hp, p.status ?? null]);
        });
      }
      for (const b of Object.values(view.battlers).filter(x => x.active)) {
        const p = state.sides[b.side].party[b.partyIndex];
        // Only volatiles: the engine also keeps silent bookkeeping tags (PROTECT_STREAK) that send no event.
        expect([...b.tags].sort()).toEqual(p.tags.filter(t => VOLATILES.has(t)).sort());
      }
    }, rotateMoves());
  });

  test('field-screens puts the screens up, and Safeguard turns count down between requests', () => {
    const view = seedView(createView(), new Battle(configFromSetup(presetById('field-screens'))).getState());
    const keys = new Set();
    const turns = [];
    playPreset('field-screens', {
      policy: prefer(['Light Screen', 'Reflect', 'Safeguard']),
      onEvents: (evs) => {
        for (const e of evs) {
          applyEvent(view, e);
          for (const k of Object.keys(view.sideConditions[0])) keys.add(k);
        }
        if (view.sideConditions[0].SAFEGUARD) turns.push(view.sideConditions[0].SAFEGUARD.turns);
      },
    });
    expect([...keys]).toEqual(expect.arrayContaining(['LIGHT_SCREEN', 'REFLECT']));
    expect(turns.length).toBeGreaterThan(1);
    expect(turns[1]).toBe(turns[0] - 1);
  });

  test('an enemy is seen once it comes out', () => {
    const { view } = playChecked('trainer-gen3', () => {});
    expect(view.parties[1][0].seen).toBe(true);
  });

  test('Leech Seed shows in the seeded battler\'s tags', () => {
    const tags = new Set();
    playChecked('volatile-seed-bind', (view) => {
      for (const b of Object.values(view.battlers)) for (const t of b.tags ?? []) tags.add(t);
    }, prefer(['Spikes', 'Leech Seed']));
    expect(tags.has('SEEDED')).toBe(true);
  });
});

describe('the legendsStatus feature', () => {
  test('sleep shows as drowsy and freeze as frostbite, from the start and as they are set', () => {
    const view = seedView(createView(), { legendsStatus: true, sides: [{ index: 0, party: [{ name: 'A', hp: 5, maxHp: 5, status: 'SLEEP' }] }] });
    expect(view.parties[0][0].status).toBe('DROWSY');
    applyEvent(view, { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, name: 'A', hp: 5, maxHp: 5, status: 'SLEEP' });
    expect(view.battlers[0].status).toBe('DROWSY');
    applyEvent(view, { type: 'status:cure', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0 });
    applyEvent(view, { type: 'status:set', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, status: 'FROZEN' });
    expect(view.battlers[0].status).toBe('FROSTBITE');
    expect(view.parties[0][0].status).toBe('FROSTBITE');
  });
});

test('switch:in: a Substitute only when Baton Pass handed one on', () => {
  const view = createView();
  const b = { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 1, species: 25, name: 'PIKACHU', hp: 5, maxHp: 5 };
  applyEvent(view, { ...b, tags: ['SUBSTITUTE'] });
  expect(view.battlers[0].substitute).toBe(true);
  applyEvent(view, { ...b, tags: [] });
  expect(view.battlers[0].substitute).toBe(false);
});

test('switch:in: the ball it came in, for its send-out', () => {
  const view = createView();
  applyEvent(view, { type: 'switch:in', battlerIndex: 0, side: 0, slot: 0, partyIndex: 0, species: 25, name: 'PIKACHU', hp: 5, maxHp: 5, ball: 'luxury_ball' });
  expect(view.battlers[0].ball).toBe('luxury_ball');
});
