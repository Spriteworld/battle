import fs from 'node:fs';
import path from 'node:path';
import { buildReplay, createReplayDriver, extractLog, parseDetails, parseHp, parseIdent, parseLine, replayLogUrl,
  replayPerspective, speciesInfo } from './showdownLog.js';
import { createView, applyEvent, seedView } from '@Scenes/battle/viewState.js';
import { stepsForEvent } from '@Scenes/battle/eventSteps.js';

// A short Gen 6 singles battle in the shape of a saved Showdown log (exact HP, a Mega, a Substitute, a forfeit).
const LOG = `
|j|☆kdarewolf
|player|p1|kdarewolf|1|
|player|p2|Onox|170|
|gametype|singles
|gen|6
|tier|[Gen 6] OU Monotype
|rule|Sleep Clause Mod: Limit one foe put to sleep
|clearpoke
|poke|p1|Kecleon, F, shiny|
|poke|p1|Chansey, F|
|poke|p2|Delphox, M, shiny|
|poke|p2|Alakazam, M, shiny|
|teampreview
|
|start
|switch|p1a: May Day Parade|Kecleon, F, shiny|324/324
|switch|p2a: AMagicalFox|Delphox, M, shiny|292/292
|turn|1
|
|move|p1a: May Day Parade|Fake Out|p2a: AMagicalFox
|-damage|p2a: AMagicalFox|213/292
|cant|p2a: AMagicalFox|flinch
|
|turn|2
|
|-start|p1a: May Day Parade|typechange|Dark|[from] Protean
|move|p1a: May Day Parade|Sucker Punch|p2a: AMagicalFox
|-crit|p2a: AMagicalFox
|-supereffective|p2a: AMagicalFox
|-damage|p2a: AMagicalFox|0 fnt
|faint|p2a: AMagicalFox
|
|switch|p2a: Moustachio|Alakazam, M, shiny|252/252
|turn|3
|
|-formechange|p2a: Moustachio|Alakazam-Mega
|message|Alakazam has Mega Evolved into Mega Alakazam!
|move|p2a: Moustachio|Substitute|p2a: Moustachio
|-start|p2a: Moustachio|Substitute
|-damage|p2a: Moustachio|189/252
|move|p1a: May Day Parade|Shadow Sneak|p2a: Moustachio
|-supereffective|p2a: Moustachio
|-end|p2a: Moustachio|Substitute
|
|-heal|p2a: Moustachio|204/252|[from] item: Leftovers
|turn|4
|
|switch|p1a: Paramedic|Chansey, F|704/704
|move|p2a: Moustachio|Calm Mind|p2a: Moustachio
|-boost|p2a: Moustachio|spa|1
|-boost|p2a: Moustachio|spd|1
|
|-message|Onox forfeited.
|
|win|kdarewolf
|raw|kdarewolf's rating: 1200
`;

describe('parseLine', () => {
  test('splits parts and [tags]', () => {
    expect(parseLine('|-heal|p2a: X|204/252|[from] item: Leftovers'))
      .toEqual({ cmd: '-heal', args: ['p2a: X', '204/252'], tags: { from: 'item: Leftovers' } });
    expect(parseLine('|-immune|p1a: X|[msg]').tags).toEqual({ msg: true });
    expect(parseLine('not a line')).toBeNull();
  });
});

describe('parseIdent / parseDetails / parseHp', () => {
  test('reads positions, details and HP', () => {
    expect(parseIdent('p2b: Of Mice & Men')).toEqual({ side: 'p2', pos: 1, name: 'Of Mice & Men' });
    expect(parseIdent('p1: Bench')).toEqual({ side: 'p1', pos: null, name: 'Bench' });
    expect(parseDetails('Kecleon, L50, F, shiny')).toEqual({ species: 'Kecleon', level: 50, gender: 'FEMALE', shiny: true, teraType: null });
    expect(parseDetails('Kecleon, L50, tera:Water').teraType).toBe('WATER');
    expect(parseHp('213/292')).toEqual({ hp: 213, maxHp: 292, status: null });
    expect(parseHp('0 fnt')).toEqual({ hp: 0, maxHp: null, status: 'fnt' });
    expect(parseHp('64/100 par')).toEqual({ hp: 64, maxHp: 100, status: 'par' });
  });
});

describe('speciesInfo', () => {
  test('uses the national dex id, and the form sprite for a Mega', () => {
    expect(speciesInfo('Kecleon', 6)).toMatchObject({ sprite: 352, types: ['NORMAL'], known: true });
    expect(speciesInfo('Alakazam-Mega', 6)).toMatchObject({ sprite: 10037, types: ['PSYCHIC'] });
    expect(speciesInfo('Charizard-Mega-X', 9).sprite).toBe(10034);
  });

  test('falls back to the species for a forme with no sprite or data', () => {
    expect(speciesInfo('Staraptor-Mega', 9)).toEqual({ ...speciesInfo('Staraptor', 9), known: false });
    expect(speciesInfo('Nonsense', 9).sprite).toBe(0);
  });
});

describe('extractLog', () => {
  test('takes the log out of a saved replay page', () => {
    const html = '<html><script type="text/plain" class="battle-log-data">|turn|1\r\n|move|a</script></html>';
    expect(extractLog(html)).toBe('|turn|1\n|move|a');
    expect(extractLog('|turn|1')).toBe('|turn|1');
  });
});

describe('replayLogUrl', () => {
  test('puts .log on a replay page address', () => {
    const log = 'https://replay.pokemonshowdown.com/gen3ou-2729004018.log';
    expect(replayLogUrl('https://replay.pokemonshowdown.com/gen3ou-2729004018')).toBe(log);
    expect(replayLogUrl(' https://replay.pokemonshowdown.com/gen3ou-2729004018/ ')).toBe(log);
    expect(replayLogUrl('https://replay.pokemonshowdown.com/gen3ou-2729004018.log')).toBe(log);
    expect(replayLogUrl('https://replay.pokemonshowdown.com/gen3ou-2729004018.json?p2')).toBe(log);
    expect(replayLogUrl('replay.pokemonshowdown.com/gen3ou-2729004018#turn5')).toBe(log);
    expect(replayLogUrl('gen3ou-2729004018')).toBe(log);
    expect(replayLogUrl('smogtours-gen4ou-1001441')).toBe('https://replay.pokemonshowdown.com/smogtours-gen4ou-1001441.log');
    expect(replayLogUrl('gen8ou-123-abc123pw')).toBe('https://replay.pokemonshowdown.com/gen8ou-123-abc123pw.log');
  });

  test('takes every form of a full replay link', () => {
    const gen2 = 'https://replay.pokemonshowdown.com/gen2randombattle-686166341.log';
    const vgc = 'https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2729017374.log';
    for (const link of [
      'https://replay.pokemonshowdown.com/gen2randombattle-686166341',
      'http://replay.pokemonshowdown.com/gen2randombattle-686166341',
      'replay.pokemonshowdown.com/gen2randombattle-686166341',
      'https://replay.pokemonshowdown.com/gen2randombattle-686166341/',
      'https://replay.pokemonshowdown.com/gen2randombattle-686166341.log',
      'https://replay.pokemonshowdown.com/gen2randombattle-686166341?p2',
      'https://replay.pokemonshowdown.com/gen2randombattle-686166341#turn12',
      'https://psim.us/r/gen2randombattle-686166341?p2',
      'https://www.pokemonshowdown.com/replay/gen2randombattle-686166341',
    ]) expect([link, replayLogUrl(link)]).toEqual([link, gen2]);
    expect(replayLogUrl('https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2729017374')).toBe(vgc);
    expect(replayLogUrl('https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2729017374?p2')).toBe(vgc);
  });

  test('the ?p2 on a link is player 2\'s view', () => {
    expect(replayPerspective('https://replay.pokemonshowdown.com/gen2randombattle-686166341?p2')).toBe('p2');
    expect(replayPerspective('https://psim.us/r/gen2randombattle-686166341?p2#turn3')).toBe('p2');
    expect(replayPerspective('https://replay.pokemonshowdown.com/gen2randombattle-686166341?x=1&p2')).toBe('p2');
    expect(replayPerspective('https://replay.pokemonshowdown.com/gen2randombattle-686166341')).toBe('p1');
    expect(replayPerspective('https://replay.pokemonshowdown.com/gen8p2-686166341')).toBe('p1');
    expect(replayPerspective('https://replay.pokemonshowdown.com/gen2randombattle-686166341?p20')).toBe('p1');
  });

  test('follows Showdown short links and old replay addresses to the replay server', () => {
    expect(replayLogUrl('https://psim.us/r/gen2randombattle-686166341'))
      .toBe('https://replay.pokemonshowdown.com/gen2randombattle-686166341.log');
    expect(replayLogUrl('psim.us/r/gen9championsvgc2026regmd-2729017374/'))
      .toBe('https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2729017374.log');
    expect(replayLogUrl('https://pokemonshowdown.com/replay/gen3ou-2729004018'))
      .toBe('https://replay.pokemonshowdown.com/gen3ou-2729004018.log');
    expect(replayLogUrl('gen9championsvgc2026regmd-2729017374'))
      .toBe('https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2729017374.log');
  });

  test('is null for things that are not replay addresses', () => {
    expect(replayLogUrl('')).toBeNull();
    expect(replayLogUrl('https://replay.pokemonshowdown.com/')).toBeNull();
    expect(replayLogUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('buildReplay', () => {
  const replay = buildReplay(LOG);
  const types = replay.events.map(e => e.type);
  const texts = replay.events.filter(e => e.type === 'message').map(e => e.text);

  test('gives the scene the generation, format and both parties with nicknames and max HP', () => {
    expect(replay.state).toMatchObject({ generation: 6, type: 'trainer', format: 'single' });
    expect(replay.state.sides[0]).toMatchObject({ index: 0, name: 'kdarewolf' });
    expect(replay.state.sides[0].party.map(p => [p.name, p.species, p.maxHp, p.shiny]))
      .toEqual([['May Day Parade', 352, 324, true], ['Paramedic', 113, 704, false]]);
    expect(replay.state.sides[1].party.map(p => p.name)).toEqual(['AMagicalFox', 'Moustachio']);
  });

  test('with team preview the trays are the previewed team', () => {
    expect(replay.state.sides.map(sd => sd.teamSize)).toEqual([2, 2]);
  });

  test('without team preview, |teamsize| still fills the trays past the Pokémon that came out', () => {
    const noPreview = buildReplay(LOG.replace(/^\|(clearpoke|poke\|.*|teampreview)$\n/gm, '')
      .replace('|gen|6\n', '|gen|6\n|teamsize|p1|6\n|teamsize|p2|3\n'));
    expect(noPreview.state.sides.map(sd => [sd.party.length, sd.teamSize])).toEqual([[2, 6], [2, 3]]);
    const view = seedView(createView(), noPreview.state);
    expect(view.parties.map(p => p.length)).toEqual([6, 3]);
    expect(view.parties[1][2]).toMatchObject({ partyIndex: 2, seen: false, unrevealed: true });
  });

  test('starts the battle, then sends out each side', () => {
    expect(types.slice(0, 1)).toEqual(['battle:start']);
    const ins = replay.events.filter(e => e.type === 'switch:in').slice(0, 2);
    expect(ins.map(e => [e.battlerIndex, e.name, e.species, e.hp, e.maxHp]))
      .toEqual([[0, 'May Day Parade', 352, 324, 324], [1, 'AMagicalFox', 655, 292, 292]]);
    expect(texts.slice(0, 3)).toEqual(['Onox would like to battle!', 'Go! May Day Parade!', 'Onox sent out AMagicalFox!']);
  });

  test('turns a hit into move:use, move:hit and damage with the HP it took', () => {
    const hit = replay.events.find(e => e.type === 'move:hit' && e.moveId === 'suckerpunch');
    expect(hit).toMatchObject({ battlerIndex: 0, target: 1, crit: true, effectiveness: 2, moveType: 'DARK' });
    const damage = replay.events[replay.events.indexOf(hit) + 1];
    expect(damage).toMatchObject({ type: 'damage', battlerIndex: 1, amount: 213, hp: 0, cause: 'move', source: 0 });
    expect(texts).toEqual(expect.arrayContaining(['May Day Parade used SUCKER PUNCH!', 'A critical hit!',
      "It's super effective!", 'Foe AMagicalFox fainted!', 'Foe AMagicalFox flinched!']));
  });

  test('shows a Mega Evolution as a transform to the Mega sprite and lists it to preload', () => {
    expect(replay.events.find(e => e.type === 'transform')).toMatchObject({ battlerIndex: 1, species: 10037 });
    expect(replay.formSprites).toEqual([{ side: 1, species: 10037, shiny: true }]);
  });

  test('puts up and breaks a Substitute', () => {
    expect(replay.events.find(e => e.type === 'volatile:add')).toMatchObject({ battlerIndex: 1, tag: 'SUBSTITUTE' });
    const broke = types.indexOf('volatile:remove');
    expect(types.slice(broke - 2, broke)).toEqual(['substitute:damage', 'message']); // "It's super effective!"
    expect(texts).toContain("Foe Moustachio's SUBSTITUTE faded!");
  });

  test('withdraws on a switch, and reads item heals and stat boosts', () => {
    expect(texts).toEqual(expect.arrayContaining(['May Day Parade, come back!', 'Go! Paramedic!',
      "Foe Moustachio's LEFTOVERS restored its HP a little!", "Foe Moustachio's SP. ATK rose!"]));
    expect(replay.events.find(e => e.type === 'heal')).toMatchObject({ amount: 15, hp: 204, cause: 'item' });
    expect(replay.events.filter(e => e.type === 'stat:change').map(e => [e.stat, e.stage]))
      .toEqual([['spAttack', 1], ['spDefense', 1]]);
  });

  test('ends with the winner, and keeps turn numbers on the events', () => {
    expect(types.at(-1)).toBe('battle:end');
    expect(replay.result).toMatchObject({ outcome: 'win', winner: 'kdarewolf', turns: 4 });
    expect(texts.slice(-2)).toEqual(['Onox forfeited.', 'kdarewolf won the battle!']);
    expect(replay.events.find(e => e.type === 'transform').turn).toBe(3);
    expect(replay.unhandled).toEqual([]);
  });

  test('from p2\'s side the sides swap and the result is a loss', () => {
    const other = buildReplay(LOG, { perspective: 'p2' });
    expect(other.state.sides[0].name).toBe('Onox');
    expect(other.events.find(e => e.type === 'switch:in' && e.name === 'AMagicalFox').battlerIndex).toBe(0);
    expect(other.result.outcome).toBe('lose');
    expect(other.events.filter(e => e.type === 'message').map(e => e.text)).toContain('Foe May Day Parade used FAKE OUT!');
  });

  test('a log cut off before the end still ends', () => {
    const cut = buildReplay(LOG.slice(0, LOG.indexOf('|turn|2')));
    expect(cut.result.outcome).toBe('draw');
    expect(cut.events.at(-1).type).toBe('battle:end');
  });

  test('throws on text with no battle', () => {
    expect(() => buildReplay('hello')).toThrow(/No Pokémon/);
  });

  test('every event plays through the scene\'s view and steps', () => {
    const view = createView();
    for (const e of replay.events) {
      expect(() => stepsForEvent(e, view)).not.toThrow();
      applyEvent(view, e);
    }
    expect(view.battlers[1]).toMatchObject({ species: 10037, hp: 204 });
    expect(view.battlers[0]).toMatchObject({ name: 'Paramedic', hp: 704 });
  });
});

describe('buildReplay: Rest', () => {
  const rest = (before) => buildReplay(`
|player|p1|A|1|
|player|p2|B|2|
|gametype|singles
|gen|2
|start
|switch|p1a: Zapdos|Zapdos, L68|50/100${before}
|switch|p2a: Unown|Unown, L80|100/100
|turn|1
|move|p1a: Zapdos|Rest|p1a: Zapdos
${before ? '|-curestatus|p1a: Zapdos|par|[msg]\n' : ''}|-status|p1a: Zapdos|slp
|-heal|p1a: Zapdos|100/100 slp|[silent]
|-status|p1a: Zapdos|slp|[from] move: Rest
|win|B
`);
  const texts = r => r.events.filter(e => e.type === 'message').map(e => e.text);

  test('puts the user to sleep once and says what the engine says', () => {
    const r = rest('');
    expect(r.unhandled).toEqual([]);
    expect(r.events.filter(e => e.type === 'status:set').map(e => e.status)).toEqual(['SLEEP']);
    expect(texts(r)).toContain('Zapdos went to sleep!');
    expect(texts(r).some(t => t.includes('fell asleep'))).toBe(false);
    // RestAttr's order: sleep, the line, then the heal.
    const at = test => r.events.findIndex(test);
    const sleep = at(e => e.type === 'status:set');
    const line = at(e => e.type === 'message' && e.text === 'Zapdos went to sleep!');
    const heal = at(e => e.type === 'heal');
    expect(sleep).toBeLessThan(line);
    expect(line).toBeLessThan(heal);
  });

  test('says it slept and became healthy when Rest cured a status', () => {
    expect(texts(rest(' par'))).toContain('Zapdos slept and became healthy!');
  });

  test('a silent heal keeps its amount, as the engine\'s does: the number shows, the message doesn\'t', () => {
    const heal = rest('').events.find(e => e.type === 'heal');
    expect(heal).toMatchObject({ amount: 50, hp: 100 });
  });
});

describe('buildReplay: lines the engine words its own way', () => {
  const play = (gen, lines) => buildReplay(`
|player|p1|A|1|
|player|p2|B|2|
|gametype|singles
|gen|${gen}
|start
|switch|p1a: Tyranitar|Tyranitar, L100|50/100
|switch|p2a: Blissey|Blissey, L100|40/100 par
|turn|1
${lines.trim()}
|win|B
`);
  const texts = r => r.events.filter(e => e.type === 'message').map(e => e.text);

  test('Wish names the Pokémon that made the wish', () => {
    const r = play(4, `
|-heal|p1a: Tyranitar|100/100|[from] move: Wish|[wisher] Jirachi
|-heal|p2a: Blissey|90/100|[from] move: Wish|[wisher] Jirachi`);
    expect(r.unhandled).toEqual([]);
    expect(texts(r)).toEqual(expect.arrayContaining(["Jirachi's WISH came true!", "Foe Jirachi's WISH came true!"]));
  });

  test('a Taunt block names the move', () => {
    expect(texts(play(4, '|cant|p1a: Tyranitar|move: Taunt|Stealth Rock'))).toContain("Tyranitar can't use STEALTH ROCK after the TAUNT!");
  });

  test('Aromatherapy and Heal Bell each have their own line', () => {
    expect(texts(play(3, '|move|p2a: Blissey|Aromatherapy|p2a: Blissey\n|-cureteam|p2a: Blissey|[from] move: Aromatherapy')))
      .toContain('A soothing aroma wafted through the area!');
    expect(texts(play(3, '|move|p2a: Blissey|Heal Bell|p2a: Blissey\n|-cureteam|p2a: Blissey'))).toContain('A bell chimed!');
  });

  test('Grassy Terrain heals as a field, not as an ability', () => {
    const r = play(9, '|-heal|p1a: Tyranitar|56/100|[from] Grassy Terrain');
    expect(texts(r)).toContain("Tyranitar's HP was restored.");
    expect(r.events.filter(e => e.type === 'ability:show')).toEqual([]);
  });

  test('a terrain set by an ability shows the ability', () => {
    const r = play(9, '|-fieldstart|move: Grassy Terrain|[from] ability: Grassy Surge|[of] p1a: Tyranitar');
    expect(r.unhandled).toEqual([]);
    expect(r.events.filter(e => e.type === 'ability:show')).toEqual([expect.objectContaining({ battlerIndex: 0, ability: 'GRASSY_SURGE' })]);
    expect(texts(r)).toContain('Grass grew to cover the battlefield!');
  });

  test('Roar drags the next one out without calling the first back', () => {
    const r = play(3, `
|move|p2a: Blissey|Roar|p1a: Tyranitar
|drag|p1a: Dugtrio|Dugtrio, L100|100/100`);
    expect(r.unhandled).toEqual([]);
    expect(texts(r)).toContain('Dugtrio was dragged out!');
    expect(texts(r).some(t => t.includes('come back'))).toBe(false);
    expect(r.events.find(e => e.type === 'switch:out')).toMatchObject({ forced: true });
  });

  test('Terastallizing changes the types for the battle, and says so', () => {
    const r = play(9, `
|-terastallize|p2a: Blissey|Fairy
|switch|p2a: Dugtrio|Dugtrio, L100|100/100
|switch|p2a: Blissey|Blissey, L100, tera:Fairy|40/100`);
    expect(r.unhandled).toEqual([]);
    expect(r.events.find(e => e.type === 'tera:activate')).toEqual(expect.objectContaining({ battlerIndex: 1, teraType: 'FAIRY', types: ['FAIRY'] }));
    expect(texts(r)).toContain('Foe Blissey has Terastallized into the FAIRY type!');
    expect(r.events.filter(e => e.type === 'switch:in').at(-1)).toMatchObject({ teraType: 'FAIRY', types: ['FAIRY'] });
  });

  test('Stellar Terastallization keeps the types', () => {
    const r = play(9, '|-terastallize|p1a: Tyranitar|Stellar');
    expect(r.events.find(e => e.type === 'tera:activate')).toEqual(expect.objectContaining({ teraType: 'STELLAR', types: ['ROCK', 'DARK'] }));
  });

  test('Z-Power has its own lines', () => {
    const r = play(7, `
|-zpower|p1a: Tyranitar
|move|p1a: Tyranitar|Continental Crush|p2a: Blissey|[zeffect]
|-zbroken|p2a: Blissey`);
    expect(r.unhandled).toEqual([]);
    expect(texts(r)).toEqual(expect.arrayContaining([
      'Tyranitar surrounded itself with its Z-Power!', "Foe Blissey couldn't fully protect itself and got hurt!"]));
  });

  test('a Mega Evolution says its stone is reacting first', () => {
    const r = play(6, '|detailschange|p1a: Tyranitar|Tyranitar-Mega, L100\n|-mega|p1a: Tyranitar|Tyranitar|Tyranitarite');
    expect(texts(r)).toEqual(expect.arrayContaining([
      "Tyranitar's TYRANITARITE is reacting to the Key Stone!", 'Tyranitar has Mega Evolved into Mega TYRANITAR!']));
  });
});

describe('createReplayDriver', () => {
  test('hands over the whole battle at once and ends', () => {
    const replay = buildReplay(LOG);
    const driver = createReplayDriver(replay);
    expect(driver.getState()).toEqual(replay.state);
    const out = driver.start();
    expect(out.events).toHaveLength(replay.events.length);
    expect(out.request).toEqual({ kind: 'end', result: replay.result });
    expect(() => driver.submit({})).toThrow();
  });
});

// ─── Saved logs ─────────────────────────────────────────────────────────────
// ../other/showdown/*.log, replay logs saved as test cases (outside this repo; skipped without it): each one must
// translate fully, play through the view, and have every sprite it shows in public/pokemon.

const LOG_DIR = path.resolve(__dirname, '../../../../other/showdown');
const PUBLIC = path.resolve(__dirname, '../../../public');
const bundled = fs.existsSync(LOG_DIR) ? fs.readdirSync(LOG_DIR).filter(f => f.endsWith('.log')).sort() : [];

(bundled.length ? describe : describe.skip)('saved Showdown logs', () => {
  test.each(bundled.length ? bundled : ['none'])('%s plays with every line used and every front sprite there', (file) => {
    const replay = buildReplay(fs.readFileSync(path.join(LOG_DIR, file), 'utf8'));
    expect(replay.unhandled).toEqual([]);
    expect(replay.result).toBeTruthy();
    const view = createView();
    for (const e of replay.events) {
      stepsForEvent(e, view);
      applyEvent(view, e);
    }
    const sprites = new Set();
    for (const side of replay.state.sides) {
      for (const p of side.party) sprites.add(`${p.species}|${p.shiny}`);
    }
    for (const e of replay.events) {
      if (e.type === 'switch:in') sprites.add(`${e.species}|${e.shiny}`);
    }
    for (const f of replay.formSprites) sprites.add(`${f.species}|${f.shiny}`);
    // The front sprite must be there; a missing back sprite (Gen 9) shows the front (BattleFieldView.textureFor).
    const missing = [...sprites].filter((s) => {
      const [species, shiny] = s.split('|');
      return !fs.existsSync(path.join(PUBLIC, 'pokemon', 'front', shiny === 'true' ? 'shiny' : '', `${species}.png`));
    });
    expect(missing).toEqual([]);
  });
});
