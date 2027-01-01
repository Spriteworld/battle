import {
  commandItems, commandPrompt, moveDetails, moveExtras, targetPrompt, ppColor, errorText, giveUpPrompt, confirmPrompt,
  abilityBarText, withCancel, hasBackButton, CANCEL_LABEL, safariPrompt,
} from './labels.js';
import { GEN_3 } from '@spriteworld/data';

const options = (runDisabled = false) => [
  { id: 'fight' }, { id: 'bag' }, { id: 'pokemon' }, { id: 'run', disabled: runDisabled },
];

describe('Safari Zone', () => {
  test('the menu reads BALL, BAIT, ROCK, RUN under the player\'s prompt', () => {
    const items = commandItems({ kind: 'safari', options: ['ball', 'bait', 'rock', 'run'].map(id => ({ id })) });
    expect(items.map(i => [i.value, i.label])).toEqual([['ball', 'BALL'], ['bait', 'BAIT'], ['rock', 'ROCK'], ['run', 'RUN']]);
    expect(safariPrompt('RED')).toMatch(/RED/);
  });
});

describe('commandItems', () => {
  test('lists FIGHT, BAG, POKéMON and RUN', () => {
    expect(commandItems({ options: options() }).map(i => i.label)).toEqual(['FIGHT', 'BAG', 'POKéMON', 'RUN']);
  });

  test('shows SHIFT in RUN\'s place when running is out and the slot can shift', () => {
    const items = commandItems({ options: options(true), canShift: true });
    expect(items[3]).toEqual({ label: 'SHIFT', value: 'shift', disabled: false });
  });

  test('keeps RUN (CommandFlow explains why) when the slot cannot shift', () => {
    expect(commandItems({ options: options(true), canShift: false })[3].value).toBe('run');
  });
});

describe('commandPrompt', () => {
  test('puts the name on the second line', () => {
    expect(commandPrompt('TREECKO')).toBe('What will\nTREECKO do?');
  });
});

describe('moveDetails', () => {
  test('reads the move data for the generation', () => {
    const d = moveDetails({ id: 1, pp: 35, maxPp: 35 }, GEN_3);
    expect(d).toMatchObject({ name: 'POUND', type: 'NORMAL', category: 'physical', power: 40, accuracy: 100, pp: 35 });
    expect(d.ppColor).toBeNull();
  });

  test('prefers the request\'s type (Hidden Power and the like) and survives an unknown move', () => {
    expect(moveDetails({ id: 1, type: 'fire', pp: 1, maxPp: 35 }, GEN_3).type).toBe('FIRE');
    const d = moveDetails({ id: 99999, name: 'Mystery', pp: 5, maxPp: 5 }, GEN_3);
    expect(d).toMatchObject({ name: 'MYSTERY', type: 'NORMAL', category: 'status', power: null });
  });
});

describe('moveExtras', () => {
  test('gives the priority, contact, crits, effect chance, hits and targets', () => {
    expect(moveExtras('quick-attack', GEN_3)).toBe('PRIORITY +1 · CONTACT');
    expect(moveExtras('counter', GEN_3)).toMatch(/^PRIORITY −5/);
    expect(moveExtras('slash', GEN_3)).toContain('HIGH CRIT');
    expect(moveExtras('flamethrower', GEN_3)).toBe('PRIORITY 0 · EFFECT 10%');
    expect(moveExtras('double-kick', GEN_3)).toContain('HITS ×2');
    expect(moveExtras('fury-attack', GEN_3)).toContain('HITS ×2–5');
    expect(moveExtras('surf', GEN_3)).toContain('HITS ALL');
    expect(moveExtras('earthquake', GEN_3)).toContain('HITS ALLY TOO');
  });

  test('says nothing of an unknown move', () => expect(moveExtras(99999, GEN_3)).toBe(''));

  test('Hidden Power\'s own type and power come first', () => {
    expect(moveExtras('hidden_power', GEN_3, { type: 'ICE', power: 64 })).toBe('ICE 64 · PRIORITY 0');
    expect(moveExtras('hidden_power', GEN_3)).toBe('PRIORITY 0');
  });
});

describe('targetPrompt', () => {
  test('names the target, and how the move does against it when there is something to say', () => {
    expect(targetPrompt({ name: 'GENGAR' })).toBe('Target: GENGAR');
    expect(targetPrompt({ name: 'GENGAR' }, 'none')).toBe('Target: GENGAR\nNo effect');
    expect(targetPrompt({ name: 'ONIX' }, 'super')).toBe('Target: ONIX\nSuper effective');
    expect(targetPrompt({ name: 'ONIX' }, 'resisted')).toBe('Target: ONIX\nNot very effective');
    expect(targetPrompt(null)).toBe('Choose a target.');
  });
});

describe('ppColor', () => {
  test('is red at none, orange at a quarter, yellow at half, plain above', () => {
    expect(ppColor(0, 20)).toBe('#e13d3d');
    expect(ppColor(5, 20)).toBe('#d64b00');
    expect(ppColor(10, 20)).toBe('#ccbe00');
    expect(ppColor(11, 20)).toBeNull();
    expect(ppColor(3, 0)).toBeNull();
  });
});

describe('errorText', () => {
  test('explains why an option cannot be picked', () => {
    expect(errorText('fainted', { name: 'TREECKO' })).toBe('TREECKO has no energy left to battle!');
    expect(errorText('inBattle', { name: 'TREECKO' })).toBe('TREECKO is already in battle!');
    expect(errorText('pp', { move: 'POUND' })).toBe('POUND has no PP left!');
    expect(errorText('cantRun')).toEqual(expect.any(String));
    expect(errorText('cantSwitch')).toBe('There are no POKéMON to switch to!');
    expect(errorText('empty')).toBe('There are no items that can be used!');
    expect(errorText('hm')).toEqual(expect.any(String));
    expect(errorText()).toBeNull();
    expect(errorText('somethingElse')).toBeNull();
  });
});

describe('learn-move prompts', () => {
  test('giving up names the new move', () => {
    expect(giveUpPrompt({ moveName: 'ABSORB' })).toContain('ABSORB');
  });

  test('confirmPrompt asks the SHIFT question, or about giving up the move', () => {
    expect(confirmPrompt({ question: 'shift', player: 'RED' })).toBe('Will RED change POKéMON?');
    expect(confirmPrompt({ question: 'makeRoom', moveName: 'ABSORB' })).toBe('Delete a move to make room for ABSORB?');
    expect(confirmPrompt({ question: 'giveUp', moveName: 'ABSORB' })).toBe(giveUpPrompt({ moveName: 'ABSORB' }));
  });
});

describe('abilityBarText', () => {
  test('the owner over the ability name; a passive is tagged', () => {
    expect(abilityBarText({ name: 'ZUBAT', ability: 'INNER_FOCUS' })).toEqual({ owner: "ZUBAT's", ability: 'INNER FOCUS', tag: null });
    expect(abilityBarText({ name: 'GOLBAT', ability: 'INTIMIDATE', passive: true }).tag).toBe('PASSIVE');
  });
});

describe('withCancel', () => {
  test('adds a CANCEL entry that picks as Cancel, leaving the list as it was', () => {
    const items = [{ label: 'POTION', value: 'potion' }];
    expect(withCancel(items)).toEqual([{ label: 'POTION', value: 'potion' }, { label: CANCEL_LABEL, cancel: true }]);
    expect(items).toHaveLength(1);
  });
});

describe('hasBackButton', () => {
  test('the fight and target screens have one, and a command screen that can go back', () => {
    expect(hasBackButton({ kind: 'fight' })).toBe(true);
    expect(hasBackButton({ kind: 'target' })).toBe(true);
    expect(hasBackButton({ kind: 'ballTarget' })).toBe(true);
    expect(hasBackButton({ kind: 'command', canBack: true })).toBe(true);
    expect(hasBackButton({ kind: 'command', canBack: false })).toBe(false);
  });

  test('lists, the party screen and YES / NO have their own way back', () => {
    for (const kind of ['bag', 'ppMove', 'learnMove', 'catch', 'confirm', 'party']) expect(hasBackButton({ kind })).toBe(false);
  });
});
