# Engine events

Every event has the shape `{ seq, turn, type, ...payload }`. `seq` starts at 0 and has no gaps; `turn` is the
turn it happened in (0 before the first turn). `start()` and `submit()` return the events since the previous
call, and `battle.log.all` keeps the full log. Every event that changes state carries the resulting values
(hp, stage, status, pp), so a renderer never has to recompute state.

**Naming:** `type` is lowercase kebab-case, with a colon between the namespace and the name:
`move:pp-change`, `item:double-prize`. A few cross-cutting events have no namespace (`message`, `request`,
`damage`, `heal`, `faint`, `transform`, `coins`). Payload fields are camelCase.

**Every event the engine emits is listed below.** `core/EventLog.test.js` fails when an `emit` in
`src/engine`, or an event from a set of random battles, is missing from this file or breaks the naming rule.

**Common payload fields:**
- `battlerIndex` is the field position, `slot * 2 + side`: 0 player slot 0, 1 enemy slot 0, 2 player slot 1,
  3 enemy slot 1. It is an id, not an array index: when the sides have different slot counts (horde, boss and
  raid) it has gaps, e.g. a 1v5 horde is 0 against 1, 3, 5, 7, 9; a raid is 0, 2, 4, 6 against 1.
- **Every event that names a battler also carries its `side` and `slot`**, so a renderer never decodes a
  `battlerIndex`. They are added in one place (`core/eventPositions.js`):

  | Field | Added |
  |---|---|
  | `battlerIndex` | `side, slot` (right after it) |
  | `target`, `source`, `from` | `targetSide, targetSlot`, `sourceSide, sourceSlot`, `fromSide, fromSlot` |
  | `targets: battlerIndex[]` | `targetPositions: [{ side, slot }]`, in the same order |

  `core/eventPositions.test.js` checks them against every event of a set of random battles.
- A Pokémon that isn't on the field (a benched target of a bag item or Heal Bell) has `battlerIndex: -1`, no
  `slot`, and is identified by `side` and `partyIndex`.
- `side` is 0 for the player, 1 for the enemy. `partyIndex` is the position in that side's party.
- `source` is the `battlerIndex` that caused the change, or `null` (then no `sourceSide` / `sourceSlot`).
- **Order:** when one action affects several battlers (a spread move's hits, Uproar waking sleepers, end-of-turn
  effects, battle-start abilities on a speed tie), their events come in field order: slot by slot, the player's
  battler first, which is ascending `battlerIndex` (pokeemerald's battler-id loops). Gen 2 end-of-turn effects
  go player side first (pokecrystal).
- `moveId`, `item`, `ability` are data ids (`thunderbolt`, `leftovers`, `INTIMIDATE`); `status` is a STATUS
  key, `tag` a VOLATILE key, `condition` a SIDE_CONDITION key.

The Phaser scenes' own `game.events` (`evolution-complete`, `battle-complete`) are in
[Integration.md](Integration.md).

## Battle flow

| Type | Payload |
|---|---|
| `battle:start` | `generation, format` (`single`, `double`, `triple`, `horde`, `boss`, `raid`, `sextuple`), `battleType` (`wild`, `trainer`), `layout: { player, enemy }` (slots per side), `sides: [{ index, name, wild, partySize, trainers? }]` (`trainers: [{ id, name, controller }]` on the player's side when `player.trainers` was given), `safari: { balls }` in a Safari Zone battle, `ghost: { unveiled }` in a ghost battle; always the first event |
| `turn:start` | — (empty payload) |
| `turn:end` | — (emitted after residual damage and the faints it caused, before the end-of-turn replacements: their `switch:in` events follow it; not emitted again after a refill) |
| `request` | `kind` (`commands`, `switch`, `learnMove`, `catch` (a won raid) or `safari` (a Safari Zone turn)). The engine is waiting for input; the full request is what `start` / `submit` return. A `switch` request carries `reason` `faint`, `batonPass` or `shift` (battle style SHIFT's optional offer, Integration.md) |
| `message` | `key` (a MESSAGES key in `text/messages.js`), `text` (the formatted English line) |
| `trainer:controller` | `trainer` (a player-side trainer id), `controller` (`human` or `ai`): `battle.setController` handed the trainer to a person or the AI (someone dropped out of a raid, or joined back). No text |
| `trainer:return` | `side` (1), `mid?`, `lines?`: the enemy trainer comes back on screen (the scene slides in `enemy.sprite`). At the end of a won or lost trainer battle, before "Player defeated X!" and their `enemy.text.defeat` line, or their `enemy.text.victory` line and the white-out. With `mid: true`, mid-battle to say the `enemy.text` lines named in `lines` (`start`, `firstDown`, `lastSwitchIn`, `lastLowHp`); the scene fades the enemy's Pokémon out meanwhile, and `trainer:leave` follows the lines. No text of its own |
| `trainer:leave` | `side` (1): after a mid-battle trainer line; the trainer slides off again and the enemy's Pokémon and boxes come back. No text of its own |
| `battle:end` | `outcome` (`win`, `lose`, `run` (the player ran, used a Poké Doll, Teleported, or the player's Pokémon was Roared away), `fled` (the wild Pokémon Teleported, was Roared away, or fled in the Safari Zone), `caught`, `draw`, `noSafariBalls` (the last SAFARI BALL missed)), `turns`; always the last event |

## Switching and fainting

| Type | Payload |
|---|---|
| `switch:in` | The battler view (`battlerIndex, side, partyIndex, name, species, speciesName, level, gender, shiny, exp, expLevel, expNext, hp, maxHp, status, types, stages, tags, moves: [{ id, name, pp, maxPp, type, target }]`) plus `slot`. `gender` is `MALE`, `FEMALE` or `GENDERLESS`; `exp` is the total EXP, `expLevel` / `expNext` the totals at the current and next level (equal at 100), for the EXP bar. `boss` and `passive` (the PokeRogue passive's key) only when it has one. Also emitted for Roar / Whirlwind replacements |
| `switch:shift` | `battlerIndex` (the new position), `from` (the old one), `side`, `slot`, `partyIndex`; `otherPartyIndex`: the ally it swapped with, or `null` for an empty centre. A triple's Shift command and auto-centring; preceded by "X moved to the center!" |
| `switch:out` | `battlerIndex, side, partyIndex`; `forced: true` (Roar / Whirlwind) or `batonPass: true` |
| `faint` | `battlerIndex, side, partyIndex` |
| `run:success` | `battlerIndex`; `item` when a Poké Doll or Fluffy Tail ended the battle |
| `run:fail` | `battlerIndex, attempts` (the side's run attempts so far) |

## Moves

| Type | Payload |
|---|---|
| `move:use` | `battlerIndex, moveId, moveName, moveType, targets: battlerIndex[]`; `continued: true` on a Gen 1 Wrap / Bind repeat turn (no PP spent, no accuracy roll) |
| `move:pp-change` | `battlerIndex, moveIndex, pp` (using a move, Spite, Grudge, Leppa Berry / Mysteryberry). From a bag item it also carries `side, partyIndex` |
| `move:hit` | `battlerIndex, target, moveId, moveType` (after `power` attrs: Hidden Power, Weather Ball …), `crit, effectiveness`. One per hit, also for Future Sight landing and hits on a Substitute |
| `move:miss` | `battlerIndex, target, moveId` (also Future Sight missing) |
| `move:no-effect` | `battlerIndex, target, moveId, reason` (`TYPE`, `LEVITATE`, `WONDER_GUARD`) |
| `move:fail` | `battlerIndex, moveId, reason`; per-target failures also carry `target`. `reason`: `noTarget`, `notImplemented` (the move has no attr list yet), `noEffect`, `substitute`, `ability` (Damp, Soundproof, Volt Absorb …), `attr` (an attr refused the move), `weather` (a damaging Fire move in heavy rain, a Water move in extremely harsh sunlight), or the `failMessage` key an attr set |
| `move:protected` | `battlerIndex, target, moveId` (Protect / Detect stopped it) |
| `move:call` | `battlerIndex, moveId` (Metronome, Mirror Move, Sleep Talk, Assist, Nature Power), `calledId`; the called move's "used" text and events follow |
| `move:bounce` | `battlerIndex` (the Magic Coat user, now using the move), `target` (the original user), `moveId`; the bounced move's events follow |
| `move:snatch` | `battlerIndex` (the snatcher, now using the move), `from` (the original user, who paid the PP), `moveId` |
| `move:slot` | `battlerIndex, moveIndex, moveId, pp, maxPp, permanent` (Mimic lasts until switch-out; Sketch is `permanent`) |

Order within a hit: `message` "X used Y!" → `move:pp-change` → `move:use` → `move:hit` → `damage` → crit /
effectiveness messages → (`faint` and its message after the move finishes).

## HP

| Type | Payload |
|---|---|
| `damage` | `battlerIndex, amount` (HP actually lost), `hp, maxHp, cause, source` |
| `heal` | `battlerIndex, amount` (HP actually gained), `hp, maxHp, cause, source`. From a bag item it also carries `side, partyIndex` |
| `substitute:damage` | `battlerIndex, amount, hp` (the Substitute's HP left; at 0 it fades and `volatile:remove` follows) |

`damage` causes:
- **Moves:** `move` (default), `recoil`, `crash` (Jump Kick), `explosion`, `memento`, `bellyDrum`, `substitute` (its HP cost), `curse` (Ghost Curse's cost), `painSplit`, `destinyBond`, `futureSight`.
- **Residual:** `poison`, `burn`, `leechSeed`, `liquidOoze`, `nightmare`, `curse`, `bind`, `weather`, `perishSong`, `spikes`.
- **Other:** `confusion`, `ability` (Rough Skin, Aftermath, Dry Skin / Solar Power in the weather, Bad Dreams).

`heal` causes:
- **Moves:** `move` (default: Recover, Rest …), `drain`, `leechSeed`, `ingrain`, `wish`, `painSplit`.
- **Items:** `item` (held items: Leftovers, berries, Shell Bell; and bag medicine), `revive` (Revive / Max Revive).
- **Abilities:** `ability` (Rain Dish, Dry Skin, Ice Body, Poison Heal, Regenerator).

### Boss segments

Only in a battle with boss segments (the `boss` and `raid` formats, or `options.extras.bossSegments`) and a
Pokémon whose spec has `boss` (see [BattleTypes.md](BattleTypes.md) "Boss segments").

| Type | Payload |
|---|---|
| `boss:segment-break` | `battlerIndex, segments` (the boss's HP bar segments), `shieldsLeft` (shields still up; 0 = the boss is on its last segment). One per shield, right after the `damage` that broke it. A wild boss's stat boosts follow after the action, as `stat:change` events with the usual text |

The `damage` before it is already clamped: a hit stops at the next shield. Battler views (`getState()`) carry
`boss: { segments, segmentIndex, actionsPerTurn }` for a boss (`segmentIndex` = shields left).

### Raids

Only in the `raid` format, from the ruleset's `raid` block (see [BattleTypes.md](BattleTypes.md) "Raids").
Each has its own text (ours: no Gen 1–3 game has raids).

| Type | Payload |
|---|---|
| `raid:turn-limit` | `turn, limit`: `turnLimit` turns are over and the boss still stands. The battle ends, `lose` |
| `raid:faint-limit` | `faints, limit`: `faintLimit` player-side Pokémon have fainted. The battle ends, `lose` |
| `raid:revive` | `side` (0), `partyIndex, hp, maxHp`, `owner` (with `player.trainers`): `reviveAfter` turns after fainting, the Pokémon is back with full HP and no status, at the end of a turn. A `switch:in` into its slot follows when that slot is empty |

## Status and stats

| Type | Payload |
|---|---|
| `status:set` | `battlerIndex, status, source` |
| `status:cure` | `battlerIndex, status` (the status that was cured). Heal Bell, Aromatherapy and bag items can cure benched Pokémon: those carry `side, partyIndex` |
| `volatile:add` | `battlerIndex, tag, source` |
| `volatile:remove` | `battlerIndex, tag`; also emitted when the source of BOUND / TRAPPED / INFATUATED, or the target of LOCK_ON, leaves the field |
| `stat:change` | `battlerIndex, stat, delta` (the change actually applied), `stage` (the new stage). Gen 1 `special` is reported as `spAttack` |
| `stat:set` | `battlerIndex, stages` (the full stage table after Psych Up / Belly Drum) |
| `stat:reset` | `battlerIndex` (Haze) |

## Battler changes

| Type | Payload |
|---|---|
| `types:change` | `battlerIndex, types` (Conversion, Conversion 2, Camouflage, Castform); species types come back on switch-out |
| `tera:activate` | `battlerIndex, teraType, types` (`BattleContext.terastallize`; `teraType` is a type key or `STELLAR`, `types` its types after, unchanged for Stellar). It lasts the battle: `switch:in` carries `teraType` from then on. From a fight command's `terastallize` (`TerastallizePhase`), and the Showdown replay page |
| `form:change` | `battlerIndex, form` (Castform: `SUNNY`, `RAINY`, `SNOWY`, `NORMAL`); a `types:change` comes just before it; reverts on switch-out |
| `transform` | `battlerIndex, target, species, types, stages, moves: [{ id, pp, maxPp }]` (Transform; reverts on switch-out) |
| `ability:change` | `battlerIndex, ability` (Role Play, Skill Swap, Trace: one per battler changed; reverts on switch-out) |
| `ability:show` | `battlerIndex, ability`, and `passive: true` when it is the Pokémon's PokeRogue passive: the ability popup, just before the ability's effect and text (Gen 3+) |

## Items

| Type | Payload |
|---|---|
| `item:use` | `item, battlerIndex` (the active battler whose turn it is), `side, partyIndex` (the Pokémon it was used on): the player used a bag item, or (`side: 1`) an enemy trainer used one of its `enemy.items` ([AI.md](AI.md)). Its effect follows: `heal`, `status:cure`, `move:pp-change`, `stat:change` / `volatile:add` / `side:add`, or `run:success` |
| `item:change` | `battlerIndex, item` (the new held item, or `null`), `reason` (`move` for Thief / Covet / Trick, `knockOff`, `recycle`), `permanent` (the party Pokémon keeps it after the battle) |
| `item:consume` | `battlerIndex, item`: a held item was used up (berries, White Herb, Berserk Gene …); no `item:change` is emitted for it |
| `item:double-prize` | `multiplier` (2): an Amulet Coin holder is on the player's side; `result.prizeMultiplier` reports it |
| `coins` | `amount, total` (Pay Day coins scattered so far; on a win `total` × `prizeMultiplier` is paid out, see `money:gain`) |
| `money:gain` | `source` (`prize`: the trainer's `enemy.prizeMoney`; `payDay`: the Pay Day coins), `amount` (after the Amulet Coin's ×2): money the player gets on a win, emitted by BattleEndPhase before its text. `result.money` is the sum, with `result.prizeMoney` / `result.payDayMoney` |
| `item:pickup` | `side` (0), `partyIndex, item`: Pickup found an item after a win; it is now that party Pokémon's held item (in `result.party`). No text |
| `pokemon:pokerus` | `side` (0), `partyIndex, pokerus` (`{ strain, days }`): after the battle, whatever the outcome, a party Pokémon caught Pokérus (the random infection, then the spread to neighbours; Gen 2+, `options.pokerus`). It is in `result.party`. No text |

## Catching

A `ball` command (CapturePhase). The ball is used up in every case. Text comes after the event.

After a won raid with `raid.catchOnWin` (RaidCatchPhase) every trainer with a ball throws one at the beaten boss:
the same events, each with `owner` (the trainer id), `side` (1) and `partyIndex` (the boss has left the field, so
`battlerIndex` and `target` are `-1`). `battle:end` with `win` follows the last throw.

| Type | Payload |
|---|---|
| `catch:throw` | `battlerIndex` (the thrower's slot), `ball` (`poke_ball` …), `target` (the wild battler, `-1` if none), `critical` (a critical capture: one wobble and one shake check follow; mainline shows no text); `blocked` (`trainer` or `dodged`, only when the ball won't reach the Pokémon: `catch:blocked` follows, and the scene bounces the ball off instead of drawing the Pokémon in) |
| `catch:blocked` | `ball, reason`: `trainer` ("The TRAINER blocked the BALL!" / "Don't be a thief!") or `dodged` (`options.canCatch: false`; `target`). Nothing else follows. The scene shows only its text: the throw before it (`blocked` set) has the animation |
| `catch:shake` | `target, shake` (1–3): one per wobble, before the result |
| `catch:fail` | `target, ball, shakes` (0–3), `critical`: it broke free; the wobble count picks the text |
| `catch:success` | `target, ball, species`, `critical` (the caught spec's species: Ditto for a transformed Pokémon in Gen 1/2), `remaining` (only when other wild Pokémon still stand: a horde with `horde.catchWhenOneLeft: false`; the caught one leaves the field and the battle goes on). Otherwise `battle:end` with `caught` follows. With the `catchExp` battle feature the caught Pokémon's `exp:gain` (and any `level:up`, `move:learned`) come first |

## Safari Zone

SafariPhase (`config.safari`, [BattleTypes.md](BattleTypes.md#safari-zone)). A thrown SAFARI BALL is `safari:balls`, then
the catching events above with `ball: 'safari_ball'`. No Pokémon of the player's is out, so `battlerIndex: 0` is the player.
A wild Pokémon that flees is `run:success` with its `battlerIndex`, then `battle:end` with `fled`.

| Type | Payload |
|---|---|
| `safari:balls` | `balls`: SAFARI BALLs left, as one is thrown |
| `safari:throw` | `battlerIndex` (0), `target`, `thrown` (`bait` or `rock`). The text comes before the event |
| `safari:reaction` | `battlerIndex` (the wild Pokémon), `reaction` (`watching`, `angry` or `eating`): it stayed. The text comes before the event |

## Ghosts

A `config.ghost` battle ([BattleTypes.md](BattleTypes.md#ghosts)). While the wild Pokémon is unidentified its `switch:in`
has `ghost: true` and the name `GHOST`.

| Type | Payload |
|---|---|
| `ghost:unveil` | the battler's whole view, as in `switch:in` but without `slot`: the SILPH SCOPE shows what it is, before the player's send-out |

## EXP and level-ups

ExpPhase, after a foe's `faint` (unless `options.exp: false`). Party Pokémon get their share in party order
(Gen 3 prints a participant's and an Exp. Share holder's part as one line). `partyIndex` names the party
member; `battlerIndex` is `-1` for one on the bench. Text comes before each event.

| Type | Payload |
|---|---|
| `exp:gain` | `partyIndex, battlerIndex, amount, boosted` (traded / trainer / Lucky Egg: "a boosted"), `exp` (the new total, capped at level 100's), `level` (still the old level), `expLevel` / `expNext` (the EXP bar's ends at that old level). EVs (Gen 3) or stat exp (Gen 1/2) are added at the same time and show up in `result.party` |
| `level:up` | `partyIndex, battlerIndex, oldLevel, level, oldStats, stats` (`{ hp, attack, defense, spAttack, spDefense, speed }`, plus `special` in Gen 1), `hp, maxHp`: HP rises by the max-HP gain; `exp, expLevel, expNext` for the EXP bar at the new level. Gen 3: one per level; Gen 1/2: one for the final level |
| `move:learned` | `partyIndex, battlerIndex, moveId, moveName, moveSlot` (0–3), `forgotMoveId` (or `null`), `moves: [{ id, name, pp, maxPp }]` (the new move set). Follows a `learnMove` request when the Pokémon already knew four |
| `move:not-learned` | `partyIndex, battlerIndex, moveId, moveName`: the player gave the new move up |
| `evolution:pending` | `partyIndex, species, into, method`, `alsoCreates` (Ninjask's Shedinja): one per entry of `result.pendingEvolutions`, just before `battle:end` (a win, or a catch with `catchExp`) |

## Weather, side and slot conditions

| Type | Payload |
|---|---|
| `weather:set` | `weather, turns` (`null` = permanent), `source`. `weather` is a data `WEATHER` key: `RAIN`, `SUN`, `SANDSTORM`, `HAIL`, `SNOW`, `FOG`, `HARSH_SUN`, `HEAVY_RAIN`, `STRONG_WINDS` |
| `weather:tick` | `weather, turns` (turns left, `null` = permanent) |
| `weather:end` | `weather`. A primal weather also ends when no battler with its ability is left on the field (after a switch-out or faint) |
| `side:add` | `side, condition, turns` (or `null`), `layers` (Spikes, or `null`), `source` |
| `side:end` | `side, condition` (wore off, or Rapid Spin / Brick Break) |
| `slot:add` | `battlerIndex, effect` (`FUTURE_SIGHT`, `WISH`), `turns, source`: an effect on a field position, which stays when the battler there switches |
| `slot:remove` | `battlerIndex, effect` (it landed or came true) |

## Planned

Not emitted yet. Names follow the same rule.

| Types | Now |
|---|---|
| `trainer:intro`, `trainer:send-out` | Trainers send out through `switch:in` (start of battle and replacements); the intro is the scene's text |
| `status:activate`, `volatile:activate` | Sleep, confusion, charging and recharging are messages |
