# Integration

> The engine API and scene contract (scene details in [Scene.md](Scene.md)).

## Installing in a consumer

```json
"dependencies": { "@spriteworld/battle": "../battle", "@spriteworld/data": "../data" }
```

Phaser is a peer dependency. In the consumer's `vite.config.js`:

```js
resolve: { dedupe: ['phaser'], alias: { phaser: resolve(__dirname, 'node_modules/phaser') } }
```

For gamepad support, the game's Phaser config needs `input: { gamepad: true }`. Without it the scenes have no
`scene.input.gamepad` and only take keys and `UI_ACTION_EVENT` ([UI.md](UI.md) "Input").

Leave `input.touch.capture` on (Phaser's default). With it off the browser follows each tap with a mouse press at
the same spot, so a tap on FIGHT also picks the move that opens there.

## Engine API

```js
import { Battle } from '@spriteworld/battle/engine';

const battle = new Battle(config);
let { events, request } = battle.start();
while (request.kind !== 'end') {
  // render events, then ask the player
  ({ events, request } = battle.submit(responseFor(request)));
}
const result = request.result;
```

- `battle.getState()`: a plain snapshot (sides, battlers, turn) for debugging and UI.
- `battle.serialize()` → `{ config, commandLog }`; `Battle.replay(config, commandLog)` rebuilds the identical battle.
  `config` is the config as it was when the battle was built (bags before any item was used; a bag adapter
  serializes as an empty bag, so a replay of a battle that used one needs the bag passed back in).
- `battle.setController(trainerId, 'human' | 'ai')` hands a `player.trainers` trainer to a person or the AI (a
  raid player dropping out or joining back). It returns `{ events, request }` like `submit`: the pending request is
  rebuilt for the human slots left, or the battle carries on at once when none are. It is kept in `commandLog` as
  `{ setController: { trainer, controller } }`. See [BattleTypes.md](BattleTypes.md) "Raids".
- `battle.swapMoves(partyIndex, a, b)` reorders a player party Pokémon's moves while a `commands` request is
  pending (the summary's MOVES page). The pending request's move lists follow at once, as do a chosen or locked fight
  command, Encore and the last move used. A transformed Pokémon swaps its own moves, not the copied ones. Kept in the
  result's party and in `commandLog` as `{ swapMoves: { partyIndex, a, b } }`; returns `{ events, request }`.
  `ScriptedBattle` passes it through.
- An invalid response throws `BattleError` and changes nothing. The same request stays pending.

### ScriptedBattle: a battle that plays itself

`ScriptedBattle` wraps a `Battle` as a driver (`start` / `submit` / `getState` / `bags`, what BattleScene takes as
`battle`) and answers the player's requests from a script, for a demonstration with no menus (pokefirered's Old Man
catching tutorial):

```js
import { ScriptedBattle, SCENE_KEY } from '@spriteworld/battle';

const driver = new ScriptedBattle({
  type: 'wild',
  player: { name: 'OLD MAN', party: [{ species: 'RATTATA', level: 5, moves: ['TACKLE', 'TAIL_WHIP'] }], bag: { poke_ball: 1 } },
  enemy: { party: [{ species: 'WEEDLE', level: 5, moves: ['POISON_STING'] }] },
  options: { alwaysCatch: true, exp: false, pokerus: false },
}, {
  script: [{ type: 'ball', slot: 0, item: 'poke_ball' }],   // responses, bare commands, or (request, state) => response
  then: 'first',                                            // script used up: 'first' (first usable move) or 'player'
  rolls: { accuracy: [0] },                                  // forced rolls by label (BattleRng.force)
});
this.scene.start(SCENE_KEY, { battle: driver, onComplete: () => {} });
```

- A bare command (`{ type: 'fight', … }`) answers a `commands` request as `{ commands: [command] }`; any other entry
  is a full response. A function entry gets `(request, battle.getState())`.
- A fight command may name its move in place of `moveIndex` (`{ type: 'fight', move: 'TACKLE' }`, matched on the
  move's id or name, case and punctuation ignored); a slot without it throws `BattleError`.
- `{ say: 'text' }` (or a list of lines) is narration, not an answer: it is shown as a `message` event (`key:
  'scripted'`) before the next request is answered, e.g. the Old Man's "First, you need to weaken it…" before his
  Tackle. One left over when the battle is won is shown just before it ends.
- `then: 'player'` returns the request to the scene when the script runs out; the player's answers go through
  `submit`, which carries on with whatever script is left.
- A script entry the battle refuses throws `BattleError`.
- `result` (and `getState()`) carry `scripted: true`: the game should write nothing back from it (no party, money,
  catches or Pokédex). `firstChoice(request)` (exported) is the plain answer `then: 'first'` gives.

## BattleConfig

| Field | Default | Notes |
|---|---|---|
| `generation` | `3` | Number or data's `GEN_N` |
| `format` | `'single'` | `single`, `double`, `triple`, `horde`, `boss`, `raid` or `sextuple` (data `FORMAT_LAYOUT`), as the ruleset allows; see [BattleTypes.md](BattleTypes.md) |
| `ruleset` | the generation's default | The world's battle ruleset: `{ formats, formatTypes, options, horde: { catchWhenOneLeft }, boss: { actionsPerTurn }, raid: { canRun, turnLimit, faintLimit, reviveAfter, catchOnWin } }`, all optional, merged onto the generation's default (mainline formats: Gen 3 single and double). Kept as `battle.ruleset`. See [BattleTypes.md](BattleTypes.md#rulesets) |
| `type` | `'wild'` | `'wild'` or `'trainer'`. A wild `enemy.party` has at most one Pokémon per field slot |
| `seed` | `0` | 32-bit integer; same seed + same responses = same events |
| `player` | — | `{ name = 'PLAYER', party: MonSpec[], bag = {}, caughtSpecies = [] }`, or `{ trainers: [{ id, name?, party, bag?, controller = 'human', ai? }], … }` instead of `party` / `bag`: one trainer, or one per slot (trainer *i* owns slot *i*, refills it from its own party and uses its own bag; `controller: 'ai'` slots are played by the engine, with `ai` / `aiFlags` as for `enemy`; the default is `smart` without switching or items, see [AI.md](AI.md)). See [BattleTypes.md](BattleTypes.md) "Raids". `bag` is the game's own bag (see below); only items in it can be used. `caughtSpecies`: dex numbers or names already caught (Repeat Ball). `caughtCount`: species registered as caught, for the critical capture chance (default `caughtSpecies.length`). `catchingCharm: true` doubles that chance. `expShare: false` switches the Exp. Share off for the battle (the `expShare` [battle feature](BattleFeatures.md) in `'key-item'` / `'toggle'` mode; `'key-item'` also needs `exp_share` in the bag). `badges`: the gym badges the player owns, as numbers 1–8 in the order the region gives them out, mapped from the game's flags; they boost the player's stats (the `badgeBoosts` battle feature). Leave them out for battles without badge boosts (link, Battle Tower / Frontier, Secret Bases) |
| `safari` | off | `{ balls = 30, fleeRate, noRoom = false }`: a Safari Zone battle (wild singles; `player.party` may be empty). `player.sprite` (scene only) is then the player's back sprite, `playerSpritePath('red')`. See [BattleTypes.md](BattleTypes.md#safari-zone) |
| `ghost` | off | `{ unveiled = false }`: a Pokémon Tower ghost (wild singles), unidentified or shown by the SILPH SCOPE. See [BattleTypes.md](BattleTypes.md#ghosts). A Pokédex should count it as seen at `ghost:unveil`, not at a `switch:in` with `ghost: true` |
| `roamer` | off | `true`: a roaming Pokémon (wild singles) that flees each turn unless held; see [BattleTypes.md](BattleTypes.md#roaming-pokémon). Keep `result.roamer` for the next meeting |
| `enemy` | — | `{ name, party: MonSpec[], ai = 'random', aiFlags = [], items = [], prizeMoney = 0, trainerClass, sprite, text, wildPartner }`; `name` is used for trainer text. `trainerClass` (scene only): picks the battle music (`musicFor`: gym leader, Elite Four, champion …); character passes its AI type. `ai`: an AI preset (the trainer's `use-ai`: `wild`, `trainer`, `gym_leader`, `elite_four`, `champions`, `gen_1` … `gen_8`, or `random`, `smartRandom`, `smart`); `aiFlags` adds flags or, with a leading `-`, removes them; `items` (trainer battles): up to 4 items the trainer uses by pokeemerald's rules. See [AI.md](AI.md). `prizeMoney` (trainer battles): the prize as the game works it out (character: highest level × 50 × `gameDef.prizeMoneyMultiplier`); the engine doubles it for an Amulet Coin and prints it on a win. `sprite` (trainer battles): the trainer's front sprite for the scene, a path under `basePath` or a URL (`/…`, `http:…`, `data:…`); it stands on the enemy base until the first send-out and comes back at the end. `text` (trainer battles): the trainer's own lines, each a string or an array of strings, each said at most once. Each string is cut into messages of at most two lines (`\n` breaks a line; a blank line ends a message early, as FRLG's `\p`). At the end: `defeat` follows "Player defeated X!", `victory` comes before the white-out (event `trainer:return` brings the trainer back first). Mid-battle, the trainer slides in to say them (pokeemerald-expansion's trainer slides): `start` before the first turn, `firstDown` when one of their Pokémon first faints (not their last), `lastSwitchIn` as they send out their last Pokémon, `lastLowHp` when their last Pokémon falls to ¼ HP or less. See `src/engine/field/trainerLines.js`. `wildPartner` (trainer doubles only): a MonSpec for a wild Pokémon that fights beside the trainer's, in slot 1. The trainer sends their own one at a time into slot 0, and both must be beaten |
| `field` | `{}` | `{ weather, terrain, fishing, timeOfDay, place }`: `weather` (`RAIN`, `SUN`, `SANDSTORM`, `HAIL`, `FOG`, `SNOW`, `HARSH_SUN`, `HEAVY_RAIN`, `STRONG_WINDS`, `LIGHT_FOG`, `WIND`, `ASH`; any of them in any generation) is the weather the battle starts in, for good (character passes the map's); once the leads are out the battle says so ("It is raining."), before any switch-in ability. `terrain` is a data `BATTLE_TERRAIN` key (`UNDERWATER` powers the Dive Ball); `fishing: true` for a fishing encounter (Gen 2 Lure Ball); `timeOfDay`: `'morning'`, `'day'` or `'night'` for day/night friendship evolutions in `result.pendingEvolutions` (unset: they never come up); `place`: where the battle is, named as the party's `metLocation` is, for the friendship bonus below |
| `options.*` | | Each option's default comes from the ruleset's `options` when it sets one, else the default below |
| `options.canRun` | `type === 'wild'`, except boss battles | Boss battles (the boss format, or a boss Pokémon) are never escapable, like trainer battles. A raid follows `ruleset.raid.canRun` (default `false`), which this overrides |
| `options.canCatch` | `true` | `false`: wild Pokémon dodge every ball. Always `false` in a `ghost` battle |
| `options.alwaysCatch` | `false` | `true`: every ball thrown at a wild Pokémon catches, with no roll and three wobbles (pokefirered's Old Man tutorial, `BATTLE_TYPE_OLD_MAN_TUTORIAL`). Trainers still block balls |
| `options.exp` | `true` | `false`: no EXP, EVs or level-ups when a foe faints (link / Battle Frontier style battles) |
| `options.pokerus` | `true` | `false`: no Pokérus infection or spread after the battle (Gen 2+; pokeemerald RandomlyGivePartyPokerus / PartySpreadPokerus) |
| `options.whiteOut` | `true` | `false`: a loss leaves out the "whited out" text (a battle the story goes on from, such as FRLG's first rival battle) |
| `options.battleStyle` | `'set'` | The games' SHIFT / SET option. `'shift'`: in a single trainer battle, when the foe's Pokémon faints and the trainer has another, the engine says "{trainer} is about to use {pokemon}." and asks a `switch` request with `reason: 'shift'` before sending it out (ShiftOfferPhase). Not offered when the player's Pokémon fainted too or there is no one to switch to |
| `options.maxTurns` | `1000` | Battle ends in a draw when reached |
| `features` | `{}` | Battle features: single rules changed without changing the generation (`physicalSpecialSplit`, `useModernCritMultiplier`, `typeChart`, `criticalCapture` …). Unset ones follow the generation. See [BattleFeatures.md](BattleFeatures.md) |
| `dex` | none | The world's dex: a data DexSpec (data/docs/Dex.md) giving the world's species set and its changes to species data, evolutions and level-up learnsets. The engine builds it with data's `createDex` and carries it on `rules` (`{gen, features, dex}`). Battle species, moves learned on level-up and `result.pendingEvolutions` then follow the world. It is plain data, so a serialized battle keeps it |
| `options.extras` | off | `{ passives, bossSegments }`. `passives: true` gives every Pokémon its PokeRogue passive (bosses always have theirs; see [BattleTypes.md](BattleTypes.md#passives)). `bossSegments` turns on boss HP segments in any format (they are always on in `boss` and `raid`) |

**MonSpec:** `{ species, forme?, level, battleLevel?, moves: (name | id | { id, pp, ppUps })[], nature?, ability?, abilitySlot?, gender?, item?, teraType?, ivs?, evs?, hp?, status?, statusTurns?, nickname?, boss?, passive?, exp?, friendship?, traded?, pokerus?, ball?, personality?, tid?, sid?, shiny?, beauty? }`.
A stored Pokémon (data's `StoredMon`, data/docs/StoredMon.md) is a valid MonSpec as it is. Fields the engine doesn't
read (`pid` …) pass through unchanged: `result.party[i]` is the spec back with `level`, `exp`,
`hp`, `status` / `statusTurns`, `friendship`, `moves`, `evs` (when they changed), `item` and `pokerus` updated, so a
game can match it to its own record by its own id (`pid`).
Shininess is worked out as the games do (data `isShiny`: `personality` with `tid` / `sid` in Gen 3, the DVs in Gen 2,
never in Gen 1); a hand-written spec may set `shiny: true` / `false` instead, which wins.
EXP fields (player party): `exp` is the total EXP (default: the start of `level`; kept within the level); `friendship`
(default 70) rises on level-up; `traded: true` (another trainer's ID) boosts EXP ×1.5 with "a boosted"; `pokerus`
(`{ strain, days }`; a plain `true` still works) doubles EVs / stat exp when the Pokémon has or had it. After the
battle Pokérus may infect a party member and spread (Gen 2+, `options.pokerus`, event `pokemon:pokerus`); `ball` (`luxury_ball`: +1 friendship per level-up, Gen 3+) and `metLocation` (+1 too when it is `field.place`); `personality` (Wurmple, Tyrogue
... Gen 3) and `beauty` (Feebas) feed the pending-evolution check.
`battleLevel` is a level to fight at instead of `level` (level-matched battles): its stats and max HP, and all that asks
for a level in a move, go by it for the whole battle. EXP, level-ups, new moves and evolutions still follow `level`. `hp`
is at its own `level` both ways: it has the same share of its HP in the battle, and the result scales what is left back.
`boss: N` or `{ segments: N, actionsPerTurn? }` (N ≥ 2) makes the Pokémon a boss with N HP segments where segments
are on; an AI-controlled boss with `actionsPerTurn` (default: the ruleset's `boss.actionsPerTurn`, 1) acts that many times a turn. See
[BattleTypes.md](BattleTypes.md#boss-segments).
`ability` unset is the species' ability in `abilitySlot` (default `0`, the first); `gender` unset comes from the species' ratio: `GENDERLESS`, `FEMALE` for an
all-female species, else `MALE`. `teraType` is the type it Terastallizes into (default: its species' first type).
`forme`: one of the species' formes by name (`'ATTACK'`; data/docs/Dex.md "Formes"): its stats, types and pictures. Unset, or one the generation doesn't have, is the plain one.
`passive`: the PokeRogue passive where passives are on (an ability key or name; `false` = none); unset, the species'
own from PokeRogue's table. See [BattleTypes.md](BattleTypes.md#passives).
`ivs`/`evs` take `STATS` keys or camelCase (`attack`, `spAttack` …). Gen 1/2 specs may give `special` for both special
stats; IVs there are DVs (0–15) and the HP DV is derived. Abilities apply from Gen 3 and held items from Gen 2 by default; the `abilities` and `heldItems` [battle features](BattleFeatures.md) turn them on or off in any generation.

## Requests

**`commands`**: one entry per active player battler.

```js
{ kind: 'commands', turn, bag: [{ item, count, use, ppOne? }], ballTargets?: [battlerIndex], slots: [{
  slot, battlerIndex, side, name, struggle, canRun, canShift?, canTerastallize?, trappedBy?, continuing?, switchOptions: [partyIndex],
  moves: [{ moveIndex, id, name, type, category, pp, maxPp, target, disabled, reason,
    targets: [battlerIndex], targetPositions: [{ side, slot }], hiddenPower?: { type, power, category } }],
}] }
```

`hiddenPower` is on Hidden Power only: the type, power and category it has for this Pokémon (its `type` stays `NORMAL`, as the games show it). The category is by that type in Gen 2 and 3, and special from Gen 4 or with `physicalSpecialSplit`. The moves of `Battler.view()` carry it too.

A move's `type` is the one its user gives it now: Tera Blast shows the Tera type once its user has Terastallized, Raging Bull the Tauros's breed, Ivy Cudgel the mask's. A Stellar Tera Blast or Tera Starstorm shows its own type.

A trapped battler gets `switchOptions: []` and/or `canRun: false`; when a trapping ability does it, `trappedBy: { battlerIndex, ability }` names the holder (show pokeemerald's "X prevents escape with SHADOW TAG!"; a refused run or switch throws that text). `disabled` is true when the move can't be chosen; `reason` says why (`pp`, `disabled`, `torment`, `taunt`,
`belch` (no Berry eaten yet), `healBlock`, `gravity`, `throatChop`, `twice` (Gigaton Hammer or Blood Moon, used last turn), `imprison`, `encore`, `choice` (a Choice Band lock), or `null`). `canShift: true` marks a triple's edge slots, which may send `shift`. `canTerastallize` (the `terastallization` [battle feature](BattleFeatures.md), Gen 9) is the type the slot's Pokémon would Terastallize into (`'FIRE'`, `'STELLAR'` …: the spec's `teraType`, else its species' first type), while its trainer hasn't Terastallized one this battle; wild Pokémon never do. `struggle` is true when every move is disabled. `continuing: { moveIndex }` (Gen 1 partial trapping) means FIGHT continues the Wrap / Bind / Clamp / Fire Spin attack: any fight command is accepted and its `moveIndex` / `target` are ignored; switching and running are still offered. `targets` lists the choosable targets. Empty means no choice (self, spread, singles). `targetPositions[i]` is
the side and slot of `targets[i]`, for drawing the target picker; the command still sends `target: targets[i]`. With `player.trainers`, only `human` slots are listed (AI slots get their commands when the response comes in), each
entry carries `owner` (its trainer id), `switchOptions` lists that trainer's bench only, and with several trainers
each entry has its trainer's own `bag` instead of the top-level `bag`. Respond with
`{ commands: [...] }` (singles may send one command object; `slot` defaults to 0):

| Command | Shape |
|---|---|
| fight | `{ type: 'fight', slot, moveIndex, target?, terastallize? }`; `moveIndex: -1` is Struggle, allowed only when `struggle`. `terastallize: true` (only where `canTerastallize`, one slot per trainer): it Terastallizes after switches and items and before any move (`TerastallizePhase`, fastest first) |
| switch | `{ type: 'switch', slot, partyIndex }` |
| shift | `{ type: 'shift', slot }`: a triple's edge Pokémon swaps with the centre one (only where `canShift`; see [BattleTypes.md](BattleTypes.md)) |
| run | `{ type: 'run' }` (wild only; covers every slot) |
| item | `{ type: 'item', slot, item, target?, moveIndex? }`. `target` is the party index for medicine and PP items (default: the slot's Pokémon); `moveIndex` picks the move for Ether-type items |
| ball | `{ type: 'ball', slot, item, target? }` (`item`: a ball id such as `poke_ball`, any spelling). Throws `BattleError` when the bag has none, the ball doesn't exist in the generation (data `getBall`), or a wild battle has more than one foe standing. Allowed against a trainer, who blocks it. A horde whose ruleset has `horde.catchWhenOneLeft: false` puts `ballTargets` on the request while more than one stands: `target` must be one of them |

`bag` on the commands request lists usable items: `[{ item, count, use, ppOne? }]` (`ppOne: true` marks Ether-type
items, which need a `moveIndex`; `use`: `medicine`, `pp`, `stat`,
`escape` or `ball`; escape items appear in wild battles only, balls only when they exist in the generation).
Balls are listed under their data id (`poke_ball`) whatever the bag calls them (`Poké Ball`, `POKEBALL`). An item command throws `BattleError("It won't have any
effect.")` when it would do nothing; nothing is used up and the request stands. Items act before any move.

**The bag is the player's one inventory.** This matches the decomps, where the battle bag is the overworld bag opened
in a battle mode. The engine reads the game's bag directly and takes an item out of it the moment the item is used
(pokeemerald `RemoveBagItem`). There's no snapshot, and nothing to write back when the battle ends. Used items are
not refunded on a run or a loss. `player.bag` is either:

- a plain `{ potion: 3 }` object, which the engine changes in place, or
- an adapter over the game's bag: `{ list(): Iterable<[itemId, count]>, remove(itemId) }`, where `remove` takes one.

```js
// character: wrap the Vuex bag store
const bag = {
  list: () => ['items', 'medicine', 'pokeballs'].flatMap(k => store.state.bag[k].map(e => [e.id, e.quantity])),
  remove: id => store.commit('bag/USE_ITEM', id),
};
```

- **Whether an item can be picked here** is data's `battleUsage` flag: `'medicine'` items have `medicine`/`pp`
  effects, and `'other'` covers `stat`/`escape` effects and balls.
- **What it does** is its entry in data's `items/battle/battleEffects.js`. That's the same entry used out of battle (see
  `../data/docs/items.md`).
- **Held items aren't in the bag.** They ride on `MonSpec.item`, and one that's permanently consumed or stolen
  comes back in `result.party`.

**`switch`**: a replacement after a faint: `{ kind: 'switch', reason: 'faint', slots: [{ slot, options: [partyIndex] }] }`,
or for Baton Pass (`reason: 'batonPass'`, one slot; the newcomer keeps the passer's stat stages and some volatiles),
or for a move that switches its user out, such as U-turn (`reason: 'pivot'`, one slot; nothing is passed on, except Shed Tail's substitute),
or for Revival Blessing (`reason: 'revive'`, one slot: `options` are the fainted party members, and the pick comes
back with half its HP and stays on the bench).
Answer with `{ switches: [{ slot, partyIndex }] }`. `result.outcome` can also be `fled` (the wild Pokémon left).
With `player.trainers` each slot carries `owner` and offers its trainer's bench only; AI slots aren't asked.

Battle style SHIFT (`options.battleStyle: 'shift'`) adds an optional one: `{ kind: 'switch', reason: 'shift',
optional: true, player, incoming: { partyIndex, name }, slots: [{ slot: 0, options }] }`, after the "is about to use"
text. Answer `{ switches: [{ slot: 0, partyIndex }] }` to switch first (free: "X, come back!", "Go! Y!", then the
trainer sends `incoming` out), or `{ switches: [] }` to keep the Pokémon in. The scene asks
"Will {player} change POKéMON?" (YES / NO), then the party screen; cancelling either keeps the Pokémon in.

**`learnMove`**: a party Pokémon reached a level-up move with four moves known (ExpPhase, after a foe faints).

```js
{ kind: 'learnMove', partyIndex, battlerIndex /* -1 on the bench */, pokemon, moveId, moveName, moveType, moveCategory, movePp,
  moves: [{ index, id, name, type, category, pp, maxPp, forgettable }] }
```

The categories are the battle's own (`physicalSpecialSplit`), not the generation's.

Answer `{ forget: index }` to replace that move (the new move takes its slot with full PP), or `{ forget: null }` to
give the new move up. `forgettable: false` marks an HM (data `isHmMove`); forgetting it throws
`BattleError("HM moves can't be forgotten now")`, and the request stands. A move it already knows is never offered.
Several requests can follow one another (several moves at a level, several levels, several Pokémon).
The battler on the field uses the new move set straight away (not while transformed).
With `player.trainers` it carries `owner`; an AI trainer's Pokémon gives the move up without asking.

**`catch`**: a won wild raid with `raid.catchOnWin`: every human trainer with a ball gets one throw at the boss.

```js
{ kind: 'catch', pokemon: { species, name, level }, trainers: [{ owner, name, balls: [{ item, count }] }] }
```

Answer `{ catches: [{ owner, item }] }` (`item: null` passes), or `{ item }` when one trainer is asked. AI trainers
throw their first ball. Catches land in `result.catches` with `owner`.

**`safari`**: a turn of a Safari Zone battle (`config.safari`, [BattleTypes.md](BattleTypes.md#safari-zone)).

```js
{ kind: 'safari', turn, balls, pokemon /* its name */, commands: ['ball', 'bait', 'rock', 'run'] }
```

Answer `{ type }` with one of the commands.

**`end`**: `{ kind: 'end', result }`.

## BattleResult

```js
{ outcome: 'win' | 'lose' | 'run' | 'fled' | 'caught' | 'draw' | 'noSafariBalls', turns, seed,
  party: MonSpec[],          // player's party after battle (hp, pp, status)
  caught: null | { spec: MonSpec, ball, metLevel },   // outcome 'caught': the wild Pokémon with its HP, status, item
  money: 0,                  // win: prizeMoney + payDayMoney, to add to the player's money
  prizeMoney: 0,             // win: enemy.prizeMoney × prizeMultiplier
  payDayMoney: 0,            // win: Pay Day coins × prizeMultiplier
  prizeMultiplier: 1,        // 2 with an Amulet Coin on the player's side
  expGained: number[],       // EXP each party member gained, by party index
  faints: [{ partyIndex, cause, foe }],   // the party Pokémon that fainted in it and are still down (below)
  pendingEvolutions: [{ partyIndex, species, into, method, alsoCreates? }],
  catches: [{ spec, ball, metLevel, owner? }],
  safariBalls?: number,      // a Safari Zone battle: SAFARI BALLs left
  roamer?: { hp, status, statusTurns? },   // config.roamer: how the wild Pokémon left
  trainers?: [{ id, name, controller, party, expGained, faints, pendingEvolutions, caught }] }
```

**Several trainers:** with `player.trainers`, `result.trainers` holds each trainer's own party, EXP, evolutions
(party indexes within that trainer's party) and catches; the top-level `party`, `expGained` and `pendingEvolutions`
are the first human trainer's (or the first trainer's).

**Faints:** `cause` is the `damage` event's cause (Events.md). `foe` is `{ species, level, wild, ghost? }`: the foe
whose damage it was, else (poison, recoil, an ally's move) the first one it was facing. `wild` is false for a trainer's;
`ghost: true` means nobody had identified it.

**EXP:** `result.party` carries each Pokémon's new `level`, `exp`, `friendship`, `moves`, and `evs` once they changed
(Gen 1/2 stat exp is in `evs`, with `special` for both special stats). The engine never changes a species:
`pendingEvolutions` lists party Pokémon that levelled up during a won battle (or a catch, with the `catchExp` battle
feature) and now meet a level-up evolution (level,
friendship with `field.timeOfDay`, Tyrogue's stats, Wurmple's personality, Feebas's beauty; an Everstone blocks it from
Gen 2). Play each with EvolutionScene and apply it if not cancelled. `alsoCreates` is Shedinja for Nincada → Ninjask
(pokeemerald adds it when there's a free party slot and a Poké Ball). Stone, trade and item evolutions aren't listed.

**Money:** add `result.money` to the player's money. The engine prints the prize ("PLAYER got ¥N for winning!") and
Pay Day ("PLAYER picked up ¥N!") texts and doubles both for an Amulet Coin. It never charges money: on `lose` /
`draw` the game takes the blackout money itself (pokeemerald halves it in `DoWhiteOut`; FRLG and later go by badges).

**Pickup:** a won battle may give Pickup Pokémon a held item (the `item:pickup` event); it is in `result.party[i].item`.

**Catching:** the game adds each of `result.catches` (`{ spec, ball, metLevel }`, in order) to the party or the PC.
`result.catches` holds every catch whatever the outcome (a horde with `horde.catchWhenOneLeft: false` can catch some
and then be won or run from); `result.caught` is the one that ended the battle, when the outcome is `caught`. The engine
doesn't check for a full box (pokeemerald refuses the ball with "The BOX is full"): set `options.canCatch: false` or
leave balls out of the bag when there's no room.

## Events

See [Events.md](Events.md). Every state change carries its resulting values.

## EvolutionScene

Register `EvolutionScene` with the game (key `'EvolutionScene'`, or pass another key to the constructor) and launch it
over the running scene. It only presents the sequence; the caller applies the species change.

```js
import { BattleScene, EvolutionScene } from '@spriteworld/battle';
// game config: scene: [Preload, BattleScene, EvolutionScene]
this.scene.launch('EvolutionScene', {
  fromSpecies: 1, toSpecies: 2,          // national dex ids (required)
  fromName: 'Bulbasaur', toName: 'Ivysaur',
  shiny: false,                          // loads pokemon/front/shiny/<id>.png
  gender: null,                          // 'FEMALE': pokemon/front/female/<id>.png where there is one
  canCancel: true,                       // X / Esc / Backspace / pad B stops the morph
  music: true,                           // bgm/evolution-intro.ogg, evolution.ogg (looped during the morph), evolved.ogg
  skipAnimation: false,                  // true: no morph (character's "Skip animations" option)
  assets: { basePath: '/' },             // or legacy tilesetBaseUrl; '' = default
  onComplete: didEvolve => { … },        // once, after the fade-out
});
```

- **Asset root:** `assets.basePath`, else `tilesetBaseUrl`, else the consumer's `VITE_ASSETS_URL` (battle is compiled from
  source by the consumer's Vite, so this is the consumer's value; a `dist-lib` build bakes in battle's own env), else `/`.
  A missing sprite falls back to `pokemon/front/0.png`.
- **Flow:** "What? X is evolving!" (continues after 1.6 s or on confirm) → the jingle, 1.6 s → FireRed's animation, 16 s (the backdrop
  goes black, the Pokémon turns white over a burst of light, sparkles pour down, the old and new shapes grow and shrink
  in turns faster and faster, sparkles close in, a white flash) → "Congratulations! Your X evolved into Y!" → confirm → fade out. Cancelling (until the new shape has won) gives
  "Huh? X stopped evolving!". With `skipAnimation` the morph (with its music and sounds) is left out: the intro goes straight to
  the flash and "Congratulations!", and cancel works during the intro instead.
- **Events:** `game.events` emits `evolution-complete` with `{ didEvolve, fromSpecies, toSpecies }` just before `onComplete`.
- **Input:** Z / Enter / Space / click / pad A continue, and X / Escape / Backspace / pad B cancel. On-screen
  controls emit `UI_ACTION_EVENT` (`'confirm'` / `'cancel'`) on `game.events`, as they do for BattleScene (docs/UI.md).
  The scene brings itself to the top but does not block other scenes' input (character turns off `player_input` itself).
- **Dev harness:** `npm run dev`, then open `/?evolve=1,2` (flags: `shiny`, `locked` = no cancel, `quiet` = no music).
- **Sounds:** `se/mega_kick.ogg`, `bubble_beam.ogg`, `shiny.ogg` and `petal_dance.ogg`, one as each part of the animation
  starts, and `bgm/evolved.ogg` after the new form's cry. Any of them can be missing.
- **Pictures:** `battlescene/evolution/burst.png` and `sparkle.png` (from pokefirered, by character's
  `scripts/build-evolution-sprites.py`); without them the scene plays with the shapes alone.
- The animation is worked out frame by frame in `src/scenes/evolution/frames.js` and the data handling is in
  `sequence.js`, both without Phaser (unit-tested).

## BattleScene

```js
import { BattleScene, SCENE_KEY, VOLUME_KEY } from '@spriteworld/battle';
// game config: scene: [Preload, ..., BattleScene, EvolutionScene]
this.scene.start(SCENE_KEY, {          // 'BattleScene'
  battle: config,                      // BattleConfig above
  assets: { basePath: '/', background: 'field' },
  theme: 'auto',                       // per generation; or a key / theme object / { extends, windowSkin }
  speed: 1, textDelay: 900,
  effectiveness: false,                // the FIGHT menu and the target screen rate moves against the foe: true, or (species) => boolean
  ballButton: null,                    // {last, onThrow}: the quick ball button in wild battles (UI.md)
  moveInfo: false,                     // more about moves (priority, contact, crits…) in the FIGHT menu and the summaries
  moveAnimations: true,                // each move's own animation (Scene.md); false = the user only lunges
  damageNumbers: true,                 // the HP lost and gained, splashed on the Pokémon (Scene.md); false = off
  music: undefined,                    // by battle type; an object or false overrides
  bgm: undefined,                      // the battle track, already playing (startBattleMusic), to carry on with
  volume: undefined,                   // undefined = game.registry VOLUME_KEY, live
  fov: store.state.game.fov,           // character's FOV option (0–10): spreads the field on a big canvas
  formatText: text => text,            // applied to every message and the trainer's name (the game's placeholders)
  playerName: null,                    // a name to lead the player's ball tray (the replay viewer's); null = none
  onCatch: async (entry, ui) => { … }, // after a catch, before the end, with the scene still up (not for `scripted`)
  onComplete: result => { … },         // the BattleResult
});
this.game.events.once('battle-complete', result => { … }); // same result
this.game.registry.set(VOLUME_KEY, { music: 0.5, sfx: 1 }); // a settings menu: running scenes follow it
this.scene.get(SCENE_KEY).setFov(store.state.game.fov);     // an options change mid-battle (Scene.md, FOV)
```

- **Assets** under `basePath`: `battlescene/`, `pokemon/front|back[/shiny]|icons/`, `items/balls/`, `ui/types/`,
  `ui/categories/`, `ui/windows/`, `se/`, `bgm/`, `cries/` (the layout of `character/worlds/_base`). The page loads the theme's
  font (`font/gen3.woff2` as `Gen3`). See [Scene.md](Scene.md#assets-under-basepath).
- **Reuse:** `Window`, `Menu`, `MessageBox`, `addText`, `InputController` and the theme registry are exported, so the
  consumer's own menus can share the battle's look ([UI.md](UI.md)). So are the party and summary screens
  (`PartyScreen`, `SummaryScreen`, `LearnMoveScreen`, `MonCard`, `MonDetailPane`), which character's pause menu uses
  ([SharedPartyUI.md](SharedPartyUI.md)), and the battle's own `BagScreen` and `FightMenu`. `src/scenes/index.js` has the full list.

## The character side

character's wiring (the payload builders, result write-back, what's tested where and what isn't wired yet, such as
formats) is recorded in [character docs/BattleWiring.md](../../character/docs/BattleWiring.md).
