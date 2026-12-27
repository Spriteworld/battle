/**
 * @jest-environment jsdom
 */
import HarnessApp, { STORAGE_KEY, PHASER_CONFIG_KEY, configFromSetup, setupFromConfig, damageNote, bossBars, spriteFromSetup } from './HarnessApp.js';
import { CATEGORIES, presetById } from './presets.js';
import { viewOf } from '../../engine/field/BattlerView.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

let root;
let storage;
const $ = id => root.querySelector(`[data-testid="${id}"]`);
const $$ = sel => [...root.querySelectorAll(sel)];
// The command menu opens one screen at a time; a click on a move, bag or party button opens
// its screen from the action menu first (FIGHT, BAG or POKéMON), as a player would.
const MENU_FOR = [[/^move-/, 'menu-fight'], [/^(ball|item)-/, 'menu-bag'], [/^switch-/, 'menu-pokemon']];
const click = id => {
  let el = $(id);
  const menu = MENU_FOR.find(([re]) => re.test(id))?.[1];
  if (!el && menu && $(menu)) {
    $(menu).click();
    el = $(id);
  }
  if (!el) throw new Error(`no element [data-testid="${id}"]`);
  el.click();
};
const type = (id, value) => {
  const el = $(id);
  el.value = value;
  el.dispatchEvent(new Event('input'));
};
const select = (id, value) => {
  const el = $(id);
  el.value = value;
  el.dispatchEvent(new Event('change'));
};
const messages = () => $$('[data-testid="messages"] li:not(.hx-turn):not(.hx-note)').map(li => li.textContent);
const notes = () => $$('[data-testid="damage-note"]').map(li => li.textContent);

function mount(opts = {}) {
  return new HarnessApp(root, { storage, ...opts }).mount();
}

/** Set up a battle through the form and start it. */
function startWith({ player, enemy, ...rest }) {
  const app = mount();
  for (const [k, v] of Object.entries(rest)) {
    if (k === 'seed') type('seed', v);
    else select(k, String(v));
  }
  type('player-party', player);
  type('enemy-party', enemy);
  click('start');
  return app;
}

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root');
  storage = new MemoryStorage();
});

// ─── Setup ──────────────────────────────────────────────────────────────────

describe('HarnessApp setup', () => {
  test('shows the setup form filled from the first preset', () => {
    mount();
    expect($('setup')).not.toBeNull();
    expect($('player-party').value).toBe(presetById('wild-gen3').player);
    expect($('generation').value).toBe('3');
  });

  test('choosing a preset fills the form', () => {
    mount();
    select('preset', 'double-gen3');
    expect($('format').value).toBe('double');
    expect($('type').value).toBe('trainer');
    expect($('enemy-name').value).toBe('GRUNT');
  });

  test('the trainer sprite field offers the sprite names, previews the choice and sets enemy.sprite', () => {
    mount({ trainerSprites: ['brock', 'youngster'], basePath: '/assets' });
    select('preset', 'trainer-gen3');
    expect($('enemy-sprite').value).toBe('youngster');
    expect($$('#hx-trainer-sprites option').map(o => o.value)).toEqual(['brock', 'youngster']);
    expect($('enemy-sprite-preview').getAttribute('src')).toBe('/assets/characters/trainer/youngster.png');
    type('enemy-sprite', 'brock');
    expect($('enemy-sprite-preview').getAttribute('src')).toBe('/assets/characters/trainer/brock.png');
    type('enemy-sprite', '');
    expect($('enemy-sprite-preview').hidden).toBe(true);
  });

  test('enemySprite: a name becomes a characters/trainer path, a path stays, and it round-trips', () => {
    expect(spriteFromSetup('brock')).toBe('characters/trainer/brock.png');
    expect(spriteFromSetup('/sprites/x.png')).toBe('/sprites/x.png');
    const config = configFromSetup({ ...presetById('trainer-gen3'), enemySprite: 'brock' });
    expect(config.enemy.sprite).toBe('characters/trainer/brock.png');
    expect(setupFromConfig(config).enemySprite).toBe('brock');
    expect(configFromSetup({ ...presetById('trainer-gen3'), enemySprite: '' }).enemy.sprite).toBeUndefined();
  });

  test('the preset menu is grouped by category and shows the preset description', () => {
    mount();
    const groups = $$('[data-testid="preset"] optgroup').map(g => g.label);
    expect(groups).toEqual(CATEGORIES.map(c => c.name));
    expect($('preset-description')).toBeNull(); // wild-gen3 has none
    select('preset', 'status-paralysis');
    expect($('preset-description').textContent).toMatch(/Thunder Wave/);
  });

  test('a weather preset fills the weather and the battle starts in it', () => {
    mount();
    select('preset', 'weather-hail');
    expect($('weather').value).toBe('HAIL');
    click('start');
    expect($('field-info').textContent).toContain('HAIL');
  });

  test('weather can be set by hand; a generation without it is an error', () => {
    mount();
    select('weather', 'SANDSTORM');
    click('start');
    expect($('field-info').textContent).toContain('SANDSTORM');
    click('new-battle');
    select('preset', 'wild-gen1');
    select('weather', 'RAIN');
    click('start');
    expect($('error').textContent).toMatch(/Gen 1 has no rain/);
    expect($('setup')).not.toBeNull();
  });

  test('team text that does not parse shows an error and stays on setup', () => {
    mount();
    type('player-party', 'Pikachu\nLevel: ten\n- Thunder Shock');
    click('start');
    expect($('error').textContent).toMatch(/Line 2: expected a number/);
    expect($('setup')).not.toBeNull();
  });

  test('an engine config error is shown too', () => {
    mount({ preset: 'horde-gen3' });
    select('type', 'trainer');
    click('start');
    expect($('error').textContent).toMatch("A horde battle can't be a trainer battle");
  });

  test('the harness allows every format in any generation (its ruleset is TEST_RULESET)', () => {
    const team = 'Pikachu\n- Tackle\n\nPidgey\n- Tackle';
    expect(configFromSetup({ generation: 1, format: 'double', type: 'wild', seed: 1, player: team, enemy: team }).ruleset)
      .toEqual({ formats: expect.arrayContaining(['single', 'double', 'triple', 'horde', 'boss', 'raid', 'sextuple']) });
  });

  test('configFromSetup and setupFromConfig are inverses for preset setups', () => {
    const p = presetById('trainer-gen3');
    expect(configFromSetup(setupFromConfig(configFromSetup(p)))).toEqual(configFromSetup(p));
  });
});

// ─── Battle ─────────────────────────────────────────────────────────────────

describe('HarnessApp battle', () => {
  const singles = {
    generation: 3, type: 'wild', seed: 1,
    player: 'Bulbasaur\nLevel: 20\n- Tackle\n- Growl',
    enemy: 'Pidgey\nLevel: 12\n- Tackle',
  };

  test('starting shows both battlers, the intro text and the move buttons', () => {
    mount();
    click('start');
    expect($('battler-0').textContent).toMatch(/TREECKO.*Lv7/);
    expect($('battler-1').textContent).toMatch(/POOCHYENA/);
    expect(messages()).toContain('Wild POOCHYENA appeared!');
    expect($('request').dataset.kind).toBe('commands');
    expect($('prompt').textContent).toBe('What will TREECKO do?');
    expect(['menu-fight', 'menu-bag', 'menu-pokemon', 'run'].map(id => $(id).textContent)).toEqual(['FIGHT', 'BAG', 'POKéMON', 'RUN']);
    click('menu-fight');
    expect($('move-0-0').textContent).toMatch(/pound/i);
    expect($('meta').textContent).toMatch(/Gen 3 · single · wild · seed 2024 · turn 1/);
  });

  test('clicking a move plays the turn and updates HP', () => {
    startWith(singles);
    const hpBefore = $('hp-1').textContent;
    click('force-hit');
    click('force-noCrit');
    click('move-0-0');
    expect(messages()).toContain('BULBASAUR used TACKLE!');
    expect($('hp-1').textContent).not.toBe(hpBefore);
    expect($('meta').textContent).toMatch(/turn 2/);
  });

  test('a forced miss shows up as pending and then misses', () => {
    startWith(singles);
    click('force-miss');
    expect($('pending-forces').textContent).toBe('accuracy: 65535');
    click('move-0-0');
    expect(messages()).toContain("BULBASAUR's attack missed!");
    expect($('pending-forces').textContent).toBe('Nothing forced.');
  });

  test('custom forcing takes a label and values; Clear drops them', () => {
    startWith(singles);
    type('force-label', 'crit');
    type('force-values', '0, 0');
    click('force-custom');
    expect($('pending-forces').textContent).toBe('crit: 0, 0');
    click('clear-forces');
    expect($('pending-forces').textContent).toBe('Nothing forced.');
  });

  test('custom forcing without a value shows an error', () => {
    startWith(singles);
    type('force-label', 'crit');
    click('force-custom');
    expect($('error').textContent).toMatch(/integer values/);
  });

  test('stat changes and stages are shown on the card', () => {
    startWith(singles);
    click('force-hit');
    click('move-0-1');
    expect($('stages-1').textContent).toBe('attack -1');
  });

  test('undo goes back a turn', () => {
    startWith(singles);
    expect($('undo').disabled).toBe(true);
    click('move-0-1');
    expect($('meta').textContent).toMatch(/turn 2/);
    click('undo');
    expect($('meta').textContent).toMatch(/turn 1/);
    expect($('stages-1')).toBeNull();
  });

  test('running ends a wild battle', () => {
    startWith(singles);
    click('force-escape');
    click('run');
    expect($('request').dataset.kind).toBe('end');
    expect($('outcome').textContent).toMatch(/run/);
  });

  test('the default bag offers balls; a caught Pokémon shows in the result', () => {
    startWith(singles);
    click('menu-bag');
    expect($('ball-0-poke_ball').textContent).toBe('Poké Ball ×10');
    expect($('ball-0-master_ball').textContent).toBe('Master Ball ×1');
    click('force-noCatch');
    click('ball-0-poke_ball');
    expect(messages()).toContain('Oh, no! The POKéMON broke free!');
    click('menu-bag');
    expect($('ball-0-poke_ball').textContent).toBe('Poké Ball ×9');
    click('ball-0-master_ball');
    expect($('outcome').textContent).toMatch(/caught/);
    expect($('caught').textContent).toMatch(/^Caught: PIDGEY L\d+ in a Master Ball$/);
  });

  test('the Bag field sets the player bag ("" = empty)', () => {
    const app = mount();
    type('bag', 'great_ball: 2');
    type('player-party', singles.player);
    type('enemy-party', singles.enemy);
    click('start');
    click('menu-bag');
    expect($('ball-0-great_ball').textContent).toBe('Great Ball ×2');
    expect($('ball-0-poke_ball')).toBeNull();
    expect(app.session.config.player.bag).toEqual({ great_ball: 2 });
    expect(configFromSetup({ ...app.setup, bag: '' }).player.bag).toBeUndefined();
    expect(() => configFromSetup({ ...app.setup, bag: 'potion' })).toThrow(/item: count/);
  });

  test('Dex caught turns on critical captures; a critical throw gets a note', () => {
    const app = mount();
    type('dex-caught', '601');
    select('catching-charm', '1');
    type('player-party', singles.player);
    type('enemy-party', singles.enemy);
    click('start');
    expect(app.session.config.player).toMatchObject({ caughtCount: 601, catchingCharm: true });
    click('force-criticalCatch');
    click('force-catch');
    click('ball-0-poke_ball');
    expect(notes()).toContain('↳ Critical capture! (one shake check)');
    expect($('outcome').textContent).toMatch(/caught/);
    expect(setupFromConfig(app.session.config)).toMatchObject({ dexCaught: '601', catchingCharm: '1' });
    expect(() => configFromSetup({ ...app.setup, dexCaught: 'lots' })).toThrow(/whole number/);
  });

  test('Safari Zone: the Safari balls field, its four commands and a ball that catches', () => {
    const app = mount({ preset: 'safari-gen3' });
    click('start');
    expect(app.session.config.safari).toMatchObject({ balls: 30 });
    expect(setupFromConfig(app.session.config).safari).toBe('30');
    expect($('request').dataset.kind).toBe('safari');
    click('safari-rock');
    expect($('safari-balls').textContent).toMatch(/left: 30/);
    click('force-catch');
    click('safari-ball');
    expect($('outcome').textContent).toMatch(/caught/);
    expect(app.session.request.result.safariBalls).toBe(29);
  });

  test('Passives: everyone turns on options.extras.passives; Passive: lines set one', () => {
    const app = mount();
    select('passives', '1');
    type('player-party', 'Mew\nLevel: 30\nAbility: Synchronize\nPassive: Intimidate\n- Splash');
    type('enemy-party', singles.enemy);
    click('start');
    expect(app.session.config.options).toEqual({ extras: { passives: true } });
    expect(app.session.battle.field.sides[0].party[0].passive).toBe('INTIMIDATE');
    expect(setupFromConfig(app.session.config)).toMatchObject({ passives: '1' });
    expect(configFromSetup({ ...app.setup, passives: '' }).options).toBeUndefined();
  });

  test('Catch EXP: on turns on the catchExp battle feature', () => {
    const app = mount();
    select('catch-exp', '1');
    type('player-party', singles.player);
    type('enemy-party', singles.enemy);
    click('start');
    expect(app.session.config.features).toEqual({ catchExp: true });
    expect(setupFromConfig(app.session.config)).toMatchObject({ catchExp: '1' });
  });

  test('Tera: Gen 9 offers a Terastallize toggle on FIGHT; on, the move Terastallizes first, once a battle', () => {
    const app = startWith({
      ...singles, generation: 9, type: 'trainer',
      player: 'Charmander\nLevel: 20\nTera Type: Grass\n- Scratch\n- Growl',
      enemy: 'Pidgey\nLevel: 20\n- Tackle\n\nRattata\nLevel: 20\n- Tackle',
    });
    expect(app.session.request.slots[0].canTerastallize).toBe('GRASS');
    click('menu-fight');
    expect($('tera-toggle').textContent).toBe('✧ Terastallize ▸ GRASS');
    click('tera-toggle');
    expect($('tera-toggle').getAttribute('aria-pressed')).toBe('true');
    click('move-0-0');
    const log = messages();
    expect(log).toContain('CHARMANDER has Terastallized into the GRASS type!');
    expect(log.indexOf('CHARMANDER has Terastallized into the GRASS type!')).toBeLessThan(log.indexOf('CHARMANDER used SCRATCH!'));
    expect($('tera-0').textContent).toBe('TERA GRASS');
    expect($('battler-0').textContent).toMatch(/GRASS/);
    click('menu-fight');
    expect($('tera-toggle')).toBeNull();
  });

  test('Tera: off before Gen 9; the Tera setting turns the battle feature on or off', () => {
    const app = startWith(singles);
    click('menu-fight');
    expect($('tera-toggle')).toBeNull();
    const fresh = () => { root.innerHTML = ''; storage = new MemoryStorage(); }; // no autosaved battle
    fresh();
    const on = startWith({ ...singles, tera: '1' });
    expect(on.session.config.features).toEqual({ terastallization: true });
    expect(setupFromConfig(on.session.config)).toMatchObject({ tera: '1' });
    click('menu-fight');
    expect($('tera-toggle').textContent).toMatch(/GRASS/); // Bulbasaur: its first type
    fresh();
    const off = startWith({ ...singles, generation: 9, tera: '0' });
    expect(off.session.request.slots[0].canTerastallize).toBeUndefined();
    expect(setupFromConfig(off.session.config)).toMatchObject({ tera: '0' });
    expect(app.session.config.features).toBeUndefined();
  });

  test('Tera: in a double one Pokémon a trainer; the toggle carries through the target screen', () => {
    mount();
    select('preset', 'double-gen3');
    select('tera', '1');
    click('start');
    click('menu-fight');
    click('tera-toggle');
    click('move-0-0'); // Blaze Kick: pick a target
    click('target-3');
    expect($('chosen-0').textContent).toMatch(/\(Terastallize ▸ FIRE\)$/);
    click('menu-fight');
    expect($('tera-toggle')).toBeNull();
    click('move-1-1');
    expect(messages()).toContain('BLAZIKEN has Terastallized into the FIRE type!');
  });

  test('winning shows the result', () => {
    startWith({ ...singles, enemy: 'Pidgey\nLevel: 2\nHP: 1\n- Tackle' });
    click('force-hit');
    click('move-0-0');
    expect($('outcome').textContent).toMatch(/win after 1 turn/);
    expect($('move-0-0')).toBeNull();
  });

  test('a level-up move with four known asks which to forget; HMs stay', () => {
    startWith({ ...singles, player: 'Bulbasaur\nLevel: 3\n- Tackle\n- Splash\n- Cut\n- Ember', enemy: 'Snorlax\nLevel: 30\nHP: 1\n- Splash' });
    click('force-hit');
    click('move-0-0');
    expect($('request').dataset.kind).toBe('learnMove');
    expect($('learn-move').textContent).toMatch(/BULBASAUR wants to learn GROWL/);
    expect($('forget-2').disabled).toBe(true);
    click('forget-1');
    expect(messages()).toContain('BULBASAUR forgot SPLASH.');
    for (let i = 0; i < 10 && $('forget-none'); i++) click('forget-none');
    expect($('outcome').textContent).toMatch(/win/);
    expect($('exp-gained').textContent).toMatch(/BULBASAUR \+\d+/);
  });

  test('switching from the command menu', () => {
    startWith({ ...singles, type: 'trainer', player: 'Bulbasaur\nLevel: 20\n- Tackle\n\nCharmander\nLevel: 20\n- Scratch' });
    click('switch-0-1');
    expect(messages()).toContain('Go! CHARMANDER!');
    expect($('battler-0').textContent).toMatch(/CHARMANDER/);
    expect($('bench-0').textContent).toMatch(/BULBASAUR/);
  });

  test('a faint asks for a replacement', () => {
    startWith({ generation: 3, type: 'trainer', seed: 1, player: 'Bulbasaur\nLevel: 5\nHP: 1\n- Splash\n\nCharmander\nLevel: 20\n- Scratch', enemy: 'Pidgey\nLevel: 30\n- Tackle' });
    click('force-hit');
    click('move-0-0');
    expect($('request').dataset.kind).toBe('switch');
    click('replace-0-1');
    expect($('request').dataset.kind).toBe('commands');
    expect($('battler-0').textContent).toMatch(/CHARMANDER/);
  });

  test('doubles: one Pokémon at a time, a target each, submitted once both chose', () => {
    mount();
    select('preset', 'double-gen3');
    click('start');
    expect($('slot-0')).not.toBeNull();
    expect($('slot-1')).toBeNull();
    click('move-0-0'); // Blaze Kick: pick a target
    expect($('target-1').textContent).toMatch(/MIGHTYENA/);
    expect($('target-2').textContent).toMatch(/GARDEVOIR \(ally\)/);
    click('target-3');
    expect($('slot-0')).toBeNull();
    expect($('prompt').textContent).toBe('What will GARDEVOIR do?');
    expect($('chosen-0').textContent).toMatch(/BLAZIKEN: blaze kick → LINOONE/i);
    expect($('meta').textContent).toMatch(/turn 1/);
    click('move-1-1'); // Calm Mind: no target
    expect($('meta').textContent).toMatch(/turn 2/);
    expect(messages()).toContain('BLAZIKEN used BLAZE KICK!');
  });

  test('doubles: Back on the action menu takes back the previous choice', () => {
    mount();
    select('preset', 'double-gen3');
    click('start');
    expect($('back')).toBeNull();
    click('move-0-2');
    expect($('back').textContent).toBe('Back to BLAZIKEN');
    click('back');
    expect($('chosen-0')).toBeNull();
    expect($('prompt').textContent).toBe('What will BLAZIKEN do?');
  });

  test('the event filter narrows the event list', () => {
    startWith(singles);
    click('move-0-0');
    select('event-filter', 'move:use');
    const items = $$('[data-testid="events"] li');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every(li => li.dataset.type === 'move:use')).toBe(true);
  });
});

// ─── Replays ────────────────────────────────────────────────────────────────

describe('HarnessApp shiny', () => {
  const shinySetup = {
    generation: 3, type: 'wild', seed: 1,
    player: 'Bulbasaur\nShiny: Yes\nLevel: 20\n- Tackle\n\nCharmander\nLevel: 20\n- Scratch\n\nSquirtle\nShiny: Yes\nLevel: 20\n- Tackle',
    enemy: 'Pidgey\nShiny: Yes\nLevel: 12\n- Tackle',
  };
  const src = id => $(id).getAttribute('src');

  test('Shiny: Yes sets spec.shiny, and the setup round-trips', () => {
    const config = configFromSetup({ ...shinySetup, format: 'single' });
    expect(config.player.party.map(p => !!p.shiny)).toEqual([true, false, true]);
    expect(config.enemy.party[0].shiny).toBe(true);
    const back = setupFromConfig(config);
    expect(back.player.match(/Shiny: Yes/g)).toHaveLength(2);
    expect(back.enemy).toMatch(/Shiny: Yes/);
    expect(configFromSetup(back).player.party.map(p => !!p.shiny)).toEqual([true, false, true]);
  });

  test('the battle state and the cards show shiny: a star and the shiny back / front sprites', () => {
    const app = startWith(shinySetup);
    expect(app.session.state.sides.map(s => s.party.map(p => p.shiny))).toEqual([[true, false, true], [true]]);
    expect($('shiny-0').textContent).toBe('★');
    expect($('shiny-1').textContent).toBe('★');
    expect(src('sprite-0')).toMatch(/pokemon\/back\/shiny\/1\.png$/);
    expect(src('sprite-1')).toMatch(/pokemon\/front\/shiny\/16\.png$/);
  });

  test('a plain Pokémon has no star and plain sprites', () => {
    startWith({ ...shinySetup, player: 'Charmander\nLevel: 20\n- Scratch', enemy: 'Pidgey\nLevel: 12\n- Tackle' });
    expect($('shiny-0')).toBeNull();
    expect($('shiny-1')).toBeNull();
    expect(src('sprite-0')).toMatch(/pokemon\/back\/4\.png$/);
    expect(src('sprite-1')).toMatch(/pokemon\/front\/16\.png$/);
  });

  test('the party screen shows shiny icons (and a star) for the shiny Pokémon only', () => {
    startWith(shinySetup);
    click('menu-pokemon');
    expect([0, 1, 2].map(i => src(`party-icon-${i}`).replace(/^.*?pokemon\//, 'pokemon/'))).toEqual([
      'pokemon/icons/shiny/1.png', 'pokemon/icons/4.png', 'pokemon/icons/shiny/7.png',
    ]);
    expect($('switch-0-2').textContent).toMatch(/SQUIRTLE.*★/);
    expect($('switch-0-1').textContent).not.toMatch(/★/);
  });

  test('switching swaps the card to the new Pokémon\'s shiny state', () => {
    startWith(shinySetup);
    click('switch-0-1');
    expect($('shiny-0')).toBeNull();
    expect(src('sprite-0')).toMatch(/pokemon\/back\/4\.png$/);
    click('switch-0-2');
    expect($('shiny-0').textContent).toBe('★');
    expect(src('sprite-0')).toMatch(/pokemon\/back\/shiny\/7\.png$/);
    click('menu-pokemon');
    expect(src('party-icon-2')).toMatch(/icons\/shiny\/7\.png$/);
  });

  test('a caught shiny stays shiny and the result marks it', () => {
    const app = startWith(shinySetup);
    click('ball-0-master_ball');
    expect($('outcome').textContent).toMatch(/caught/);
    expect(app.session.request.result.catches[0].spec.shiny).toBe(true);
    expect($('caught').textContent).toMatch(/^Caught: PIDGEY ★ L12 in a Master Ball$/);
  });

  test('the shiny-gen3 preset: shiny lead and wild Gyarados, a plain Torchic between two shiny icons', () => {
    mount();
    select('preset', 'shiny-gen3');
    click('start');
    expect($('shiny-0')).not.toBeNull();
    expect(src('sprite-1')).toMatch(/front\/shiny\/130\.png$/);
    click('menu-pokemon');
    expect([0, 1, 2].map(i => /\/shiny\//.test(src(`party-icon-${i}`)))).toEqual([true, false, true]);
  });
});

describe('HarnessApp command menu', () => {
  const team = 'Bulbasaur\nLevel: 20\nHP: 20\n- Tackle\n- Growl\n\nCharmander\nLevel: 20\nHP: 10\n- Scratch\n\nSquirtle\nLevel: 20\nHP: 0\n- Bubble';
  const withBag = (bag, o = {}) => {
    const app = mount();
    if (o.type) select('type', o.type);
    type('bag', bag);
    type('player-party', o.player ?? team);
    type('enemy-party', 'Pidgey\nLevel: 12\n- Tackle');
    click('start');
    return app;
  };

  test('Back steps out of the move list and the target screen', () => {
    mount();
    select('preset', 'double-gen3');
    click('start');
    click('menu-fight');
    expect($('slot-0').dataset.view).toBe('fight');
    click('back');
    expect($('prompt')).not.toBeNull();
    click('move-0-0');
    expect($('targets-foes')).not.toBeNull();
    click('back');
    expect($('slot-0').dataset.view).toBe('fight');
  });

  test('the party screen shows every Pokémon; only benched, standing ones can be picked', () => {
    withBag('', { type: 'trainer' });
    click('menu-pokemon');
    expect($('prompt')).toBeNull();
    expect($('party-0').disabled).toBe(true);
    expect($('party-0').textContent).toMatch(/BULBASAUR Lv20.*· in battle/);
    expect($('party-2').textContent).toMatch(/SQUIRTLE.*0\/\d+ · fainted/);
    expect($('switch-0-1').disabled).toBe(false);
    click('switch-0-1');
    expect(messages()).toContain('Go! CHARMANDER!');
  });

  test('a trainer battle greys out RUN', () => {
    withBag('', { type: 'trainer' });
    expect($('run').disabled).toBe(true);
  });

  test('the bag sorts items into pockets; a Potion asks which Pokémon', () => {
    withBag('poke_ball: 1, potion: 2');
    click('menu-bag');
    expect($$('.hx-pocket .hx-row-label').map(el => el.textContent)).toEqual(['Poké Balls', 'Medicine']);
    click('item-0-potion');
    click('itemtarget-1');
    expect(messages().some(m => /CHARMANDER.*(HP was restored|restored)/i.test(m))).toBe(true);
    click('menu-bag');
    expect($('item-0-potion').textContent).toBe('Potion ×1');
  });

  test('an Ether asks for the Pokémon, then the move', () => {
    withBag('ether: 1', { player: 'Bulbasaur\nLevel: 20\n- Tackle\n- Growl' });
    click('menu-bag');
    click('item-0-ether');
    click('itemtarget-0');
    expect($('itemmove-1').textContent).toMatch(/growl/i);
    click('back');
    expect($('itemtarget-0')).not.toBeNull();
  });
});

describe('HarnessApp target picker', () => {
  test('foes and the player\'s own side are on separate rows; a triple\'s edge reaches only its neighbours', () => {
    mount({ preset: 'triple-gen3' });
    click('start');
    click('move-0-0');
    const ids = row => [...$(row).querySelectorAll('button')].map(b => b.dataset.testid);
    expect(ids('targets-foes')).toEqual(['target-3', 'target-5']);
    expect(ids('targets-allies')).toEqual(['target-2']);
  });

  test('a triple\'s edge slot offers SHIFT; the centre doesn\'t', () => {
    mount({ preset: 'triple-gen3' });
    click('start');
    expect($('menu-shift')).not.toBeNull();
    click('menu-shift');
    expect($('menu-shift')).toBeNull(); // slot 1, the centre
  });

  test('a move that only reaches foes shows no row for the player\'s side', () => {
    mount({ preset: 'horde-gen3' });
    click('start');
    click('move-0-1');
    expect($('targets-foes')).not.toBeNull();
    expect($('targets-allies')).toBeNull();
  });
});

describe('HarnessApp damage notes', () => {
  test('each hit gets a line naming the Pokémon, its position, the damage and the HP left', () => {
    const app = mount();
    click('start');
    app.session.force('accuracy', 0, 0);
    click('move-0-0');
    const damage = app.session.events.filter(e => e.type === 'damage');
    expect(damage.length).toBeGreaterThan(0);
    expect(notes()).toHaveLength(damage.length);
    const first = damage[0];
    const name = app.session.events.find(e => e.type === 'switch:in' && e.battlerIndex === first.battlerIndex).name.toUpperCase();
    expect(notes()[0]).toBe(`↳ ${name} (${first.side === 0 ? 'player' : 'enemy'} slot ${first.slot}): ${first.amount} damage, ${first.hp}/${first.maxHp} HP left`);
    // The note follows the message that caused it.
    const items = $$('[data-testid="messages"] li').map(li => li.textContent);
    expect(items.indexOf(notes()[0])).toBeGreaterThan(items.findIndex(t => / used /.test(t)));
  });

  test('damageNote: causes, substitutes, other events', () => {
    const names = new Map([[3, 'Zigzagoon']]);
    expect(damageNote({ type: 'damage', battlerIndex: 3, side: 1, slot: 1, amount: 5, hp: 20, maxHp: 40, cause: 'poison' }, names))
      .toBe('↳ ZIGZAGOON (enemy slot 1): 5 damage from poison, 20/40 HP left');
    expect(damageNote({ type: 'substitute:damage', battlerIndex: 3, side: 1, slot: 1, amount: 7, hp: 3 }, names))
      .toBe("↳ ZIGZAGOON's SUBSTITUTE (enemy slot 1): 7 damage, 3 HP left");
    expect(damageNote({ type: 'heal', battlerIndex: 3 }, names)).toBeNull();
    expect(damageNote({ type: 'boss:segment-break', battlerIndex: 3, segments: 3, shieldsLeft: 1 }, names))
      .toBe("↳ ZIGZAGOON's shield broke! (1 of 2 left)");
  });
});

describe('HarnessApp boss health bars', () => {
  test('bossBars: one bar per segment, lowest first; bars above the shields left are broken', () => {
    expect(bossBars(300, 300, { segments: 3, segmentIndex: 2 })).toEqual([
      { pct: 100, broken: false }, { pct: 100, broken: false }, { pct: 100, broken: false },
    ]);
    expect(bossBars(150, 300, { segments: 3, segmentIndex: 1 })).toEqual([
      { pct: 100, broken: false }, { pct: 50, broken: false }, { pct: 0, broken: true },
    ]);
    // Healed after a break: the bar refills but the shield stays broken.
    expect(bossBars(300, 300, { segments: 3, segmentIndex: 0 }).map(b => b.broken)).toEqual([false, true, true]);
  });

  test('the boss preset draws a BOSS card with three bars; a broken shield shows in the bars and the log', () => {
    const app = mount({ preset: 'boss-gen3' });
    click('start');
    const bars = () => $$('[data-testid="boss-bars-1"] .hx-bossbar');
    expect(bars()).toHaveLength(3);
    expect($('battler-1').textContent).toContain('BOSS');
    expect($('shields-1').textContent).toBe('Shields: 2 of 2 left');
    expect($('battler-0').querySelector('.hx-bossbars')).toBeNull();
    expect($('shields-1').textContent).not.toMatch(/actions/);
    expect($('run').disabled).toBe(true); // no running from a boss
    // Knock the boss down to its last bar directly, then refresh the view.
    const boss = app.session.battle.field.battler(1);
    app.session.battle.ctx.damage(viewOf(boss), boss.maxHp - 1, { cause: 'weather' });
    app.render();
    expect(bars().map(b => b.classList.contains('broken'))).toEqual([false, true, true]);
    expect($('shields-1').textContent).toBe('Shields: 0 of 2 left');
  });

  test('a shield broken in battle gets a note', () => {
    // Seismic Toss from a level-100 Mew: 100 damage, more than a quarter of the Snorlax's HP.
    const app = startWith({
      format: 'boss', type: 'wild', generation: 3,
      player: 'Mew\nLevel: 100\n- Seismic Toss\n\nMew\nLevel: 100\n- Seismic Toss',
      enemy: 'Snorlax\nLevel: 50\nBoss: 4\n- Splash',
    });
    app.session.force('accuracy', 0, 0);
    click('move-0-0');
    click('target-1');
    click('move-1-0');
    click('target-1');
    expect(app.session.events.filter(e => e.type === 'boss:segment-break')).toHaveLength(2);
    expect(notes()).toEqual(expect.arrayContaining([
      "↳ SNORLAX's shield broke! (2 of 3 left)", "↳ SNORLAX's shield broke! (1 of 3 left)",
    ]));
  });
});

describe('HarnessApp battle formats', () => {
  test('the format menu offers every format with its slots per side', () => {
    mount();
    expect([...$('format').options].map(o => o.textContent))
      .toEqual(['single (1v1)', 'double (2v2)', 'triple (3v3)', 'horde (1v5)', 'boss (2v1)', 'raid (4v1)', 'sextuple (6v6)']);
  });

  test('a horde shows five wild cards and lets the player pick any of them', () => {
    const app = mount({ preset: 'horde-gen3' });
    click('start');
    expect($$('[data-testid^="battler-"]').map(el => el.dataset.testid).sort())
      .toEqual(['battler-0', 'battler-1', 'battler-3', 'battler-5', 'battler-7', 'battler-9']);
    expect(root.querySelector('.hx-many')).not.toBeNull();
    click('move-0-1'); // Thunderbolt: one target
    expect($$('[data-testid^="target-"]').map(el => el.dataset.testid).filter(t => t !== 'target-cancel'))
      .toEqual(['target-1', 'target-3', 'target-5', 'target-7', 'target-9']);
    app.session.force('accuracy', 0, 0, 0, 0, 0, 0);
    click('target-7');
    expect(app.session.events.find(e => e.type === 'move:hit' && e.battlerIndex === 0)).toMatchObject({ target: 7, targetSlot: 3 });
  });

  test('a 6v6 shows twelve cards and asks for six commands', () => {
    const app = mount({ preset: 'sextuple-gen3' });
    click('start');
    expect(app.session.request.slots.map(s => s.battlerIndex)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(document.querySelectorAll('.hx-many')).toHaveLength(2);
    click('move-0-0'); // Leaf Blade: pick from eleven battlers
    expect($$('[data-testid^="target-"]').filter(el => el.dataset.testid !== 'target-cancel')).toHaveLength(11);
  });

  test('a raid with one plain party asks for four commands before submitting and offers no Run', () => {
    const app = mount({ preset: 'raid-gen3' });
    type('trainers', '');
    click('start');
    expect(app.session.request.slots.map(s => s.battlerIndex)).toEqual([0, 2, 4, 6]);
    expect($('run').disabled).toBe(true);
    click('move-0-0');
    click('target-1');
    click('move-1-0');
    click('target-1');
    click('move-2-0');
    expect(app.session.state.turn).toBe(1);
    click('move-3-0');
    click('target-1');
    const acted = app.session.events.filter(e => e.turn === 1 && e.type === 'move:use' && e.battlerIndex !== 1).map(e => e.battlerIndex);
    expect(acted.sort()).toEqual([0, 2, 4, 6]);
    // The raid boss has 5 bars and two actions a turn.
    expect($$('[data-testid="boss-bars-1"] .hx-bossbar')).toHaveLength(5);
    expect($('shields-1').textContent).toMatch(/· 2 actions a turn$/);
    const turn1 = app.session.events.filter(e => e.turn === 1 && e.type === 'move:use' && e.battlerIndex === 1);
    expect(turn1).toHaveLength(2);
  });

  test('horde and raid refuse a trainer battle', () => {
    mount({ preset: 'horde-gen3' });
    select('type', 'trainer');
    click('start');
    expect($('error').textContent).toMatch("A horde battle can't be a trainer battle");
    mount({ preset: 'raid-gen3' });
    select('type', 'trainer');
    click('start');
    expect($('error').textContent).toMatch("A raid battle can't be a trainer battle");
  });

  test('Horde catch "any of them": a ball asks for its target; the caught one leaves and the battle goes on', () => {
    const app = mount({ preset: 'horde-catch-any-gen3' });
    expect($('horde-catch').value).toBe('any');
    click('start');
    click('menu-bag');
    click('ball-0-master_ball');
    expect($$('[data-testid="ball-targets"] button').map(b => b.dataset.testid))
      .toEqual(['ball-target-1', 'ball-target-3', 'ball-target-5', 'ball-target-7', 'ball-target-9']);
    click('ball-target-5');
    expect(app.session.events.find(e => e.type === 'catch:success')).toMatchObject({ target: 5, remaining: 4 });
    expect(app.session.request.kind).toBe('commands');
    expect(app.session.request.ballTargets).toEqual([1, 3, 7, 9]);
    // The default ("last one left") refuses the throw while five are out.
    storage = new MemoryStorage();
    mount({ preset: 'horde-catch-any-gen3' });
    select('horde-catch', '');
    click('start');
    click('menu-bag');
    click('ball-0-master_ball');
    expect($('error').textContent).toMatch(/more than one wild Pokémon/);
  });
});

describe('HarnessApp raid trainers', () => {
  const weakBoss = 'Magikarp\nLevel: 5\n- Splash';

  test('Trainers deals the team out and parses back; a wrong controller is an error', () => {
    const setup = { ...presetById('raid-gen3'), trainers: 'human, ai, ai, ai' };
    const config = configFromSetup(setup);
    expect(config.player.trainers.map(t => [t.id, t.controller, t.party.map(m => m.species)]))
      .toEqual([['p1', 'human', ['Blaziken', 'Skarmory']], ['p2', 'ai', ['Gardevoir', 'Salamence']],
        ['p3', 'ai', ['Swampert', 'Starmie']], ['p4', 'ai', ['Manectric', 'Breloom']]]);
    expect(config.player.trainers[1].bag).toEqual(config.player.trainers[0].bag);
    expect(setupFromConfig(config)).toMatchObject({ trainers: 'human, ai, ai, ai', player: setupFromConfig(configFromSetup({ ...setup, trainers: '' })).player });
    expect(() => configFromSetup({ ...setup, trainers: 'human, robot' })).toThrow('"robot" is not human or ai');
    mount({ preset: 'raid-gen3' });
    type('trainers', 'human, ai');
    click('start');
    expect($('error').textContent).toMatch('1 or 4 trainers');
  });

  test('one human and three AI: only your slot is asked, one choice plays the turn, AI slots refill themselves', () => {
    const app = mount({ preset: 'raid-gen3' });
    expect($('trainers').value).toBe('human, ai, ai, ai');
    // Blaziken knows Memento, so P1 needs a replacement after turn 1 whatever the AI trainers do.
    type('player-party', presetById('raid-gen3').player.replace('- Sky Uppercut', '- Memento'));
    click('start');
    expect(app.session.request.slots.map(s => [s.slot, s.owner])).toEqual([[0, 'p1']]);
    expect($('prompt').textContent).toBe('What will BLAZIKEN do? (P1)');
    expect($('owner-2').textContent).toBe(' · P2');
    expect($$('[data-testid^="controller-"]').map(b => b.dataset.controller)).toEqual(['human', 'ai', 'ai', 'ai']);
    click('move-0-0');
    click('target-1');
    expect($('error')).toBeNull();
    const users = app.session.events.filter(e => e.turn === 1 && e.type === 'move:use' && e.battlerIndex !== 1).map(e => e.battlerIndex);
    expect(users.sort()).toEqual([0, 2, 4, 6]);
    // Blaziken fainted: only P1 is asked for a replacement, from P1's own bench; the AI trainers refill their own slots.
    expect(app.session.request).toMatchObject({ kind: 'switch', slots: [{ slot: 0, owner: 'p1', options: [1] }] });
    expect($('prompt')).toBeNull();
    expect(root.textContent).toMatch('Choose a POKéMON to send out for P1');
    click('replace-0-1');
    expect(app.session.request.kind).toBe('commands');
    const slots = app.session.state.sides[0].slots;
    expect(slots[0]).toBe(1);
    // Trainer i owns party members 2i and 2i + 1.
    slots.forEach((p, i) => { if (p >= 0) expect(Math.floor(p / 2)).toBe(i); });
  });

  test('two humans and two AI: each human slot is asked in turn, with its own bag', () => {
    const app = mount({ preset: 'raid-gen3' });
    type('trainers', 'human, human, ai, ai');
    type('bag', 'potion: 1');
    click('start');
    expect(app.session.request.slots.map(s => s.owner)).toEqual(['p1', 'p2']);
    click('menu-bag');
    expect($('item-0-potion').textContent).toBe('Potion ×1');
    click('item-0-potion');
    // P1's Potion is for P1's Pokémon only.
    expect($('itemtarget-0')).not.toBeNull();
    expect($('itemtarget-1')).not.toBeNull();
    expect($('itemtarget-2')).toBeNull();
    click('itemtarget-0');
    expect($('prompt').textContent).toBe('What will GARDEVOIR do? (P2)');
    // P2 has a Potion of its own.
    click('menu-bag');
    expect($('item-1-potion').textContent).toBe('Potion ×1');
  });

  test('a trainer dropping out goes to the AI; joining back asks again; undo takes it back', () => {
    const app = mount({ preset: 'raid-gen3' });
    type('trainers', 'human, human, ai, ai');
    click('start');
    click('controller-p2');
    expect(app.session.request.slots.map(s => s.owner)).toEqual(['p1']);
    expect($('controller-p2').dataset.controller).toBe('ai');
    expect(notes()).toContain('↳ p2 is now played by the AI');
    click('controller-p3');
    expect(app.session.request.slots.map(s => s.owner)).toEqual(['p1', 'p3']);
    expect(app.session.steps).toEqual([
      { setController: { trainer: 'p2', controller: 'ai' } }, { setController: { trainer: 'p3', controller: 'human' } }]);
    click('undo');
    expect(app.session.request.slots.map(s => s.owner)).toEqual(['p1']);
    // The replay keeps the step: a reload plays it back.
    const replay = app.replayJson();
    storage = new MemoryStorage();
    const again = mount();
    again.loadReplay(replay);
    expect(again.session.request.slots.map(s => s.owner)).toEqual(['p1']);
    expect(again.setup.trainers).toBe('human, human, ai, ai');
  });

  test('everyone dropping out lets the AI finish the raid', () => {
    const app = mount({ preset: 'raid-gen3' });
    type('enemy-party', weakBoss);
    click('start');
    click('controller-p1');
    expect(app.session.request.kind).toBe('end');
    expect($('result-p1').textContent).toMatch(/^P1 \(ai\)/);
  });

  test('a won raid asks each human trainer to throw a ball or pass', () => {
    const app = mount({ preset: 'raid-gen3' });
    type('trainers', 'human, human, ai, ai');
    type('enemy-party', weakBoss);
    click('start');
    click('move-0-0');
    click('target-1');
    click('move-1-0');
    click('target-1');
    expect(app.session.request.kind).toBe('catch');
    expect($('catch-p1')).not.toBeNull();
    click('catch-p1-master_ball');
    expect($('catch-p2')).not.toBeNull();
    click('catch-p2-none');
    const { result } = app.session.request;
    expect(result.outcome).toBe('win');
    expect(result.catches.map(c => c.owner)).toEqual(expect.arrayContaining(['p1']));
    expect(result.catches.some(c => c.owner === 'p2')).toBe(false);
    expect($('caught').textContent).toMatch(/MAGIKARP L5 in a Master Ball \(P1\)/);
  });
});

describe('HarnessApp replays', () => {
  test('each step is autosaved and restored on the next mount', () => {
    let app = mount();
    click('start');
    click('force-miss');
    click('move-0-0');
    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    expect(saved.steps).toHaveLength(2);
    const log = app.session.events;
    document.body.innerHTML = '<div id="root"></div>';
    root = document.getElementById('root');
    app = mount();
    expect(app.session.events).toEqual(log);
    expect($('meta').textContent).toMatch(/turn 2/);
  });

  test('New battle returns to setup and clears the autosave', () => {
    mount();
    click('start');
    click('new-battle');
    expect($('setup')).not.toBeNull();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  test('a broken autosave is dropped', () => {
    storage.setItem(STORAGE_KEY, '{nope');
    mount();
    expect($('setup')).not.toBeNull();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  test('the replay output loads back through the setup form', () => {
    const app = mount();
    click('start');
    click('force-crit');
    click('move-0-0');
    const json = $('replay-output').value;
    const log = app.session.events;
    click('new-battle');
    type('replay-input', json);
    click('load-replay');
    expect(app.session.events).toEqual(log);
    expect($('setup')).toBeNull();
  });

  test('loading something that is not a replay shows an error', () => {
    mount();
    type('replay-input', '{"hello":1}');
    click('load-replay');
    expect($('error').textContent).toMatch(/Not a harness replay/);
  });
});

describe('HarnessApp layout', () => {
  test('the arena shows both sides over a battlescene background', () => {
    mount();
    click('start');
    const field = $('field');
    expect(field.dataset.background).toBe('field');
    expect(field.getAttribute('style')).toContain('battlescene/field_bg.png');
    expect(field.querySelector('[data-testid="side-1"] [data-testid="battler-1"] img')).not.toBeNull();
    expect(field.querySelector('[data-testid="side-0"] [data-testid="battler-0"] img')).not.toBeNull();
  });

  test('the background follows the weather', () => {
    mount();
    select('weather', 'RAIN');
    click('start');
    expect($('field').dataset.background).toBe('water');
  });

  test('the text box shows the last step\'s messages', () => {
    const app = mount();
    click('start');
    const latest = app.session.lastEvents.filter(e => e.type === 'message').map(e => e.text);
    expect(latest.length).toBeGreaterThan(0);
    expect([...$('textbox').children].map(d => d.textContent)).toEqual(latest);
    click('force-miss');
    click('move-0-0');
    expect($('textbox').textContent).toMatch(/missed/);
  });

  test('logs sit in Messages / Events / Replay tabs; every panel is rendered, closed ones hidden', () => {
    mount();
    click('start');
    const hidden = () => ['messages', 'events', 'replay'].filter(id => $(`panel-${id}`).hidden);
    expect(hidden()).toEqual(['events', 'replay']);
    expect($('tab-messages').getAttribute('aria-selected')).toBe('true');
    click('tab-events');
    expect(hidden()).toEqual(['messages', 'replay']);
    expect($('events').children.length).toBeGreaterThan(0);
    click('tab-replay');
    expect(hidden()).toEqual(['messages', 'events']);
    expect(JSON.parse($('replay-output').value).config).toBeDefined();
    click('move-0-0');
    expect($('panel-replay').hidden).toBe(false); // the open tab survives a re-render
  });
});

// ─── Open in Phaser ─────────────────────────────────────────────────────────

describe('HarnessApp open in Phaser', () => {
  let open;
  beforeEach(() => {
    open = jest.spyOn(window, 'open').mockImplementation(() => null);
  });
  afterEach(() => open.mockRestore());

  test('before a battle, hands the setup\'s config to the Phaser page', () => {
    const app = mount();
    click('open-phaser');
    const stored = JSON.parse(storage.getItem(PHASER_CONFIG_KEY));
    expect(stored).toEqual(JSON.parse(JSON.stringify(configFromSetup(app.setup))));
    expect(open).toHaveBeenCalledWith('./index.html?from=harness', '_blank');
  });

  test('during a battle, hands over the running battle\'s config (same seed)', () => {
    const app = mount();
    select('preset', 'double-gen3');
    click('start');
    click('open-phaser');
    const stored = JSON.parse(storage.getItem(PHASER_CONFIG_KEY));
    expect(stored.seed).toBe(app.session.config.seed);
    expect(stored.format).toBe('double');
  });
});
