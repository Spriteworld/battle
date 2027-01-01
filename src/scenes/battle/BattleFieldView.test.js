import BattleFieldView from './BattleFieldView.js';
import { battleLayout } from './layout.js';
import { fakeScene, flush } from '../testing/fakeScene.testUtil.js';

const single = battleLayout('single', { player: 1, enemy: 1 });
const triple = battleLayout('triple', { player: 3, enemy: 3 });

/** A shiny-sparkle star: a small white square. */
const isStar = o => o.fillColor === 0xffffff && o.width > 0 && o.width <= 8;

const PIKACHU = { battlerIndex: 0, species: 25, side: 0 };
const PIDGEY = { battlerIndex: 1, species: 16, side: 1 };

function makeField({ layout = single, textures, speed } = {}) {
  const fake = fakeScene({ textures });
  const heard = [];
  const field = new BattleFieldView(fake.scene, layout, { speed, playSound: key => heard.push(key) });
  /** Run an animation to its end. */
  const play = async (promise) => {
    await fake.clock.run();
    return promise;
  };
  return { ...fake, field, play, heard };
}

describe('BattleFieldView', () => {
  test('draws the background and the two bases', () => {
    const { field } = makeField();
    expect(field.bg.texture.key).toBe('battle-bg-field');
    expect(field.bases.map(b => b.texture.key)).toEqual(['battle-base-field', 'battle-base-field']);
    expect(field.bases[0].x).toBe(single.arena.player.x);
  });

  test('textureFor: back sprites for the player, shiny when loaded, else plain, else missing', () => {
    const { field } = makeField({ textures: k => k !== 'pokemon-front-shiny-16' && !k.includes('-99') });
    expect(field.textureFor(PIKACHU)).toBe('pokemon-back-25');
    expect(field.textureFor({ ...PIKACHU, shiny: true })).toBe('pokemon-back-shiny-25');
    expect(field.textureFor({ ...PIDGEY, shiny: true })).toBe('pokemon-front-16');
    expect(field.textureFor({ ...PIDGEY, species: 99 })).toBe('__MISSING');
  });

  test("textureFor: a forme's own picture, else the plain one", () => {
    const { field } = makeField({ textures: k => k !== 'pokemon-back-10002' && k !== 'pokemon-front-10002' });
    expect(field.textureFor({ ...PIDGEY, species: 386, forme: 'ATTACK' })).toBe('pokemon-front-10001');
    expect(field.textureFor({ ...PIKACHU, species: 386, forme: 'ATTACK' })).toBe('pokemon-back-10001');
    expect(field.textureFor({ ...PIKACHU, species: 386, forme: 'DEFENSE' })).toBe('pokemon-back-386');
  });

  test('textureFor: the front sprite for a player Pokémon with no back sprite', () => {
    const { field } = makeField({ textures: k => !k.startsWith('pokemon-back-') && k !== 'pokemon-front-shiny-1013' });
    expect(field.textureFor({ ...PIKACHU, species: 1013 })).toBe('pokemon-front-1013');
    expect(field.textureFor({ ...PIKACHU, species: 1013, shiny: true })).toBe('pokemon-front-1013');
    expect(field.textureFor({ ...PIKACHU, shiny: true })).toBe('pokemon-front-shiny-25');
  });

  test('feetOf: the bottom edge without a canvas, measured once per texture', () => {
    const { field } = makeField();
    expect(field.feetOf('pokemon-front-16')).toBe(1);
    expect(field._feet.size).toBe(1);
    field.feetOf('pokemon-front-16');
    expect(field._feet.size).toBe(1);
  });

  test('place makes a hidden sprite at its spot, reusing it next time', () => {
    const { field } = makeField();
    const s = field.place(PIDGEY);
    const spot = single.battlers[1];
    expect([s.x, s.y, s.scale, s.depth, s.visible, s.originY]).toEqual([spot.x, spot.y, spot.scale, spot.depth, false, 1]);
    expect(s.getData('spot')).toBe(spot);
    expect(field.place(PIDGEY)).toBe(s);
    field.setSprite({ ...PIDGEY, species: 17 });
    expect(s.texture.key).toBe('pokemon-front-17');
    field.setSprite({ battlerIndex: 3, species: 1, side: 1 }); // no sprite there: nothing happens
  });

  test('sendOut from a ball pops it, grows the sprite in and clears the tint', async () => {
    const { field, play, displayList } = makeField();
    await play(field.sendOut(PIKACHU, { ballId: 'great_ball' }));
    const s = field.sprites[0];
    expect([s.visible, s.scale, s.tint]).toEqual([true, single.battlers[0].scale, null]);
    const pop = displayList.find(o => o.texture?.key === 'ball-great');
    expect(pop.destroyed).toBe(true);
  });

  test('a missing ball texture falls back to the Poké Ball', async () => {
    const { field, play, displayList } = makeField({ textures: k => !k.startsWith('ball-') || k === 'ball-poke' });
    await play(field.sendOut(PIKACHU, { ballId: 'dusk_ball' }));
    expect(displayList.some(o => o.texture?.key === 'ball-poke')).toBe(true);
  });

  test('a shiny Pokémon sparkles after it comes out, the stars cleaned up after', async () => {
    const { field, play, displayList } = makeField();
    await play(field.sendOut({ ...PIKACHU, shiny: true }));
    const stars = displayList.filter(isStar);
    expect(stars.length).toBe(8);
    expect(stars.every(o => o.destroyed)).toBe(true);
  });

  test('a shiny wild Pokémon sparkles after sliding in; a plain one does not', async () => {
    const { field, play, displayList } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    expect(displayList.filter(isStar)).toEqual([]);
    await play(field.sendOut({ ...PIDGEY, shiny: true }, { ball: false }));
    expect(displayList.filter(isStar).length).toBe(8);
  });

  test('a wild Pokémon slides in without a ball', async () => {
    const { field, clock } = makeField();
    const p = field.sendOut(PIDGEY, { ball: false });
    expect(field.sprites[1].x).toBe(single.battlers[1].x - single.full.width / 2);
    await clock.run();
    await p;
    expect(field.sprites[1].x).toBe(single.battlers[1].x);
  });

  test('recall, faint and flee hide a shown sprite and skip a hidden one', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIKACHU));
    await play(field.recall(0));
    expect(field.sprites[0].visible).toBe(false);
    await field.recall(0);
    await field.faint(0);
    await field.flee(0);
    await field.recall(3);

    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.faint(1));
    const s = field.sprites[1];
    expect([s.visible, s.alpha, s.y]).toEqual([false, 1, single.battlers[1].y]);
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.flee(1));
    expect(s.visible).toBe(false);
  });

  test('lunge, hit and flash end where they started', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIKACHU));
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.lunge(0));
    expect(field.sprites[0].x).toBe(single.battlers[0].x);
    await play(field.lunge(1));
    await play(field.hit(1));
    expect(field.sprites[1].alpha).toBe(1);
    await play(field.flash(1, 0x6890f0));
    expect(field.sprites[1].tint).toBeNull();
    await field.lunge(3);
    await field.hit(3);
    await field.flash(3, 0);
  });

  test('statChange: PokeRogue\'s pattern with WebGL, a flash without', async () => {
    const { field, play, scene, clock, displayList } = makeField();
    await play(field.sendOut(PIKACHU));
    const flashed = field.statChange(0, true);
    expect(await clock.run({ until: () => field.sprites[0].tint === 0x6890f0 })).toBe(true);
    await play(flashed);
    expect(field.sprites[0].tint).toBeNull();
    scene.game.renderer = { gl: {} };
    await play(field.statChange(0, false));
    expect(displayList.filter(o => o.constructor.name === 'TileSprite')).toEqual([expect.objectContaining({ destroyed: true, tilePositionY: -160 })]);
    await field.statChange(3, true);
  });

  test('terastallize plays the animation, then marks the sprite and sparkles until no Tera Pokémon is left', async () => {
    const { field, play, clock, scene } = makeField();
    await play(field.sendOut(PIKACHU));
    const done = field.terastallize(0, 'WATER');
    await clock.run({ ms: 19 * 50 });
    await done;
    expect(field.sprites[0].getData('teraType')).toBe('WATER');
    expect(field._sparkles).not.toBeNull();
    await clock.run({ ms: 400 });
    expect(scene.anims.exists('fx-tera-sparkle')).toBe(true);
    // The next Pokémon out in that spot isn't Terastallized: the sparkles stop.
    field.place({ ...PIKACHU, species: 26 });
    expect(field.sprites[0].getData('teraType')).toBeNull();
    await clock.run({ ms: 400 });
    expect(field._sparkles).toBeNull();
  });

  test('place carries a Terastallized battler\'s look', () => {
    const { field } = makeField();
    field.place({ ...PIDGEY, teraType: 'FLYING' });
    expect(field.sprites[1].getData('teraType')).toBe('FLYING');
    field.destroy();
    expect(field._sparkles).toBeNull();
  });

  test('substitute: the doll drops in front of a Pokémon that steps back, faint, and up again when it is gone', async () => {
    const { field, play, heard } = makeField();
    for (const [b, key, back] of [[PIKACHU, 'substitute-back', -1], [PIDGEY, 'substitute-front', 1]]) {
      const bi = b.battlerIndex;
      const s = field.place(b).setVisible(true);
      const spot = s.getData('spot');
      await play(field.substitute(bi, true));
      const doll = field.dollOf(bi);
      expect(doll).toMatchObject({ x: spot.x, y: spot.y, visible: true });
      expect(doll.texture.key).toBe(key);
      expect(doll.depth).toBeGreaterThan(s.depth);
      expect([Math.sign(s.x - spot.x), s.alpha, doll.alpha]).toEqual([back, 0.3, 1]);
      await play(field.substitute(bi, true));
      expect(field.dollOf(bi)).toBe(doll); // only ever one
      await play(field.hit(bi));
      await play(field.hit(bi, { substitute: true }));
      field.blink(bi);
      field.stopBlink();
      await play(field.changeForm({ ...b, species: 132 }));
      expect([s.alpha, doll.alpha]).toEqual([0.3, 1]);
      await play(field.substitute(bi, false));
      expect(field.dollOf(bi)).toBeNull();
      expect(doll.destroyed).toBe(true);
      expect([s.x, s.alpha]).toEqual([spot.x, 1]);
    }
    expect(heard).toEqual(Array(4).fill('substitute_land'));
    await field.substitute(3, true);
  });

  test('attackWith: a Pokémon comes out from behind its Substitute to attack, then goes back', async () => {
    const { field, play } = makeField();
    const s = field.place(PIKACHU).setVisible(true);
    const spot = s.getData('spot');
    expect(await play(field.attackWith(0, async () => 'plain'))).toBe('plain');
    field.substitute(0, true, { landed: true });
    const doll = field.dollOf(0);
    const { x } = s;
    const during = await play(field.attackWith(0, async () => [s.x, s.alpha, doll.alpha]));
    expect(during).toEqual([spot.x, 1, 0]);
    expect([s.x, s.alpha, doll.alpha]).toEqual([x, 0.3, 1]);
    // The first turn of Fly: neither is there until it comes down.
    await play(field.attackWith(0, async () => { s.setVisible(false); }));
    expect(doll.visible).toBe(false);
    field.setAway(0, false);
    expect([doll.visible, doll.alpha, s.alpha]).toEqual([true, 1, 0.3]);
    // Knocked out of the battle by its own attack.
    await play(field.attackWith(0, () => field.faint(0)));
    expect([field.dollOf(0), s.alpha]).toEqual([null, 1]);
  });

  test('substitute landed: the move\'s animation dropped it in, so it is just there', () => {
    const { field, heard } = makeField();
    field.place(PIKACHU).setVisible(true);
    field.substitute(0, true, { landed: true });
    expect(field.dollOf(0).y).toBe(field.sprites[0].getData('spot').y);
    expect(field.sprites[0].alpha).toBe(0.3);
    expect(heard).toEqual([]);
  });

  test('a doll goes out of sight with its Pokémon, moves with it, and goes when it leaves', async () => {
    const { field, play } = makeField({ layout: triple });
    const put = () => {
      field.place(PIKACHU).setVisible(true);
      field.substitute(0, true, { landed: true });
      return field.dollOf(0);
    };
    let doll = put();
    field.setAway(0, true);
    expect(doll.visible).toBe(false);
    field.setAway(0, false);
    expect(doll.visible).toBe(true);
    await play(field.shift(0, 2));
    expect(field.dollOf(2)).toBe(doll);
    expect(doll.x).toBe(field.sprites[2].getData('spot').x);
    await play(field.recall(2));
    expect(doll.destroyed).toBe(true);
    for (const leave of ['faint', 'flee', 'recall']) {
      doll = put();
      await play(field[leave](0));
      expect([doll.destroyed, field.dollOf(0), field.sprites[0].alpha]).toEqual([true, null, 1]);
    }
    doll = put();
    field.place(PIKACHU);
    expect(doll.destroyed).toBe(true);
    doll = put();
    field.destroy();
    expect(doll.destroyed).toBe(true);
  });

  test('a changing form breaks into blocks and comes back as the new one; out of sight it just changes', async () => {
    const { field, play, clock, scene } = makeField();
    const CASTFORM = { ...PIDGEY, species: 351 };
    const s = field.place(CASTFORM);
    await field.changeForm({ ...CASTFORM, species: 132 });
    expect(s.texture.key).toBe('pokemon-front-132');
    s.setVisible(true);
    await play(field.changeForm({ ...CASTFORM, species: 25 })); // no WebGL: a fade
    expect([s.texture.key, s.alpha]).toEqual(['pokemon-front-25', 1]);

    scene.sys.game = { ...scene.sys.game, renderer: { gl: {} } };
    const mosaic = { amount: 0 };
    s.preFX = { addPixelate: jest.fn(() => mosaic), remove: jest.fn() };
    const done = field.changeForm(CASTFORM);
    await clock.run({ until: () => s.texture.key === 'pokemon-front-351' });
    expect(mosaic.amount).toBeGreaterThan(10);
    await play(done);
    expect(mosaic.amount).toBe(0);
    expect(s.preFX.remove).toHaveBeenCalledWith(mosaic);
    await field.changeForm({ ...PIKACHU, battlerIndex: 3 });
  });

  test('blink cycles one target at a time; stopBlink restores it', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    field.blink(1);
    const blink = field._blink.tween;
    expect(blink.config.repeat).toBe(-1);
    field.sprites[1].alpha = 0.25;
    field.blink(1);
    expect(blink.isPlaying()).toBe(false);
    field.stopBlink();
    expect(field.sprites[1].alpha).toBe(1);
    field.stopBlink();
    field.blink(3); // nothing there
    expect(field._blink).toBeNull();
  });

  test('a catch: throw, the Pokémon is drawn in, three shakes, the ball clicks shut and is gone in the end', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.throwBall('ultra_ball', 1));
    expect(field.sprites[1].visible).toBe(false);
    expect(field.ball.texture.key).toBe('ball-throw-ultra');
    expect(field.ball.y).toBe(single.battlers[1].y - 6);
    await play(field.shake());
    await play(field.caught());
    expect(field.ball).toBeNull();
    expect(field.sprites[1].visible).toBe(false);
  });

  test('a break-out brings the Pokémon back and drops the ball', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.throwBall('poke_ball', 1));
    const ball = field.ball;
    await play(field.breakFree(1));
    expect(ball.destroyed).toBe(true);
    expect(field.ball).toBeNull();
    expect([field.sprites[1].visible, field.sprites[1].scale]).toEqual([true, single.battlers[1].scale]);
    await field.breakFree(3);
    await field.shake();
    await field.caught();
  });

  test('Safari Zone: the player winds up and throws from their hand, and stands again', async () => {
    const { field, play, scene } = makeField();
    const get = scene.textures.get;
    scene.textures.get = key => ({ ...get(key), frameTotal: 6 });
    const player = field.showPlayer('red');
    expect([player.x, player.y]).toEqual([single.battlers[0].x, single.bottomY]);
    const frames = [];
    const setFrame = player.setFrame.bind(player);
    player.setFrame = (f) => { frames.push(f); return setFrame(f); };
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.throwBall('safari_ball', 1));
    expect(field.ball.texture.key).toBe('ball-throw-safari');
    expect(frames.length).toBeGreaterThan(2);
    expect(frames.at(-1)).toBe(0);
  });

  test('Safari Zone: bait and a rock are thrown and gone; the Pokémon ends where it stood', async () => {
    const { field, play, displayList } = makeField();
    field.showPlayer('red'); // a sheet with no throwing frames still throws
    await play(field.sendOut(PIDGEY, { ball: false }));
    for (const thrown of ['bait', 'rock']) {
      const before = displayList.length;
      await play(field.throwSafariItem(thrown, 1));
      expect(displayList.slice(before).every(o => o.destroyed)).toBe(true);
    }
    const spot = single.battlers[1];
    for (const reaction of ['angry', 'eating', 'watching']) {
      await play(field.safariReaction(1, reaction));
      expect([field.sprites[1].x, field.sprites[1].y]).toEqual([spot.x, spot.y]);
    }
  });

  test('a ghost shows the ghost picture until the SILPH SCOPE unveils it', async () => {
    const { field, play } = makeField();
    await play(field.sendOut({ ...PIDGEY, ghost: true }, { ball: false }));
    expect(field.sprites[1].texture.key).toBe('pokemon-front-ghost');
    await play(field.unveil(PIDGEY));
    expect(field.sprites[1].texture.key).not.toBe('pokemon-front-ghost');
    expect(field.sprites[1].visible).toBe(true);
    expect(field.sprites[1].alpha).toBe(1);
  });

  test('a catch plays its sounds in order, and leaves nothing on the field', async () => {
    const { field, play, heard, displayList } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    const before = displayList.length;
    await play(field.throwBall('great_ball', 1));
    expect(heard).toEqual(['ball_throw', 'ball_open', 'ball_in', 'ball_bounce_1', 'ball_bounce_2', 'ball_bounce_3', 'ball_bounce_4']);
    heard.length = 0;
    await play(field.shake());
    await play(field.caught());
    expect(heard).toEqual(['ball_shake', 'ball_click']);
    expect(displayList.slice(before).every(o => o.destroyed)).toBe(true);
  });

  test('a break-out puts the Pokémon back at its spot and size', async () => {
    const { field, play, heard, displayList } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    const before = displayList.length;
    await play(field.throwBall('poke_ball', 1));
    heard.length = 0;
    await play(field.breakFree(1));
    const s = field.sprites[1];
    const spot = single.battlers[1];
    expect([s.x, s.y, s.scaleX, s.visible]).toEqual([spot.x, spot.y, spot.scale, true]);
    expect(heard).toEqual(['ball_open']);
    expect(displayList.slice(before).every(o => o.destroyed)).toBe(true);
  });

  test('a ball with no throwing art is thrown as its icon', async () => {
    const { field, play } = makeField();
    await play(field.throwBall('dusk_ball', 1));
    expect(field.ball.texture.key).toBe('ball-dusk');
    const old = makeField({ textures: k => !k.startsWith('ball-throw-') });
    await old.play(old.field.throwBall('ultra_ball', 1));
    expect(old.field.ball.texture.key).toBe('ball-ultra');
  });

  test('a trainer knocks the ball away; a ghost dodges it and comes back', async () => {
    const { field, play, heard, displayList } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    const before = displayList.length;
    const spot = single.battlers[1];
    for (const [blocked, sound] of [['trainer', 'ball_block'], ['dodged', 'ball_dodge']]) {
      heard.length = 0;
      await play(field.throwBall('poke_ball', 1, { blocked }));
      expect(heard).toEqual(['ball_throw', sound]);
      const s = field.sprites[1];
      expect([s.x, s.y, s.scaleX, s.visible]).toEqual([spot.x, spot.y, spot.scale, true]);
    }
    expect(displayList.slice(before).every(o => o.destroyed)).toBe(true);
  });

  test('a blocked throw bounces off; a throw at an empty spot aims at battler 1', async () => {
    const { field, play } = makeField();
    await play(field.throwBall('poke_ball', 1, { blocked: 'trainer' }));
    expect(field.ball).toBeNull();
    await play(field.throwBall('poke_ball', 7));
    expect(field.ball.x).toBe(single.battlers[1].x);
    const first = field.ball;
    await play(field.throwBall('poke_ball', 1));
    expect(first.destroyed).toBe(true);
  });

  test('shift swaps two battlers, or moves one to an empty spot', async () => {
    const { field, play } = makeField({ layout: triple });
    const left = { battlerIndex: 0, species: 1, side: 0 };
    const middle = { battlerIndex: 2, species: 4, side: 0 };
    await play(field.sendOut(left));
    await play(field.sendOut(middle));
    const a = field.sprites[0];
    const b = field.sprites[2];
    await play(field.shift(2, 0));
    expect(field.sprites[2]).toBe(a);
    expect(field.sprites[0]).toBe(b);
    expect([a.x, a.y]).toEqual([triple.battlers[2].x, triple.battlers[2].y]);
    expect(b.getData('spot')).toBe(triple.battlers[0]);
    await play(field.shift(4, 2));
    expect(field.sprites[4]).toBe(a);
    expect(field.sprites[2]).toBeUndefined();
    await play(field.shift(2, 6)); // nothing at either end
  });

  test('setLayout moves everything to the new spots, keeping a shrunk sprite small and the ball with its target', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIKACHU));
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.throwBall('poke_ball', 1));
    const wide = battleLayout('single', { player: 1, enemy: 1 }, { width: 512, height: 216 });
    const ballX = field.ball.x;
    field.setLayout(wide);
    expect(field.layout).toBe(wide);
    expect(field.bg.x).toBe(wide.arena.background.x);
    expect(field.bases[1].x).toBe(wide.arena.enemy.x);
    expect([field.sprites[0].x, field.sprites[0].scale]).toEqual([wide.battlers[0].x, wide.battlers[0].scale]);
    expect(field.sprites[1].scale).toBe(0); // drawn into the ball
    expect(field.ball.x).toBe(ballX + wide.battlers[1].x - single.battlers[1].x);
    const fewer = { ...wide, battlers: { 0: wide.battlers[0] } };
    field.setLayout(fewer); // battler 1's spot is gone: it stays put
    expect(field.sprites[1].x).toBe(wide.battlers[1].x);
  });

  test('speed scales every animation, never below 1 ms', async () => {
    const { field, clock } = makeField({ speed: 1000 });
    expect(field.ms(200)).toBe(1);
    const p = field.wait(400);
    await clock.run();
    await p;
    expect(clock.now).toBe(1);
  });

  test('destroy removes every sprite, the ball, the background and bases', async () => {
    const { field, play } = makeField();
    await play(field.sendOut(PIDGEY, { ball: false }));
    field.blink(1);
    await play(field.throwBall('poke_ball', 1));
    const all = [field.sprites[1], field.ball, field.bg, ...field.bases];
    field.destroy();
    await flush();
    expect(all.every(o => o.destroyed)).toBe(true);
  });
});

describe('BattleFieldView: the enemy trainer', () => {
  test('a mid-battle line: the enemy Pokémon fade out while the trainer is in, and back once they leave', async () => {
    const { field, play } = makeField();
    const trainer = field.showTrainer('trainer-joey');
    await play(field.trainerOut());
    expect(trainer.visible).toBe(false);
    await play(field.sendOut(PIDGEY, { ball: false }));
    const pidgey = field.sprites[1];
    expect(pidgey.alpha).toBe(1);

    await play(field.trainerIn({ mid: true }));
    expect(trainer.visible).toBe(true);
    expect(trainer.x).toBe(single.arena.enemy.x);
    expect(pidgey.alpha).toBe(0);

    await play(field.trainerOut());
    expect(trainer.visible).toBe(false);
    expect(pidgey.alpha).toBe(1);
  });

  test('at the end of the battle the trainer comes back without touching the Pokémon', async () => {
    const { field, play } = makeField();
    field.showTrainer('trainer-joey');
    await play(field.trainerOut());
    await play(field.sendOut(PIDGEY, { ball: false }));
    await play(field.trainerIn());
    expect(field.trainer.visible).toBe(true);
    expect(field.sprites[1].alpha).toBe(1);
    // Beside it, not behind it.
    expect(field.trainer.x).toBeGreaterThan(field.sprites[1].x + 20);
    expect(field.trainer.x + (field.trainer.displayWidth ?? 0) / 2).toBeLessThanOrEqual(single.full.width);
    const { x } = field.trainer;
    field.setLayout(single);
    expect(field.trainer.x).toBe(x);
  });
});
