# Battle features

A battle runs one generation's rules (`config.generation`). **Battle features** let a world change single rules
without changing the generation: a Gen 3 world can have the physical/special split, Gen 6 crits, or the Fairy type,
while everything else stays Gen 3. pokeemerald-expansion does the same with its `B_*` config defines
(`include/config/battle.h`); the names below follow it where one exists.

Which battle formats a world allows (doubles, triples, hordes …) isn't a feature but the world's battle **ruleset**
([BattleTypes.md](BattleTypes.md#rulesets)).

The catalog lives in data (`src/mechanics/features.js`, `BATTLE_FEATURES`). Every feature has a default per
generation, so an empty `features` object (or none) gives the plain generation, with an identical event log.

**The features are the only switch for what they cover.** No code checks the generation for them: data and the
engine read the feature, and the generation only supplies its default. So every value works in every generation:
abilities in Gen 2, held items in Gen 1, the modern chart in Gen 1, the Gen 1 chart in Gen 3, Gen 1's speed-based
crits in Gen 3.

```js
new Battle({ generation: 3, features: { physicalSpecialSplit: true, useModernCritMultiplier: true }, ... });
```

In character, a world sets them in its gameDef:

```js
// character/worlds/<world>/gameDef.js
battleFeatures: { physicalSpecialSplit: true, typeChart: 'modern' },
```

## Features

| Feature | Values | Default | What it changes |
|---|---|---|---|
| `physicalSpecialSplit` | `true` / `false` | Gen 4+ | Physical or special by the move's own category instead of its type: damage stats (Gen 1's single Special too), Counter / Mirror Coat, a move def's `category` (expansion `B_PHYSICAL_SPECIAL_SPLIT`) |
| `critStages` | `'gen1'` / `'gen2'` / `'gen3'` / `'gen6'` / `'gen7'` | by gen | Crit chance: `gen1` from base Speed (pokered); `gen2` 17/256 32/256 64/256 85/256 128/256; `gen3` 1/16 1/8 1/4 1/3 1/2; `gen6` 1/16 1/8 1/2 1; `gen7` 1/24 1/8 1/2 1 (`B_CRIT_CHANCE`) |
| `typeChart` | `'gen1'` / `'gen2'` / `'modern'` | `'gen1'` Gen 1, `'gen2'` Gen 2–5, `'modern'` Gen 6+ | The type chart, named after the generation that introduced it. `'gen1'`: pokered's chart (no Steel / Dark; Bug and Poison ×2 on each other, Ice neutral on Fire). `'gen2'`: the Gen 2–5 chart (pokecrystal / pokeemerald tables in Gen 1–3). `'modern'`: the Gen 6 chart (Fairy; Steel no longer resists Ghost / Dark), and species and moves take their Gen 6 Fairy typing (Clefairy, Charm). With `'gen1'` / `'gen2'` Fairy species and moves take their Gen 5 typing; ones new in Gen 6 (Sylveon, Moonblast) become Normal. Ghost on Psychic is `faithfulBugsGen1` in every chart (`B_UPDATED_TYPE_MATCHUPS`) |
| `abilities` | `true` / `false` | Gen 3+ | Pokémon have abilities. In Gen 1–2 they take their Gen 3 abilities |
| `heldItems` | `true` / `false` | Gen 2+ | Held items work in battle; `false` keeps them in the party. Gen 1 uses the Gen 2 item table and timings |
| `terastallization` | `true` / `false` | Gen 9+ | Terastallization (Showdown's rules): once a battle per trainer, a Pokémon can Terastallize into its Tera type as it chooses a move (request `canTerastallize`, command `terastallize`; [Integration.md](Integration.md#requests)). Its types become the Tera type for the rest of the battle, through switching; Stellar keeps them. STAB (data `mechanics/tera.js`): ×1.5 for the Tera type and its old types, ×2 when the Tera type is one of them, Adaptability ×2 / ×2.25 on the Tera type only; Stellar boosts each type's first move ×2 (its own types) or ×4915/4096 (others), no Adaptability. Its moves of its types under 60 power hit with 60 (not raised priority, multi-hit or worked-out power). Its type can't change (Conversion, Camouflage, Conversion 2 fail; Color Change does nothing). The AI Terastallizes a trainer's ace (the last of its party) or its last Pokémon standing. Not yet: Tera Blast (the move data stops at Gen 8) |
| `retargetFaintedTargets` | `true` / `false` | `true` | A one-target move whose target fainted earlier in the turn: `true` hits another foe (every main-series game), `false` fails with "But there was no target…" |
| `criticalCapture` | `true` / `false` | Gen 5+ | Critical captures (replaces `options.extras.criticalCapture`). Gen 1/2 catch with one roll, so with it on they borrow the Gen 3 shape: the gen's catch rate (Gen 2: the final rate) is the odds for the critical roll and the one shake check |
| `catchExp` | `true` / `false` | Gen 6+ | EXP for catching a Pokémon (`B_EXP_CATCH`): after "Gotcha!" the Pokémon that faced it get its EXP as for a knock-out (CapturePhase queues ExpPhase; a horde catch too), and a level-up from it still lists `pendingEvolutions` (outcome `caught`). Not with `options.exp: false`, and not for a raid catch (the boss's knock-out already gave EXP) |
| `expShare` | `'hold-item'` / `'key-item'` / `'toggle'` / `'always-on'` | `'hold-item'` Gen 1–5 (Gen 1 has no held items, so no Exp. Share), `'key-item'` Gen 6–7, `'always-on'` Gen 8+ | How the Exp. Share works. `'hold-item'`: a held item; holders split the EXP with the participants (Gen 2–5). The others are the Gen 6+ party-wide share (expansion `I_EXP_SHARE_ITEM`): while it is on, every living party member that didn't battle gets half the EXP, undivided, and participants get what they would with no Exp. Share; the held item does nothing. `'key-item'`: on while `exp_share` is in the bag; `'toggle'`: on with no item; either is off for a battle with `player.expShare: false` (the player's switch). `'always-on'`: always. In data's `splitExp` (`expShareOn`); the engine's `battle.expShareOn` works it out |
| `expMultiplier` | a number, 0–100 | `1` | A world's EXP rate: each EXP grant (knock-out or catch) ×N after every other boost (Lucky Egg, trainer, traded, scaling), rounded down; a grant keeps at least 1 unless N is 0. EVs and stat exp are not changed. In data's `splitExp`. Not a cartridge rule |
| `levelCap` | a number, 1–100 | `100` | The level EXP can't take the player's Pokémon past. At the cap its EXP stops at that level's total; with a cap below 100, one at or above it gets no EXP and no "gained EXP" text, but still its EVs / stat exp. Not a cartridge rule; the character project's Player Level Cap and `maxLevel` |
| `minCatchRate` | a number, 0–100 | `0` | The lowest chance (%) a thrown ball has of catching; better odds stay as they are, and at 100 every ball catches. In data's `rollCatch`, so Safari and raid throws too. A Pokémon that can't be caught still can't. Not a cartridge rule |
| `useModernCritMultiplier` | `true` / `false` | Gen 6+ | A critical hit does ×1.5 instead of ×2 (`B_CRIT_MULTIPLIER`). Gen 1 doubles the level on a crit, so on makes it ×1.5 |
| `useModernSpreadMultiplier` | `true` / `false` | Gen 4+ | A spread move with two or more defenders up does ×0.75 instead of ×0.5. Which moves count as spread is `useModernSpreadTargets` (`B_MULTIPLE_TARGETS_DMG`) |
| `useModernBurnDamage` | `true` / `false` | Gen 7+ | Burn does 1/16 a turn instead of 1/8 (`B_BURN_DAMAGE`). Gen 1 is 1/16 either way |
| `useModernParalysisSpeed` | `true` / `false` | Gen 7+ | Paralysis halves Speed instead of quartering it (`B_PARALYSIS_SPEED`), Gen 1–2 included |
| `useModernSleepTurns` | `true` / `false` | Gen 5+ | Sleep lasts 1–3 turns (`B_SLEEP_TURNS`). Off: the generation's own (Gen 1 1–7, Gen 2 1–6, Gen 3 2–5, Gen 4 1–4; Gen 4's from Gen 5 on) |
| `useModernConfusionSelfHit` | `true` / `false` | Gen 7+ | Confusion self-hit chance 1/3 instead of 1/2 (`B_CONFUSION_SELF_DMG_CHANCE`) |
| `useModernAbilityWeather` | `true` / `false` | Gen 6+ | Drizzle / Drought / Sand Stream weather lasts 5 turns instead of until replaced (`B_ABILITY_WEATHER`) |
| `useModernSandstormSpDef` | `true` / `false` | Gen 4+ | Rock types get Sp. Def ×1.5 in a sandstorm (`B_SANDSTORM_SPDEF_BOOST`) |
| `useModernBlizzard` | `true` / `false` | Gen 4+ | Blizzard never misses in hail or snow (`B_BLIZZARD_HAIL`) |
| `iceWeather` | `'HAIL'` / `'SNOW'` | `'SNOW'` Gen 9+ | The weather Snow Warning and the Hail move set (Gen 9 itself has no Hail; its Snowscape always sets snow). Snow does no damage and gives Ice types Def ×1.5 (`B_SNOW_WARNING` / `B_PREFERRED_ICE_WEATHER`) |
| `useModernMultiHitOdds` | `true` / `false` | Gen 5+ | 2–5 hit moves: 35/35/15/15% instead of 3/8 3/8 1/8 1/8 (`B_MULTI_HIT_CHANCE`) |
| `useModernSpreadTargets` | `true` / `false` | Gen 4+ | Any move hitting two or more targets is a spread move (Earthquake, Explosion); off: only moves aimed at both foes (Gen 3 `ALL_NEAR_ENEMIES`) |
| `useModernSpikes` | `true` / `false` | Gen 3+ | Spikes stack to 3 layers (1/8, 1/6, 1/4) instead of 1 layer (1/8) |
| `struggleNeverMisses` | `true` / `false` | Gen 4+ | Struggle skips the accuracy check, so accuracy and evasion never make it miss. Its damage is typeless in every generation from Gen 2 |
| `legendsStatus` | `true` / `false` | none | Frostbite instead of freeze and drowsy instead of sleep, as in Legends: Arceus. The engine still stores `FROZEN` and `SLEEP`, so the same moves, abilities and items cause, block and cure them; the texts and badges (`FRB`, `DRZ`) differ. Frostbite: the Pokémon can act, loses 1/16 of its HP a turn and does half damage with special moves; it doesn't thaw by itself, but Fire moves and medicine cure it. Drowsy: a 1 in 3 chance not to act and a third more damage taken, for as many turns as sleep would last; no turn is lost as it wears off |
| `useModernScaledExp` | `true` / `false` | Gen 5, Gen 7+ | EXP scaled by the level difference instead of flat (`B_SCALED_EXP`): baseExp·level/5, then each grant, after its boosts, × ⌊(2L+10)^2.5⌋ / ⌊(L+Lp+10)^2.5⌋ + 1 (L the foe's level, Lp the receiver's). Stat exp and EVs aren't scaled. In data's `splitExp` |
| `useModernExpSplit` | `true` / `false` | Gen 6+ | Nothing is divided (`B_SPLIT_EXP`): every participant gets the full EXP and each Exp. Share holder (`expShare: 'hold-item'`) half of it, instead of sharing it out. In Gen 1–2 the participants get the full base stats as stat exp too. In data's `splitExp` |
| `abilityGen` | `3` to `9` | the generation (3 at the least) | Abilities behave as they did in generation N, whatever the battle's generation: `abilityGen: 3` keeps Gen 3 abilities in a later battle, `abilityGen: 5` gives a Gen 3 battle Gen 5 abilities. One number picks an era for every ability. Data ability attrs carry `since` / `until` for a behaviour that changed, and an attr out of range doesn't run (data docs/BattleRules.md, "Generation of a behaviour"). The Gen 4 and Gen 5 abilities themselves always work when a Pokémon has one; `abilityGen` picks their version too (Storm Drain absorbs from 5) and which abilities a PokeRogue passive can be (introduced in generation N or earlier). Every ability that changes is listed on [gen4/abilities.md](gen4/abilities.md) and [gen5/abilities.md](gen5/abilities.md) (from 4: Static / Poison Point / Flame Body / Cute Charm / Effect Spore 30%, Rough Skin 1/8, Volt Absorb blocks status moves, Sand Veil and the hail abilities stop weather damage, Pressure announces itself, Shadow Tag doesn't trap Shadow Tag; from 5: Water / Dry Skin absorb status moves, Flash Fire works while frozen, Plus / Minus pair with either, Shed Skin 30%, Synchronize passes Toxic, Stench flinches, Sturdy survives a hit from full HP with 1 HP). Lightning Rod: at 3 it draws the foes' one-target Electric moves in doubles and is hit normally; from 4 it draws any other battler's (its allies' too); from 5 any Electric move aimed at the holder (status moves too, singles too) is absorbed with Sp. Atk +1 ("made X ineffective!" at +6). Engine `targeting.js lightningRodTarget`; data `TypeAbsorbStatAbAttr` (`since: 5`). The character project also reads it for what the first party Pokémon's ability does to wild encounters. |
| `trapAndWonderGuard` | `true` / `false` | `true` | `false`: Shadow Tag, Arena Trap and Magnet Pull don't stop running, switching, Teleport or a roaming Pokémon's flight, and Wonder Guard doesn't block hits, for both sides and for the AI. The Pokémon keep the abilities (Skill Swap and Role Play still fail on Wonder Guard, as in the games). Mean Look, the binding moves and Ingrain still hold. In data's `escapeBlocker` and `calcMoveDamage`. Not a cartridge rule: the games check these abilities with no switch (pokefirered `IsRunningFromBattleImpossible`, `Cmd_typecalc`) |
| `badgeBoosts` | `'gen1'` / `'gen2'` / `'gen3'` / `'none'` | the generation's own Gen 1–3, `'none'` Gen 4+ | Badge stat boosts for the player's Pokémon, from the badges the game passes in `player.badges` (1–8). The value picks the badge-to-stat table and the formula: `'gen1'` Boulder / Thunder / Soul / Volcano → Attack / Defense / Speed / Special and `'gen2'` Zephyr / Plain / Mineral / Glacier → Attack / Speed / Defense / Sp. Atk + Sp. Def, each ×9/8 (cap 999) on the staged stat, and not on a crit that uses the unmodified stats; `'gen3'` badges 1 / 3 / 5 / 7 → Attack / Speed / Defense / Sp. Atk + Sp. Def, ×1.1 on the raw stat (Speed after its stage). Data `mechanics/badges.js` |
| `pickupTable` | `'emerald'` / `'frlg'` | `'emerald'` | The items Pickup finds after a win: `'emerald'` by level band with the rare rolls (pokeemerald), `'frlg'` one berry-heavy table (pokefirered). Data `mechanics/pickup.js` |
| `blackoutMoney` | `'half'` / `'badges'` | `'half'` (Gen 4+: `'badges'`) | Money lost on a blackout. The engine pays nothing for a loss; the game charges it with data's `blackoutMoneyLoss`. `'half'`: half the money (pokered, pokecrystal, pokeemerald); `'badges'`: highest level × 4 × the badge-count multiplier, at most the money held (pokefirered, Gen 4+). Data `mechanics/blackout.js` |
| `canTrainerMonBeShiny` | `true` / `false` | `false` (every generation) | Trainer Pokémon can be shiny at the normal odds. Off, as in every game (pokeemerald `OT_ID_RANDOM_NO_SHINY`, Gen 2's fixed trainer DVs), they never are; a team entry marked `shiny` is shiny either way. Not read by the engine: teams are built before the battle, by data's `buildMon` (`trainer: true`) |
| `shinyRate` | `8192` / `4096` / `1365` / `512` | `8192` (Gen 6+: `4096`) | A Pokémon is shiny 1 time in this many (Gen 3+). `8192`: Gens 3–5; `4096`: Gen 6 on; `1365`: Shiny Charm from Gen 6; `512`: Shiny Charm and Masuda method from Gen 6. Gen 2 shininess comes from the DVs and Gen 1 has none, so it changes nothing there. Read by data's `shinyThreshold` (`isShiny`, `buildMon`). Shininess isn't stored, so changing it in a running save changes which owned Pokémon are shiny |
| `faithfulBugsGen1` | `true` / `false` | Gen 1 only | Gen 1 cartridge bugs (list below) |
| `faithfulBugsGen2` | `true` / `false` | Gen 2 only | Gen 2 cartridge bugs (list below) |

The `useModern*` features are booleans: `true` gives the modern rule in any generation; `false` gives the generation's
own rule, and from the generation that changed it on, the last older rule.

An unknown feature, a value not in its list or a number outside its range (`expMultiplier`, `levelCap`, `minCatchRate`,
`abilityGen`; data `featureAccepts`) throws a `BattleError` before the battle starts. A feature set to `null` or
`undefined` keeps its default.

Turning `heldItems` off also stops moves that take or swap items from finding one (the battler holds nothing);
the party Pokémon keeps its item (`battler.partyItem`). When an ability or item runs (switch-in, end of turn) still
follows the generation: a Gen 2 battle with abilities runs them where Gen 3 would, and Gen 1 with held items uses
pokecrystal's item timings.

## How it works

- `resolveFeatures(generation, overrides)` (data) validates the overrides and returns the full, frozen feature set.
- `withFeatures(generation, overrides, dex)` (data) returns `{ gen, features }`, with `dex` too for a world with its own
  species. data's functions take it anywhere they
  take a `generation` (`genNumber` reads `gen`), and `feature(generation, key)` reads one feature from it, falling
  back to the generation's default for a plain number or a `GEN_N` config.
- The engine's `normalizeConfig` resolves `config.features` (wrapping data's errors in a `BattleError`) and stores
  `config.rules`; the Battle keeps it as `battle.rules` (and `battle.features`), each Battler as `battler.rules`, and
  the ctx port as `ctx.rules`. `battle.generation` stays the number: the engine's own per-gen branches read it.
- The engine passes `battle.rules` (or `battler.rules`) to data where a feature matters: `getMoveDef`,
  `getBattleSpecies`, `getTypeEffectiveness`, `isStatusImmuneByType`, `rollCrit`, `calcMoveDamage`,
  `rollCatch`, `abilityRunsOn`, `residualDamage`, `getEffectiveSpeed`, `rollConfusionSelfHit`, `rollEscape` and
  `rollHit`; ability attrs look the ability up with `ctx.rules`. data's move attrs use `ctx.rules ?? ctx.generation` for the same lookups (Conversion,
  Conversion 2, Sleep Talk, Mimic, Sketch …) and for the multi-hit odds, sleep turns, Spikes layers and ability
  weather. The engine reads `useModernSpikes` (Spikes damage), `useModernSpreadTargets` (`moves/damage.js`), the
  bug flags (Leech Seed, badge stacking, Ditto), `abilities`, `heldItems`, `levelCap` (`Battler`), `struggleNeverMisses`
  (`MovePhase`), `terastallization` (`TerastallizePhase`), `catchExp` (`CapturePhase`), `expShare` (`battle.expShareOn`,
  `ExpPhase`) and `legendsStatus` (texts, residuals, drowsy) itself. `retargetFaintedTargets` is read by `resolveTargets`, `abilityGen` by `lightningRodTarget`, by `MovePhase` (Sturdy) and by data's `AbAttr.appliesIn` (every ability attr with `since` / `until`); `damageKind` (Counter /
  Mirror Coat) follows `physicalSpecialSplit`.
- Tests: data `src/mechanics/features.test.js`, `src/mechanics/featureRules.test.js` (every `useModern*` and bug
  flag both ways) and the feature block of `calcDamage.gen.test.js`; battle
  `src/engine/features.test.js`.
- `getMoveDef` and `getBattleSpecies` cache per generation and the features that change their result: the split
  (moves only) and whether `typeChart` is `'modern'`.

## Character

`gameDef.battleFeatures` is passed as `features` when character starts a battle: `worldFeatures(def)` in
`src/battle/toBattleConfig.js` takes it from `battleFeatures(def)` (`src/data/gameDef.js`) and sets `expMultiplier` from
`gameDef.expRateMultiplier` and `levelCap` from `maxLevel` and the Player Level Cap rule (`src/utilities/levelRules.js`).
`worlds/kanto` lists the features with a comment each, except those two, `minCatchRate` and `terastallization`; the
presets in `src/data/gameDefs/` change them from there. `setGameDef` drops a saved feature, or a value, that no longer exists. `catchExp` replaced the old `catchingGivesExp` gameDef field (older saves are migrated by
`setGameDef`) and drives EXP on catch (the "Exp on Catch" new-game option sets it). Character does not pass
`player.expShare`, so the `key-item` / `toggle` modes behave as if the switch is on.

## Cartridge bugs

`faithfulBugsGen1` / `faithfulBugsGen2` default on only in their own generation; off gives the intended behaviour, on
in a later generation adds the bug there. A bug inside a generation's own formula only shows when that formula runs.

| Flag | Bugs | Where |
|---|---|---|
| `faithfulBugsGen1` | Focus Energy quarters the crit chance (with `critStages: 'gen1'`) | data `crit.js` |
| | 100% moves miss on a 255 roll (Gen 1 accuracy) | data `accuracy.js` |
| | Ghost has no effect on Psychic (any chart) | data `typeMultipliers.js` |
| | A secondary status can't hit a target of the move's type | data `status.js` `isStatusImmuneByType` |
| | Stats /4 wrap to a byte past 1023 (Gen 1 damage) | data `calcDamage.js` |
| | Leech Seed on a badly poisoned target uses and raises the Toxic counter | `ResidualPhase` |
| | Badge boosts stack: the player's own stat-up move or a foe's stat-down move boosts every other badge stat again (the changed stat back to one; a send-in or level-up resets them) | data `badges.js` `restackBadgeBoosts`, `BattleContext.restackBadgeBoosts` |
| `faithfulBugsGen2` | Only sleep / freeze add to the catch rate (Gen 2 catch) | data `catch.js` |
| | Moon Ball never boosts; Love Ball boosts the same gender | data `catch.js` |
| | Foresight skips both accuracy stages when evasion ≥ accuracy (Gen 2 accuracy) | data `accuracy.js` |
| | The Glacier Badge boosts Sp. Def only when the staged Sp. Atk is 206–432 or 661+ (with `badgeBoosts: 'gen2'`) | data `badges.js` |
| either | Escape odds overflow: (enemy Speed / 4) % 256 (Gen 1/2 escape) | data `escape.js` |
| | A transformed Pokémon is caught as Ditto | `CapturePhase` |

Not toggled: Hyper Beam's no recharge on a KO, the partial-trap lock, Fire-only thawing, crits ignoring stages and
Counter's type limit are kept as Gen 1/2 mechanics; the Fast Ball list stays as it is; Gen 1's zero-damage miss and
Gen 2's 1/256 fail on "100%" effects are not modelled. See [Generations.md](Generations.md).
