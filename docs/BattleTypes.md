# Battle types

A battle is chosen by two BattleConfig fields: `format` and `type` (`wild` or `trainer`). Each format is a field
layout in data's `FORMAT_LAYOUT` (`battleEnums.js`): slots per side and adjacency. Which formats a battle may use, and
with which battle types, is the battle ruleset's call ([Rulesets](#rulesets)). `normalizeConfig` (`src/engine/config.js`) rejects anything else with a `BattleError`
before the battle starts, and puts the slots in `config.layout`.

| Format | Player v enemy | Battler indexes | Wild | Trainer | Default rulesets |
|---|---|---|---|---|---|
| `single` | 1v1 | 0 v 1 | 1 enemy Pokémon | 1–6, one at a time | every gen |
| `double` | 2v2 | 0, 2 v 1, 3 | 1–2 (an engine extension: Emerald has no wild doubles) | 1–6, two on the field | Gen 3+ |
| `triple` | 3v3 (not rotation) | 0, 2, 4 v 1, 3, 5 | 1–3 | 1–6, three on the field | Gens 5–6 |
| `horde` | 1v5 | 0 v 1, 3, 5, 7, 9 | 1–5 | — | Gen 6 |
| `boss` | 2v1 | 0, 2 v 1 | 1 boss | 1–6, one at a time | none |
| `raid` | 4v1 | 0, 2, 4, 6 v 1 | 1 boss | — | none |
| `sextuple` | 6v6 | 0, 2 … 10 v 1, 3 … 11 | 1–6 | 1–6, all on the field | none |

```js
new Battle({ generation: 3, format: 'double', type: 'trainer', seed: 7,
  player: { name: 'RED', party: [...], bag: { potion: 2 } },
  enemy: { name: 'BLUE', party: [...] } });
```

"Default rulesets" is where a generation's mainline ruleset allows the format; boss, raid and sextuple are ours, so
a world ruleset (or the test tools' `TEST_RULESET`) has to allow them.

`sextuple` is our own format (no game has it): with the six-Pokémon party cap, every Pokémon of both sides is on the
field from the start, so there are no switches or replacements, only fainting.

**Horde, boss, raid and sextuple** run on the doubles rules, generalised
to any number of slots: every battler can reach every other, one-target moves pick from every other battler, spread
moves hit every foe in field order, and the spread and screen cuts apply whenever more than one defender is up.

**Triples** follow Gen 5 / Showdown:
- **Adjacency (`line`):** allies next to each other, and the foes a Pokémon faces: the left edge (0) reaches the centre
  ally (2) and the foes 3 and 5, not the far foe (1). The centre reaches everyone.
- **Reach:** `NEAR_*` and spread `ALL_NEAR_*` moves (Tackle, Surf, Earthquake …) reach adjacent battlers only. Moves that
  reach anyone (`OTHER`: Aerial Ace, Fly, Water Pulse, Aura Sphere …) and `ALL_ENEMIES` / `ALL_OTHERS` don't care. A
  pick out of reach goes to a random foe in reach; with none, "But there was no target…". Follow Me, Lightning Rod,
  Pressure, Intimidate, Trace and the trapping abilities act only within reach.
- **Shift** (`{ type: 'shift', slot }`; the request marks edge slots `canShift`): the Pokémon swaps places with the
  centre ally (or moves to an empty centre) instead of acting, ordered like a priority-0 move. Trapping doesn't stop
  it. Its effects go with it; slot effects (Future Sight, Wish) stay with the position. "X moved to the center!",
  `switch:shift`.
- **Auto-centring:** at the start of a turn, when each side has one Pokémon left in all and the two can't reach each
  other, both move to the centre.

A horde (or any other wild side of three or more) opens with "A horde of wild POKéMON appeared!"; boss battles can't be fled, like trainer battles, and a raid offers RUN only when its ruleset says so ([No escape](#boss-segments)). The
dev harness has a preset for each ([TestHarness.md](TestHarness.md)), and the fuzz plays all of them (raids also
with one trainer per slot, human or AI, dropping out and joining back).

**Boss and raid bosses have HP segments** (below). Which formats a battle may use is the world's battle
**ruleset** ([Rulesets](#rulesets)). Raids have one trainer per slot, each played by a person or the AI, and their
own rules ([Raids](#raids)).

Not supported or planned: rotation battles, Battle Tower / Frontier rule sets, link battles. Multi
battles work on the player's side only (`player.trainers` in a double, [Raids](#raids)); the enemy side has one
trainer.

## Safari Zone

`safari: { balls = 30, fleeRate, noRoom = false }` makes a wild single a Safari Zone battle (pokefirered). No Pokémon of the
player's comes out, so `player.party` may be empty. Each turn is one `SafariPhase` in place of the command, move and
end-of-turn phases. Its request is `{ kind: 'safari', turn, balls, pokemon, commands }`, answered with `{ type }`:

| Command | What it does |
|---|---|
| `ball` | Throws a SAFARI BALL (×1.5) at the catch rate bait and rocks have made it. Missing with the last one ends the battle (`noSafariBalls`). Refused with "The BOX is full! You can't catch any more!" when `noRoom` is set |
| `bait` | Halves the catch rate and makes it likelier to stay for 2–6 turns |
| `rock` | Doubles the catch rate and makes it likelier to flee for 2–6 turns |
| `run` | Always works, without a word |

Then the wild Pokémon flees (`fled`) or stays. It makes up its mind before the player chooses, so bait or a rock
changes the odds from the next turn on. The numbers are data's `Mechanics.safari*` (data `docs/BattleRules.md`).
`fleeRate` defaults to the species' own. `result.safariBalls` is the number left.

## Ghosts

`ghost: { unveiled = false }` makes a wild single one of Pokémon Tower's ghosts (pokefirered `BATTLE_TYPE_GHOST`). Until
it is identified the wild Pokémon is "GHOST": its `switch:in` and `getState()` view carry `ghost: true`, no gender, no
types and no shininess (`species` is there, for loading its sprite).

- **Unidentified** (no SILPH SCOPE): the player's Pokémon "is too scared to move!" and the ghost only says "Get out……",
  so nobody uses a move or PP. Running always works. Intimidate and Trace don't act, and weather doesn't hurt the ghost.
- **`unveiled: true`**: "SILPH SCOPE unveiled the GHOST's identity!" and a `ghost:unveil` event come before the player's
  Pokémon is out. From then on it is an ordinary wild battle.
- Either way it dodges every ball (`options.canCatch` is `false`).

## A wild Pokémon beside a trainer

`enemy.wildPartner: <spec>` puts a wild Pokémon beside a trainer's, in a trainer double (our own rule; no game has it). It
takes slot 1 ("Wild X joined in!") and is named "Wild X"; the trainer sends their own Pokémon out one at a time in slot 0.
Both have to be beaten. The trainer blocks every ball, there is no running, and it isn't in the trainer's ball tray, bench or lines.
The `wild` AI preset plays it, whatever `enemy.ai` says ([AI.md](AI.md)).

## Roaming Pokémon

`roamer: true` makes the Pokémon of a wild single flee instead of choosing a move (pokefirered `AI_Roaming`; outcome
`fled`, `WildFleePhase`). It goes at priority 0 by Speed, so a faster Pokémon, a priority move, a ball or an item gets
in first. It stays and fights while it can't leave: Mean Look, a binding move, Ingrain, or a foe's Shadow Tag, Arena Trap or (a
Steel type) Magnet Pull.
Mean Look used just before it would have fled gives "Can't escape!".

`result.roamer` is `{ hp, status, statusTurns? }`, whatever the outcome: the game keeps them for the next meeting.

## Config rules

| Rule | Error |
|---|---|
| `format` is a `FORMAT_LAYOUT` id | `Unknown format "…" (single, double, triple, horde, boss, raid, sextuple)` |
| `type` is `wild` or `trainer` | `Unknown battle type "…"` |
| The [ruleset](#rulesets) allows the format (default: the generation's mainline formats) | `The battle ruleset doesn't allow triple battles (allowed: single, double)` |
| The ruleset allows the format against the battle type (`horde` and `raid` are wild only by default) | `A horde battle can't be a trainer battle` |
| `ruleset` is a valid ruleset | the data error, e.g. `ruleset.formats: unknown format "rotation" (…)` |
| `safari` is for wild singles only | `safari is for wild single battles` |
| `ghost` is for wild singles only, and not with `safari` | `ghost is for wild single battles` |
| `roamer` is for wild singles only, and not with `safari` | `roamer is for wild single battles` |
| `safari.balls` is a whole number ≥ 1, `safari.fleeRate` 0–255 | `safari.balls must be a whole number ≥ 1` / `safari.fleeRate must be a whole number 0–255` |
| `enemy.wildPartner` is for trainer doubles only | `enemy.wildPartner is for trainer doubles` |
| `player.trainers` lists 1 trainer or one per slot, with no `player.party` or `player.bag` beside it ([Raids](#trainers-and-controllers)) | `player.trainers must list 1 or 4 trainers (one per slot)` / `Give player.trainers (each with its party and bag) or player.party, not both` |
| `player.badges` lists badge numbers 1–8 | `player.badges must be a list of badge numbers 1–8` |
| `enemy.prizeMoney` is a whole number ≥ 0, for trainer battles only | `enemy.prizeMoney must be a whole number ≥ 0` / `enemy.prizeMoney is for trainer battles` |
| `enemy.items` is for trainer battles only, at most 4 | `enemy.items is for trainer battles` / `enemy.items holds at most 4 items (got 5)` |
| `enemy.text` has known keys (`start`, `firstDown`, `lastSwitchIn`, `lastLowHp`, `defeat`, `victory`), each a string or strings | `enemy.text.…: unknown (…)` / `enemy.text.… must be a string or strings` |
| `options.battleStyle` is `shift` or `set` | `options.battleStyle must be shift or set` |
| `features` are valid battle features | the data error ([BattleFeatures.md](BattleFeatures.md)) |
| `player.party` and `enemy.party` have at least one Pokémon (`player.party` may be empty in a Safari Zone battle) | `player.party is required` / `enemy.party is required` |
| A wild party fits on the field (the format's enemy slots: 1 in singles, 2 in doubles, 5 in a horde). A wild side has no trainer to send in more | `A wild single battle has at most 1 enemy Pokémon (got 2)` |
| `player.bag` maps item ids to counts, or is a `{ list, remove }` bag | `player.bag must map item ids to counts or be a { list, remove } bag` |

The player party may be any size, including one Pokémon in a double battle (the second slot stays empty; the same for
the other formats). A
trainer party may also have one Pokémon in a double battle. Fainted party members (`hp: 0`) are skipped
when the leads are picked.

## Rulesets

A battle **ruleset** is the world's say over battle formats: which formats its battles may use, against which battle
types, default battle options, and per-format settings. It is plain data passed as `config.ruleset` (character passes one only to
let hordes in: `hordeRuleset` in its `src/battle/toBattleConfig.js`); data's `Mechanics.resolveRuleset(generation, overrides)` merges it onto the
generation's default and checks it, and the engine keeps the frozen result as `battle.ruleset`. Battle features
([BattleFeatures.md](BattleFeatures.md)) stay the switch for single rules; a ruleset doesn't change how a move works.

```js
new Battle({ generation: 3, format: 'triple', type: 'trainer', ruleset: {
  formats: ['single', 'double', 'triple', 'horde'], // replaces the default list
  formatTypes: { horde: ['wild'] },                 // replaces the named formats' types
  options: { maxTurns: 500 },                       // defaults for config.options
  horde: { catchWhenOneLeft: true },
  boss: { actionsPerTurn: 2 },
  raid: { turnLimit: 10, faintLimit: 4, reviveAfter: 1 },
}, player, enemy });
```

| Field | Default | Effect |
|---|---|---|
| `formats` | the generation's mainline formats: Gens 1–2 `single`; Gens 3–4 + `double`; Gen 5 + `triple`; Gen 6 + `triple`, `horde`; Gen 7+ `single`, `double`. `boss`, `raid` and `sextuple` are never on by default | Formats a battle may use (data `Mechanics.ALL_FORMATS` lists them all) |
| `formatTypes` | `horde` and `raid`: `['wild']`; the rest `['wild', 'trainer']` | Battle types each format allows |
| `options` | `{}` | Defaults for the battle's `options` (`canRun`, `canCatch`, `alwaysCatch`, `exp`, `pokerus`, `whiteOut`, `battleStyle`, `maxTurns`, `extras` key by key); the battle's own `options` override them |
| `horde.catchWhenOneLeft` | `true` | `true`: a ball can be thrown once one horde Pokémon is left standing (balls are refused while more are). `false`: a ball can be thrown at any of the horde's Pokémon. While more than one stands, the commands request carries `ballTargets` (their battlerIndexes) and the `ball` command needs a `target` from it. A Pokémon caught while others stand leaves the field (its slot stays empty) and the battle goes on; catching the last one ends it as `caught`. Every catch is in `result.catches` |
| `boss.actionsPerTurn` | `1` | Actions a turn for a boss whose spec doesn't set its own `boss.actionsPerTurn` ([Boss segments](#boss-segments)) |
| `raid.canRun` | `false` | RUN is offered in a raid (`options.canRun` overrides it). Running leaves the raid: it always works, outcome `run` |
| `raid.turnLimit` | `null` (none) | The raid is lost at the end of this turn if the boss still stands (`raid:turn-limit`) |
| `raid.faintLimit` | `null` (none) | The raid is lost once this many player-side Pokémon have fainted, revivals included (`raid:faint-limit`) |
| `raid.reviveAfter` | `null` (never) | A fainted Pokémon comes back with full HP and no status at the end of the turn this many turns after it fainted (`0`: that same turn), into its slot if empty (`raid:revive`) |
| `raid.catchOnWin` | `true` | After a won wild raid every trainer with a Poké Ball gets one throw at the boss ([Raids](#raids)) |

Unknown keys, formats, battle types and bad values throw (a `BattleError` from the engine). The test tools (the
`BattleHarness`, the fuzz and the dev harness) use `TEST_RULESET` (`src/engine/testing/testRuleset.js`), which allows
every format in any generation. Multi-slot formats in Gens 1–2 run, but their rules were written for singles
([Generations.md](Generations.md#battle-formats)); the fuzz plays every format in Gens 1–3.

## Wild and trainer battles

| | Wild | Trainer |
|---|---|---|
| Intro text | "Wild X appeared!" / "Wild X and Y appeared!" / "A horde of wild POKéMON appeared!" (three or more); the wild Pokémon appear with no send-out line | "BLUE would like to battle!", then "BLUE sent out X!" for each lead (`enemy.name`, default `TRAINER`) |
| Enemy name in text | "Wild X" | "Foe X" |
| Enemy replacements | None; the battle is won when every wild Pokémon has fainted | The next healthy party member, in party order, at the end of the turn ("BLUE sent out Y!"), or with the `switching` AI flag the best matchup on the bench. In a single with `options.battleStyle: 'shift'` the player hears who comes next and may switch first (`ShiftOfferPhase`, a `switch` request with `reason: 'shift'`). With that flag the AI also switches out voluntarily ([AI.md](AI.md)) |
| Running | Allowed (`options.canRun`, default `true`). One attempt per turn for the whole side, using the gen's escape formula (Gen 3: Smoke Ball and Run Away always escape). A trapped Pokémon (Mean Look / Spider Block, Wrap and the other binding moves, Ingrain, a foe's Shadow Tag, Arena Trap unless it flies or levitates, Magnet Pull on a Steel type) has `canRun: false` and no `switchOptions` (from Gen 6 a Ghost type is never trapped); Gen 3+ Smoke Ball and Run Away still run (not switch) | Never: a `run` command throws `BattleError` ("Can't run from this battle"). `canRun: true` in the config doesn't change this |
| Poké Doll / Fluffy Tail | Ends the battle (`outcome: 'run'`) | Left out of `request.bag`; using one throws |
| Roar / Whirlwind | Gen 1–2: the level check, then the battle ends. Gen 3: the level check, then the battle ends with no text. The outcome is `run` when the player's Pokémon is blown away, `fled` when the wild one is | Gen 1: "X is unaffected!". Gen 2: drags out a random benched Pokémon if the user moved last. Gen 3: the level check, then a random benched Pokémon. Fails with no benched Pokémon |
| Teleport | Flees: `run` for the player, `fled` for the wild Pokémon (per-gen checks in data's `TeleportAttr`). Gen 8 on: the player's Pokémon switches out instead | "But it failed!"; Gen 8 on: the user switches out |
| Beat Up (Gen 2) | A wild user strikes once with its own Attack | One strike per healthy party member |
| Win text | — | "Player defeated BLUE!" |
| Catching | A `ball` command; needs exactly one wild Pokémon standing (a horde refuses the throw until one is left, unless the ruleset's `horde.catchWhenOneLeft: false` lets the ball be aimed at any of them). `options.canCatch: false` makes every ball miss ("It dodged the thrown BALL!") | The trainer blocks the ball ("Don't be a thief!"); the ball is still used up |
| Prize money | — | `enemy.prizeMoney` (the game works it out) × 2 for an Amulet Coin: "PLAYER got ¥N for winning!" after the win text; `result.prizeMoney` |
| Pay Day | "PLAYER picked up ¥N!" on a win (× 2 for an Amulet Coin); `result.payDayMoney` | Same, after the prize |
| Money on a loss | Left to the game (the blackout money) | Same |
| Enemy AI | `enemy.ai` / `aiFlags` (default `random`); a wild Pokémon never switches or uses items | Same; trainers can also switch and use `enemy.items` (up to 4, pokeemerald's rules) when their AI preset or `aiFlags` turn that on (`random` doesn't); see [AI.md](AI.md) |

## Single and double battles

| | Single | Double |
|---|---|---|
| Field | `battlerIndex` 0 (player) and 1 (enemy) | 0 / 2 for the player's slots 0 / 1, 1 / 3 for the enemy's. Events also carry each battler's `side` and `slot` |
| Leads | The first healthy party member on each side | The first two healthy party members |
| `commands` request | One slot | One slot per active player Pokémon. Each move lists the `targets` it can be aimed at |
| Targeting | Always the one foe; no `target` needed | `target` picks a battler for one-target moves (`OTHER`, `NEAR_ENEMY`, `NEAR_ALLY` …); spread moves hit every foe (`ALL_NEAR_ENEMIES`) or every other battler (`ALL_NEAR_OTHERS`) |
| Fainted target | The move fails ("But there was no target…") | A one-foe move aimed at a fainted foe hits the other foe; the `retargetFaintedTargets: false` [battle feature](BattleFeatures.md) makes it fail instead |
| Spread damage | — | ×1/2 when both defenders are standing (pokeemerald); ×3/4 with the `useModernSpreadMultiplier` [battle feature](BattleFeatures.md) |
| Reflect / Light Screen | ×1/2; "Ally's REFLECT raised DEFENSE!" | ×2/3 with two defenders on the field; "… raised DEFENSE a little!" when the side has two Pokémon out |
| Follow Me, Helping Hand | Follow Me succeeds but changes nothing; Helping Hand fails (no partner) | Follow Me draws the foes' one-foe moves for the turn; Helping Hand gives the partner's next move ×1.5 |
| Lightning Rod | Nothing | Gen 3: a one-target Electric move whose chosen target hasn't got Lightning Rod goes to the user's foe with Lightning Rod that is earliest in the turn's order, after "X used Y!": "Foe MANECTRIC's LIGHTNING ROD took the attack!". It hits normally (no Gen 3 immunity). Follow Me comes first; a move another move called (Metronome) isn't drawn; an ally's Lightning Rod doesn't draw. Feature `abilityGen`: from 4 an ally's draws too; from 5 the holder absorbs the move with Sp. Atk +1 |
| Pressure | +1 PP | +1 PP per Pressure battler the move targets: every other battler for `ALL_NEAR_OTHERS`, every foe for spread and foe-side moves, else the one target after Follow Me, Lightning Rod and fainted-target retargeting: `MovePhase.planTargets` works the targets out before PP is paid, like pokeemerald `HandleAction_UseMove` (`Cmd_ppreduce` reads `gBattlerTarget`) |
| Faint replacement | One `switch` request | A `switch` request with one entry per empty slot the player can fill |
| Running | — | One `run` command covers both slots |

What each `MOVE_TARGET` can pick and hits from each doubles position is pinned down in
`src/engine/moves/targeting.test.js` (the targeting tables).

## Generations

| | Gen 1 | Gen 2 | Gen 3 |
|---|---|---|---|
| Formats (default [ruleset](#rulesets)) | single | single | single, double |
| Wild escape | Gen 1 formula | Gen 2 formula | pokeemerald formula, Smoke Ball, Run Away |
| Held items, abilities | — | items | items, abilities |

See [Generations.md](Generations.md) for the per-gen rule differences inside a battle.

## Outcomes

| `result.outcome` | When |
|---|---|
| `win` | Every enemy Pokémon has fainted |
| `lose` | Every player Pokémon has fainted ("PLAYER is out of usable POKéMON! PLAYER whited out!"), or a raid reached its turn or faint limit |
| `draw` | Both sides ran out on the same action (Explosion, Destiny Bond, Perish Song), or `options.maxTurns` (1000) was reached |
| `run` | Wild only: the player ran, used a Poké Doll / Fluffy Tail, Teleported, or had a Pokémon Roared away; or left a Safari Zone battle, or a raid with `raid.canRun` |
| `fled` | Wild only: the wild Pokémon Teleported or was Roared away, a roaming Pokémon fled, or one in the Safari Zone did |
| `noSafariBalls` | Safari Zone only: the last SAFARI BALL missed |
| `caught` | Wild only: a ball caught the wild Pokémon. `result.caught` is `{ spec, ball, metLevel }`. `result.catches` lists every catch of the battle in order, whatever the outcome (several in a horde with `horde.catchWhenOneLeft: false`, where a battle won or run from can still have catches) |

## Options

| Option | Default | Effect |
|---|---|---|
| `options.canRun` | `type === 'wild'`, except boss battles; a raid: `raid.canRun` | `false` makes a wild battle unescapable (scripted encounters). It never makes a trainer battle or a `boss`-format battle escapable; in a raid it overrides `raid.canRun` |
| `options.canCatch` | `true` | `false`: wild Pokémon dodge every ball (pokered's ghost Marowak); the ball is used up. Always `false` with `ghost` |
| `options.alwaysCatch` | `false` | `true`: every ball catches, with no roll (pokefirered's Old Man tutorial) |
| `options.exp` | `true` | `false`: no EXP, EVs or level-ups |
| `options.pokerus` | `true` | `false`: no Pokérus roll and spread after the battle (Gen 2+) |
| `options.whiteOut` | `true` | `false` leaves the "whited out" text out of a loss (pokefirered's early rival battle) |
| `options.battleStyle` | `'set'` | `'shift'`: in a single trainer battle the player may switch before the trainer sends its next Pokémon |
| `options.maxTurns` | `1000` | The battle ends in a draw after this many turns |
| `options.extras` | off | PokeRogue extras: `passives` ([Passives](#passives)), `bossSegments` ([Boss segments](#boss-segments); on anyway in `boss` and `raid`). With all off the event log is identical to plain mainline. Single generation rules (critical captures in Gen 3/4, the physical/special split …) are [battle features](BattleFeatures.md) |

## Boss segments

PokeRogue's boss health bars (a PokeRogue extra; no main-series game has them). The rules are data's
`Mechanics.bossSegment*` (data/src/mechanics/bossSegments.js); the engine side is `src/engine/field/bossSegments.js`.

- **On** in the `boss` and `raid` formats, and in any format with `options.extras.bossSegments: true`. Elsewhere a
  spec's `boss` is ignored.
- **Which Pokémon:** a MonSpec with `boss: N` or `boss: { segments: N, actionsPerTurn? }`, N ≥ 2 (1 or 0 = not a boss; capped at its max
  HP). There is no default: a boss-format Pokémon without `boss` has one ordinary bar. Either side can have bosses.
- **Shields:** the HP bar is split into N equal segments; every segment but the last is a shield.
  `battler.boss = { segments, segmentIndex, actionsPerTurn }`, where `segmentIndex` is the shields left (also on
  the battler view).
  A boss that starts part-damaged (`hp`) starts with the shields above its HP already gone.
- **Damage:** a hit stops at the current segment's boundary and breaks that shield. Damage past the boundary is
  wasted unless the overflow is big: 2 segments' worth breaks one more shield, 4 two more, 8 three more
  (⌊log2(overflow / segment HP)⌋, capped at the shields left, so only a huge hit can KO through every shield).
  Recoil, crash, Explosion, Memento, Substitute, Belly Drum, weather, Curse, Pain Split, Perish Song and Destiny
  Bond are not clamped; the shields they pass still break. Healing never brings a shield back.
- **Events:** each broken shield emits `boss:segment-break { battlerIndex, segments, shieldsLeft }`.
- **Boosts:** a wild boss gets a stat boost per broken shield, after the move that broke it (a BossBoostPhase, normal
  `stat:change` events and messages): one of Attack, Defense, Sp. Atk, Sp. Def, Speed (Gen 1: no Sp. Def) below +6,
  picked with weights equal to its stats (rng stream port `bossBoost`). +1, or +2 for the last shield with 3+
  segments, and +2 for the second-to-last with 5+. A trainer's boss gets no boosts.
- **Catching:** while a shield is left only a Master Ball works; any other ball is refused with "The target Pokémon
  is too strong to be caught! You need to weaken it first!" (a BattleError, so the ball isn't used).
- **Actions a turn:** `boss.actionsPerTurn` (a whole number ≥ 1, default 1). An AI-controlled boss picks that many
  fight commands a turn (EnemyCommandPhase: the first in `battle.commands`, the rest in `battle.extraCommands`).
  Each is its own action in turn order, with its own move priority, so a boss's Quick Attack can go before a
  faster foe and its Tackle after. Whichever action comes first is its turn (sleep, paralysis, confusion, Truant
  and the end-of-turn effects happen once); the rest are extras. An extra is skipped when an earlier action this
  turn was cancelled (asleep, frozen, flinched, fully paralysed …) or locked the boss into a move (Hyper Beam's
  recharge, a charging, rampage, Rollout, Uproar or Bide turn). Focus Punch and Rage look only at the first
  action. A locked or bound boss, or one that switches or uses an item, gets no extras. Protect used twice in
  one turn fails the second time. Player-controlled bosses get one action. A boss whose spec doesn't set it gets
  the ruleset's `boss.actionsPerTurn` (default 1).
- **No escape:** a boss battle (the `boss` or `raid` format, or a wild battle where an enemy has `battler.boss`;
  `Battle.isBossBattle()`) works like a trainer battle for leaving it (`Battle.canFlee()` is false): `canRun` is
  false on every slot and a `run` command throws "Can't run from a boss battle" (`options.canRun: true` doesn't
  change this); Poké Doll / Fluffy Tail are left out of `request.bag` and refused; Teleport fails (from Gen 8 it switches the user out); Roar / Whirlwind
  take the trainer path (drag out a benched Pokémon, or fail) instead of ending the battle. The data attrs see this
  as `ctx.canFlee`.
- Not ported: PokeRogue's boss escape chance and its final-boss minimum segment.

A raid follows its ruleset's `raid.canRun` instead of the no-escape rule for RUN (default off: the same as above);
Teleport, Roar and escape items still can't end it.

## Passives

PokeRogue's passive abilities (a PokeRogue extra): a second ability that works next to the Pokémon's own. The engine
side is `src/engine/field/passives.js`; data supplies the table and the ability checks (data docs/BattleRules.md
"PokeRogue passives").

- **Who has one:** every Pokémon with `options.extras.passives: true`. Bosses always have theirs, with the extra off
  too: the enemy side in the `boss` and `raid` formats, and any Pokémon with boss segments.
- **Which:** the MonSpec's `passive` (an ability key or name), else PokeRogue's for the species (data
  `getSpeciesPassive`). `passive: false` gives none. It needs abilities (Gen 3+) and an ability introduced by the
  `abilityGen` battle feature's generation (data `getAvailableAbility`; default the battle's generation), so a later
  one (Bulbasaur's Grassy Surge in Gen 3) gives none, and `abilityGen: 5` allows Gen 4 and Gen 5 passives; one equal to the Pokémon's own
  ability is dropped. `battler.passive` is the key or null (also on the battler view).
- **How it works:** wherever the ability works, so does the passive. Each ability hook runs the ability first, then
  the passive, unless the ability blocked the effect. The damage, crit, accuracy, speed and escape formulas, the
  look-ahead checks (`abilityBlocks`, the AI) and every "has ability X" check (Levitate vs Spikes, Lightning Rod,
  Soundproof, Pressure, the trapping abilities, Pickup …) see both. A Trace ability and an Intimidate passive both go
  off at switch-in.
- **Copying:** Trace, Role Play and Skill Swap copy or trade the ability only; each keeps its passive. Transform also
  copies the target's passive, until the Pokémon leaves the field.
- **Events:** an `ability:show` for the passive carries `passive: true`; the scene's ability bar tags it PASSIVE.
- With the extra off and no bosses, nobody has a passive and the event log is the same as plain mainline.

## Raids

A raid is four slots (0, 2, 4, 6) against one boss (1), usually given HP segments (`boss: N` on its spec; there is no default). Each slot can belong to its own trainer,
played by a person or by the AI, and the world's ruleset sets the raid rules (`raid.*` in [Rulesets](#rulesets)).

### Trainers and controllers

`config.player.trainers` replaces `player.party` and `player.bag` (giving both throws):

```js
player: { trainers: [
  { id: 'red', name: 'RED', party: [...], bag: { poke_ball: 5 } },        // controller 'human' by default
  { id: 'npc1', name: 'LASS', party: [...], controller: 'ai' },
  { id: 'npc2', party: [...], controller: 'ai', ai: 'random' },
  { id: 'friend', party: [...], bag: { great_ball: 1 } },
] }
```

- **1 trainer, or one per slot.** One trainer owns every slot (the plain `player.party` is one trainer, id `player`).
  With one per slot, trainer *i* owns slot *i*: it leads there and refills it from its own party only (faint
  switches, switch commands, Baton Pass, Roar). Ids are unique; parties hold 1–6 each. This works in any format,
  so two trainers in a double is a multi battle on the player's side.
- **Controllers.** `human` (default) slots are in the requests, each entry with `owner` (the trainer id). `ai` slots
  aren't asked: the engine picks their commands with EnemyAI (rng stream `ai`) when the response comes in, sends
  their first benched Pokémon after a faint (the best matchup with the `switching` flag), and gives up new moves at a level-up. With no human slot the engine
  doesn't stop to ask.
- **Bags.** Each trainer has its own bag (`bag`, default empty). With several trainers each slot of the commands
  request carries its trainer's `bag` (there is no `request.bag`); a trainer's items and balls come from its own bag
  and its medicine is for its own Pokémon.
- **Dropping out and joining back.** `battle.setController(trainerId, 'ai' | 'human')` hands a trainer over, e.g.
  when a player disconnects: `trainer:controller`, and a pending request is rebuilt for the human slots left (with
  none, the battle carries on at once). It returns `{ events, request }` like `submit` and is kept in the command
  log as `{ setController: { trainer, controller } }`, which `Battle.replay` plays back.
- **Result.** With `player.trainers` the result has `trainers: [{ id, name, controller, party, expGained,
  faints, pendingEvolutions, caught }]` (party indexes within the trainer's own party); the top-level `party`, `expGained`, `faints`
  and `pendingEvolutions` are the first human trainer's.

### Raid rules

Read from `battle.ruleset.raid`, in the `raid` format only (field/raid.js):

- **Turn limit:** at the end of turn `turnLimit` with the boss still standing the raid is lost ("{boss} held on
  until time ran out! The raid failed!", `raid:turn-limit`, outcome `lose`).
- **Faint limit:** the `faintLimit`-th player-side faint loses the raid ("Too many POKéMON fainted! The raid
  failed!", `raid:faint-limit`).
- **Revival:** with `reviveAfter`, a fainted Pokémon is back at the end of turn *faint turn + reviveAfter* with full
  HP and no status, sent into its slot if that is empty ("X recovered and rejoined the battle!", `raid:revive`).
  While it waits it counts as able to battle, so the raid isn't lost when all four are down at once.
- **Running:** see [No escape](#boss-segments).
- **Catching:** while the boss has a shield left only a Master Ball can be thrown, as in any boss battle; a boss with
  no segments, or with its shields broken, takes any ball. After a won wild raid with `catchOnWin`, the engine asks `{ kind: 'catch', pokemon: { species, name,
  level }, trainers: [{ owner, name, balls: [{ item, count }] }] }` (the human trainers with a ball). The response
  is `{ catches: [{ owner, item }] }` (`item: null` to pass), or `{ item }` when one trainer is asked. AI trainers
  throw their first ball. Each throw uses the ball and rolls data's `rollCatch` as if the boss had 1 HP and no
  status; each success is that trainer's catch (`result.catches` with `owner`, `result.trainers[].caught`): the
  boss's spec with full HP, no status and no `boss`. The outcome stays `win`.

## Known gaps

None known. (Trapping abilities and Gen 3's Smoke Ball / Run Away escape, listed here before, work: see the
Running row under [Wild and trainer battles](#wild-and-trainer-battles).)

Related: [Integration.md](Integration.md) for the full BattleConfig and request shapes, and
[Events.md](Events.md) for `battle:start` (`format`, `battleType`) and `battle:end` (`outcome`).
