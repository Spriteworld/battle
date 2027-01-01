import Battle from '../../engine/Battle.js';
import { configFromSetup } from '../../dev/harness/HarnessApp.js';
import { presetById } from '../../dev/harness/presets.js';
import CommandFlow from './commandFlow.js';
import { playPreset } from './playthrough.testUtil.js';
import BattleHarness, { mon } from '../../engine/testing/BattleHarness.js';

function start(id) {
  const battle = new Battle(configFromSetup(presetById(id)));
  const { request } = battle.start();
  return { battle, request, flow: new CommandFlow(request, { party: battle.getState().sides[0].party }) };
}

describe('CommandFlow: commands', () => {
  test('opens on the command menu for the first slot, with no back', () => {
    const { flow } = start('wild-gen3');
    expect(flow.screen).toMatchObject({ kind: 'command', slot: 0, canBack: false });
    expect(flow.back()).toBe(false);
    expect(flow.screen.options.map(o => o.id)).toEqual(['fight', 'bag', 'pokemon', 'run']);
  });

  test('the quick ball button throws a ball in the bag from the command menu, and no other item', () => {
    const { battle, flow } = start('wild-gen3');
    const [ball] = flow.screen.balls;
    expect(flow.screen.balls.every(b => b.use === 'ball')).toBe(true);
    expect(flow.choose({ ball: 'potion' })).toEqual({ error: 'noItem' });
    const out = flow.choose({ ball: ball.item });
    expect(out.response).toEqual({ commands: [{ type: 'ball', slot: 0, item: ball.item }] });
    expect(() => battle.submit(out.response)).not.toThrow();
  });

  test('FIGHT → a move gives a fight command the engine accepts', () => {
    const { battle, flow } = start('wild-gen3');
    flow.choose('fight');
    expect(flow.screen.kind).toBe('fight');
    const out = flow.choose(0);
    expect(out.response).toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
    expect(() => battle.submit(out.response)).not.toThrow();
  });

  test('back from the move list returns to the command menu', () => {
    const { flow } = start('wild-gen3');
    flow.choose('fight');
    expect(flow.back()).toBe(true);
    expect(flow.screen.kind).toBe('command');
  });

  test('RUN answers at once in a wild battle', () => {
    const { battle, flow } = start('wild-gen3');
    expect(flow.choose('run').response).toEqual({ commands: [{ type: 'run' }] });
    expect(() => battle.submit(flow.response)).not.toThrow();
  });

  test('RUN is disabled against a trainer', () => {
    const { flow } = start('trainer-gen3');
    expect(flow.screen.options.find(o => o.id === 'run').disabled).toBe(true);
    expect(flow.choose('run').error).toBe('cantRun');
    expect(flow.screen.kind).toBe('command');
  });

  test('a disabled move stays on the move list with its reason', () => {
    const { flow } = start('wild-gen3');
    flow.choose('fight');
    flow.screen.moves[0].disabled = true;
    flow.screen.moves[0].reason = 'pp';
    expect(flow.choose(0).error).toBe('pp');
    expect(flow.screen.kind).toBe('fight');
  });

  test('doubles: a single-target move asks for a target; slot 2 can go back to slot 1', () => {
    const { battle, flow } = start('double-gen3');
    flow.choose('fight');
    const mi = flow.screen.moves.findIndex(m => m.targets.length > 1);
    expect(mi).toBeGreaterThanOrEqual(0);
    flow.choose(mi);
    expect(flow.screen.kind).toBe('target');
    const foe = flow.screen.targets.find(t => t.side === 1);
    flow.choose(foe.battlerIndex);
    expect(flow.screen).toMatchObject({ kind: 'command', slot: 1, canBack: true });
    flow.back();
    expect(flow.screen).toMatchObject({ kind: 'command', slot: 0 });
    flow.choose('fight');
    flow.choose(mi);
    flow.choose(foe.battlerIndex);
    flow.choose('fight');
    flow.choose(flow.screen.moves.findIndex(m => !m.disabled));
    if (!flow.done) flow.choose(flow.screen.targets.find(t => t.side === 1).battlerIndex);
    expect(flow.response.commands).toHaveLength(2);
    expect(flow.response.commands[0]).toMatchObject({ slot: 0, moveIndex: mi, target: foe.battlerIndex });
    expect(() => battle.submit(flow.response)).not.toThrow();
  });

  test('POKéMON lists the party; only bench Pokémon can be picked', () => {
    const { battle, request, flow } = start('trainer-gen3');
    flow.choose('pokemon');
    const s = flow.screen;
    expect(s).toMatchObject({ kind: 'party', mode: 'switch' });
    expect(s.party.filter(p => p.selectable).map(p => p.partyIndex)).toEqual(request.slots[0].switchOptions);
    expect(flow.choose(0).error).toBeDefined();
    const pick = request.slots[0].switchOptions[0];
    expect(flow.choose(pick).response).toEqual({ commands: [{ type: 'switch', slot: 0, partyIndex: pick }] });
    expect(() => battle.submit(flow.response)).not.toThrow();
  });

  test('BAG → a ball throws it', () => {
    const { battle, flow } = start('catch-gen3');
    flow.choose('bag');
    const ball = flow.screen.items.find(i => i.use === 'ball');
    expect(flow.choose(ball.item).response).toEqual({ commands: [{ type: 'ball', slot: 0, item: ball.item }] });
    expect(() => battle.submit(flow.response)).not.toThrow();
  });

  test('BAG → medicine asks which party Pokémon', () => {
    const request = {
      kind: 'commands', turn: 1, bag: [{ item: 'potion', count: 1, use: 'medicine' }, { item: 'ether', count: 1, use: 'pp', ppOne: true }],
      slots: [{ slot: 0, battlerIndex: 0, name: 'A', moves: [], switchOptions: [], canRun: true }],
    };
    const party = [{ partyIndex: 0, name: 'A', hp: 5, maxHp: 10, moves: [{ id: 'tackle', pp: 1, maxPp: 35 }] }];
    let flow = new CommandFlow(request, { party });
    flow.choose('bag');
    flow.choose('potion');
    expect(flow.screen).toMatchObject({ kind: 'party', mode: 'item', item: 'potion' });
    expect(flow.choose(0).response).toEqual({ commands: [{ type: 'item', slot: 0, item: 'potion', target: 0 }] });

    flow = new CommandFlow(request, { party });
    flow.choose('bag');
    flow.choose('ether');
    flow.choose(0);
    expect(flow.screen.kind).toBe('ppMove');
    expect(flow.choose(0).response).toEqual({ commands: [{ type: 'item', slot: 0, item: 'ether', target: 0, moveIndex: 0 }] });
  });

  test('a second slot sees the bag less what the first slot used', () => {
    const request = {
      kind: 'commands', turn: 1, bag: [{ item: 'potion', count: 1, use: 'stat' }],
      slots: [0, 1].map(slot => ({ slot, battlerIndex: slot * 2, name: 'A', moves: [], switchOptions: [] })),
    };
    const flow = new CommandFlow(request);
    flow.choose('bag');
    flow.choose('potion');
    expect(flow.screen.options.find(o => o.id === 'bag').disabled).toBe(true);
  });

  test('a horde that allows catching any asks for the ball target', () => {
    const request = {
      kind: 'commands', turn: 1, bag: [{ item: 'poke_ball', count: 5, use: 'ball' }], ballTargets: [1, 3],
      slots: [{ slot: 0, battlerIndex: 0, name: 'A', moves: [], switchOptions: [], canRun: true }],
    };
    const flow = new CommandFlow(request);
    flow.choose('bag');
    flow.choose('poke_ball');
    expect(flow.screen).toMatchObject({ kind: 'ballTarget', targets: [1, 3] });
    expect(flow.choose(3).response).toEqual({ commands: [{ type: 'ball', slot: 0, item: 'poke_ball', target: 3 }] });
  });

  test('Struggle and Wrap continuation skip the move list', () => {
    const slot = { slot: 0, battlerIndex: 0, name: 'A', moves: [], switchOptions: [], struggle: true };
    expect(new CommandFlow({ kind: 'commands', slots: [slot] }).choose('fight').response)
      .toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: -1 }] });
    const wrap = { ...slot, struggle: false, continuing: { moveIndex: 2 } };
    expect(new CommandFlow({ kind: 'commands', slots: [wrap] }).choose('fight').response)
      .toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: 2 }] });
  });
});

describe('CommandFlow: other requests', () => {
  test('switch: picks a replacement for each slot, never the same one twice', () => {
    const request = { kind: 'switch', reason: 'faint', slots: [{ slot: 0, options: [2, 3] }, { slot: 1, options: [2, 3] }] };
    const party = [0, 1, 2, 3].map(partyIndex => ({ partyIndex, name: `P${partyIndex}`, hp: 1, maxHp: 1 }));
    const flow = new CommandFlow(request, { party });
    expect(flow.screen).toMatchObject({ kind: 'party', mode: 'replace', canBack: false });
    flow.choose(2);
    expect(flow.screen.party.find(p => p.partyIndex === 2).selectable).toBe(false);
    expect(flow.choose(3).response).toEqual({ switches: [{ slot: 0, partyIndex: 2 }, { slot: 1, partyIndex: 3 }] });
  });

  test('learnMove: forget a move, or give up after confirming', () => {
    const request = { kind: 'learnMove', partyIndex: 0, battlerIndex: 0, pokemon: 'A', moveId: 'x', moveName: 'X',
      moves: [{ index: 0, id: 'cut', forgettable: false }, { index: 1, id: 'tackle', forgettable: true }] };
    let flow = new CommandFlow(request);
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'makeRoom', moveName: 'X' }); // before the moves
    flow.choose(true);
    expect(flow.screen.kind).toBe('learnMove');
    expect(flow.choose(0).error).toBe('hm');
    expect(flow.choose(1).response).toEqual({ forget: 1 });

    flow = new CommandFlow(request);
    flow.choose(true);
    flow.choose(null);
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'giveUp' });
    flow.choose(false);
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'makeRoom' });
    expect(flow.back()).toBe(true); // B is NO
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'giveUp' });
    expect(flow.back()).toBe(true);
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'makeRoom' });
    flow.choose(false);
    expect(flow.choose(true).response).toEqual({ forget: null });
  });

  test('catch: one throw per trainer, or a pass', () => {
    const request = { kind: 'catch', pokemon: { species: 1, name: 'X', level: 5 }, trainers: [
      { owner: 'a', name: 'A', balls: [{ item: 'poke_ball', count: 1 }] }, { owner: 'b', name: 'B', balls: [] }] };
    const flow = new CommandFlow(request);
    flow.choose('poke_ball');
    expect(flow.choose(null).response).toEqual({ catches: [{ owner: 'a', item: 'poke_ball' }, { owner: 'b', item: null }] });
  });
});

describe('CommandFlow: battle style SHIFT', () => {
  /** A trainer battle at the SHIFT offer: the foe's RATTATA has just fainted. */
  function offer() {
    const h = new BattleHarness({
      type: 'trainer', options: { battleStyle: 'shift' }, enemySide: { name: 'JOEY' },
      player: [mon('machamp', 50, ['karate_chop']), mon('pikachu', 20, ['thunder_shock'])],
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'])],
    }).start();
    h.forceHit().forceNoCrit().fight(0);
    const flow = new CommandFlow(h.request, { party: h.battle.getState().sides[0].party });
    return { h, flow };
  }

  test('asks YES / NO first, naming the player', () => {
    const { flow } = offer();
    expect(flow.screen).toMatchObject({ kind: 'confirm', question: 'shift', canBack: true, player: 'PLAYER',
      incoming: { name: 'PIDGEY' } });
  });

  test('NO keeps the Pokémon in', () => {
    const { h, flow } = offer();
    expect(flow.choose(false).response).toEqual({ switches: [] });
    expect(() => h.submit(flow.response)).not.toThrow();
  });

  test('cancelling the question keeps the Pokémon in', () => {
    const { flow } = offer();
    expect(flow.back()).toBe(true);
    expect(flow.response).toEqual({ switches: [] });
  });

  test('YES opens the party screen; a pick switches', () => {
    const { h, flow } = offer();
    flow.choose(true);
    expect(flow.screen).toMatchObject({ kind: 'party', mode: 'replace', canBack: true });
    expect(flow.screen.party.find(p => p.partyIndex === 0).selectable).toBe(false);
    expect(flow.choose(1).response).toEqual({ switches: [{ slot: 0, partyIndex: 1 }] });
    h.submit(flow.response);
    expect(h.battle.field.player.active(0).name).toBe('PIKACHU');
  });

  test('cancelling the party screen keeps the Pokémon in', () => {
    const { flow } = offer();
    flow.choose(true);
    expect(flow.back()).toBe(true);
    expect(flow.response).toEqual({ switches: [] });
  });
});

describe('CommandFlow: refusals', () => {
  const tackle = { id: 'tackle', pp: 35, maxPp: 35, targets: [1], targetPositions: [{ side: 1, slot: 0 }] };
  const slot = (over = {}) => ({ slot: 0, battlerIndex: 0, name: 'A', switchOptions: [], canRun: false,
    moves: [tackle, { ...tackle, id: 'growl', disabled: true, reason: 'pp' }, { ...tackle, id: 'splash', disabled: true }],
    ...over });
  const commands = (over, extra) => new CommandFlow({ kind: 'commands', turn: 1, slots: [slot(over)], ...extra });

  test('a disabled command says why; an unknown one is refused; Shift only when offered', () => {
    const flow = commands();
    expect(flow.choose('run').error).toBe('cantRun');
    expect(flow.choose('pokemon').error).toBe('cantSwitch');
    expect(flow.choose('bag').error).toBe('empty');
    expect(flow.choose('dance').error).toBe('unknown command dance');
    expect(flow.choose('shift').error).toBe('unknown command shift');
    expect(commands({ canShift: true }).choose('shift').response).toEqual({ commands: [{ type: 'shift', slot: 0 }] });
    expect(flow.screen.kind).toBe('command');
  });

  test('the move list refuses a missing or disabled move, with its reason', () => {
    const flow = commands();
    flow.choose('fight');
    expect(flow.choose(7).error).toBe('noMove');
    expect(flow.choose(1).error).toBe('pp');
    expect(flow.choose(2).error).toBe('disabled');
    expect(flow.choose(0).response).toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: 0, target: 1 }] });
    const noTarget = commands({ moves: [{ ...tackle, targets: [] }] });
    noTarget.choose('fight');
    expect(noTarget.choose(0).response).toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
  });

  test('the target, ball-target, bag, party and PP screens refuse what they don\'t offer', () => {
    const spread = commands({ moves: [{ ...tackle, targets: [1, 3], targetPositions: [{}, {}] }] });
    spread.choose('fight');
    spread.choose(0);
    expect(spread.choose(5).error).toBe('badTarget');

    const bag = [{ item: 'poke_ball', count: 1, use: 'ball' }, { item: 'ether', count: 1, use: 'pp', ppOne: true }];
    const party = [{ partyIndex: 0, name: 'A', hp: 5, maxHp: 10, moves: [{ id: 'tackle', pp: 1, maxPp: 35 }] }];
    const flow = new CommandFlow({ kind: 'commands', turn: 1, bag, ballTargets: [1, 3], slots: [slot()] }, { party });
    flow.choose('bag');
    expect(flow.choose('potion').error).toBe('noItem');
    flow.choose('poke_ball');
    expect(flow.choose(5).error).toBe('badTarget');
    flow.back();
    flow.choose('ether');
    expect(flow.choose(4).error).toBe('noPokemon');
    flow.choose(0);
    expect(flow.choose(3).error).toBe('noMove');
  });

  test('the party screen refuses a fainted or active Pokémon', () => {
    const party = [{ partyIndex: 0, name: 'A', hp: 5, maxHp: 10 }, { partyIndex: 1, name: 'B', hp: 0, maxHp: 10 },
      { partyIndex: 2, name: 'C', hp: 9, maxHp: 10 }];
    const flow = new CommandFlow({ kind: 'commands', turn: 1, slots: [slot({ switchOptions: [2] })] }, { party });
    flow.choose('pokemon');
    expect(flow.choose(1).error).toBe('fainted');
    expect(flow.choose(0).error).toBe('inBattle');
    expect(flow.choose(2).response).toEqual({ commands: [{ type: 'switch', slot: 0, partyIndex: 2 }] });
  });

  test('a trainer\'s slot sees only its own party; a slot can carry its own bag', () => {
    const party = [{ partyIndex: 0, name: 'A', owner: 'p1' }, { partyIndex: 1, name: 'B', owner: 'p2' },
      { partyIndex: 2, name: 'C' }];
    const flow = new CommandFlow({ kind: 'commands', turn: 1, slots: [slot({ owner: 'p2', switchOptions: [1],
      bag: [{ item: 'potion', count: 1, use: 'medicine' }] })] }, { party });
    flow.choose('bag');
    flow.choose('potion');
    expect(flow.screen.party.map(p => p.name)).toEqual(['B', 'C']);
  });

  test('learnMove refuses a move it doesn\'t list; catch refuses a ball it doesn\'t have', () => {
    const learn = new CommandFlow({ kind: 'learnMove', moveName: 'X', moves: [{ index: 0, forgettable: true }] });
    learn.choose(true);
    expect(learn.choose(3).error).toBe('noMove');
    const caught = new CommandFlow({ kind: 'catch', pokemon: {}, trainers: [{ owner: 'a', name: 'A', balls: [{ item: 'poke_ball', count: 0 }] }] });
    expect(caught.choose('poke_ball').error).toBe('noItem');
    expect(caught.choose('great_ball').error).toBe('noItem');
  });

  test('safari: BALL, BAIT, ROCK or RUN, with no way back', () => {
    const { request } = new Battle(configFromSetup(presetById('safari-gen3'))).start();
    const flow = new CommandFlow(request);
    expect(flow.screen).toMatchObject({ kind: 'safari', canBack: false, balls: 30, options: ['ball', 'bait', 'rock', 'run'].map(id => ({ id })) });
    expect(flow.back()).toBe(false);
    expect(flow.choose('rock').response).toEqual({ type: 'rock' });
  });

  test('a request with no slots answers at once; a finished flow refuses more', () => {
    const flow = new CommandFlow({ kind: 'commands', turn: 1 });
    expect(flow.response).toEqual({ commands: [] });
    expect(flow.screen).toBeNull();
    expect(flow.choose('fight')).toEqual({ error: 'done' });
    expect(flow.back()).toBe(false);
    expect(new CommandFlow({ kind: 'end' }).response).toBeNull();
  });
});

describe('CommandFlow: whole battles', () => {
  test.each(['wild-gen3', 'trainer-gen3', 'double-gen3', 'triple-gen3', 'horde-gen3', 'raid-gen3', 'sextuple-gen3', 'safari-gen3'])(
    '%s plays to the end through the menus', (id) => {
      const { battle } = playPreset(id);
      expect(battle.ended).toBe(true);
    },
  );
});
