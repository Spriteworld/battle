# battle Implementation Plan

> Copied from the approved plan (2026-11-29). Tick milestones off as they land.

## Progress

- [x] M0 Scaffold
- [x] M1 data foundations: mechanics (damage/crit/accuracy/turn order/status/escape/exp/Gen 3 catch), generated Gen 1–3 move meta, type matchup tables and the Gen 3 species table, getMoveDef, getBattleSpecies, BATTLE_RULES, ctx port + FakeBattleContext, contact/Guts/console fixes. Deferred to M6 (done there): Gen 1/2 catch, badge boosts. See data/docs/BattleRules.md
- [x] data/ refactor (2026-11-29): decomp data folded into the existing move/type/dex files (data/docs/DecompIntegration.md). RefactorPlan Phase 1 fixes landed before M2 (see "data/ refactor" below)
- [x] M2 Engine core (2026-11-30): BattleRng (labelled streams + forcing), EventLog, PhaseQueue, Battler/MoveSlot/BattleSide/BattleField, Battle facade (start/submit/getState/serialize/replay), phases Encounter → BattleEnd, plain damage via getMoveDef + calcMoveDamage, run, faint/replace, random AI, BattleHarness, determinism/replay, fuzz and two goldens (Gen 3 and Gen 1 wild single). Moved to M3: BattleContext (ctx port) and Struggle recoil; turn order is fixed in TurnStartPhase, so a separate MovePhaseQueue waits until a generation needs dynamic order (Gen 8+)
- [x] M3 Attr v2 + core effects (2026-11-30): effect-keyed attr registry in data/ (`getMoveDef` attaches `attrs`), `confusionDamage`; engine BattleContext + BattlerView, keyed volatile tags, MovePhase canceller order and charge/accuracy/hits/damage/hit/afterMove triggers, Protect, semi-invulnerability, locked commands and trapping, EndTurn residuals + weather, ReplaceFaintedPhase; 46 harness move tests in `phases/MovePhase.test.js`; goldens updated; fuzz covers the M3 moves. Moves with `attrs === null` (Disable, Mimic, Metronome, Transform, Counter, Substitute, Reflect, Bide …) report `notImplemented` until M4
- [x] EvolutionScene (2026-11-30, ahead of M12): drop-in for the `EvolutionScene` character already launches (same key and start data); character builds cleanly with battle linked. See docs/Integration.md
- [x] Battle test harness (2026-11-30): `harness.html` drives the engine by hand (setup, commands, forcing, undo, logs,
  replays with forced rolls) plus jsdom and Playwright tests. See docs/TestHarness.md
  - 2026-11-30: 17 more presets in categories (weather, status, volatile effects, field), a setup weather option
    (permanent weather), and `presets.test.js` checking each preset's mechanic. It found Gen 3 Spit Up with no
    power (every Spit Up "missed"); data's Gen 3 move overrides now give it pokeemerald's 100
- [x] M4 All Gen 1–3 moves
  - [x] M4a (2026-11-30): `power`/`miss` triggers, shared per-use `state`, side conditions + countdowns, Spikes on
    switch-in, Ingrain/Nightmare/Curse/Yawn/Perish Song/Lock-On/Charge residuals, Destiny Bond, infatuation
    canceller (after paralysis), Foresight evasion bypass, Snore/Sleep Talk usable asleep, Rollout lock, Pay Day money,
    `turn.hitBy` / `lastHitMoveType`; harness tests in `phases/MoveEffects.test.js`. Divergence from the plan: Mud/Water
    Sport are volatiles on the user (active while it is on the field), not field conditions
  - [x] M4b
    - [x] (a) restrictions (2026-11-30): Disable, Encore, Taunt, Torment, Imprison, Spite, Grudge. `moves/restrictions.js`
      (pokeemerald CheckMoveLimitations) shared by CommandPhase (`disabled` + `reason`), EnemyAI and the Struggle check;
      Disable/Taunt/Imprison cancellers after flinch; Encore overrides the chosen move; `summon.lastMoveId`;
      `ctx.reducePp`; harness tests in `phases/MoveRestrictions.test.js`
    - [x] (b) reactive moves (2026-11-30): Counter, Mirror Coat, Bide, Rage, Uproar, Focus Punch. data `attrs/reactiveAttrs.js`; engine damage records (`turn.moveDamage`, `battle.lastMoveDamage`) and `MovePhase.recordHit`/`bide`/`rageBuilding`, TurnStart Focus Punch + Rage clearing, EndTurn Uproar. Harness: `phases/ReactiveMoves.test.js`
    - [x] (c) Substitute, Future Sight/Doom Desire, Wish, Follow Me, Magic Coat, Snatch, Helping Hand check
      - [x] Substitute (2026-11-30): `moves/substitute.js` `hitSubstitute`, data `substituteBlock`; `phases/Substitute.test.js`
      - [x] Future Sight / Doom Desire / Wish (2026-11-30): per-slot effects (`field.slotEffects`, `ctx.addSlotEffect`,
        `slot:add`/`slot:remove`), data `attrs/delayedAttrs.js` on the new `use` trigger, typeless stored damage
        (`calcMoveDamage({typeless})`, `applyDamageRandom`), EndTurn `wishes` / `futureAttacks` (Gen 2: before weather;
        Gen 3: after residuals). `phases/DelayedMoves.test.js`
      - [x] Follow Me, Magic Coat, Snatch (2026-11-30): data `attrs/interceptAttrs.js` (fail when last to move) and
        Follow Me as a `RefreshTagAttr`; all three tags clear at end of turn. Engine: `targeting.centerOfAttention`
        redirects single-foe moves (one per side, `BattleContext.addTag`); Magic Coat bounces per target in
        `MovePhase.useOn` before Substitute/Protect (at the Follow Me battler if any, never twice); Snatch steals in
        `MovePhase.start` (first in `battle.turnOrder`), split out into `MovePhase.execute`. `phases/InterceptMoves.test.js`
      - [x] Helping Hand check: Gen 3 targets USER (pokeemerald), so `HelpingHandAttr` finds the partner itself; it
        fails with no partner or when either is already helped, and (Gen 3) ignores whether the ally has moved
  - [x] M4c called/copied moves and items
    - [x] (a) Metronome, Mirror Move, Sleep Talk, Assist, Nature Power (2026-11-30): data `attrs/callAttrs.js` on the
      new `call` trigger (sets `p.callMove` or `p.fail`/`failMessage`; gen-gated forbidden lists from pokeemerald,
      pokecrystal, pokered), ctx `moveRestriction` / `partyMoveIds`, BattlerView `lastTakenMoveId`. Engine:
      `MovePhase.execute(battle, user, move, {called, snatched, forcedTargets})` runs Snatch, then `call` attrs, then
      `callMove` ("X used <called>!", `move:call`, fresh target, no PP); a called two-turn/rampage move carries on
      through `lastCommand.calledMoveId` while the last-used move stays the caller. Gen 3 Mirror Move records
      `summon.lastTakenMoveId` (MIRROR_MOVE flag, hit, target not fainted, not a called move). `phases/CalledMoves.test.js`
    - [x] (b) Mimic, Sketch, Transform, Role Play, Skill Swap (2026-11-30): data `attrs/copyAttrs.js` (`hit`
      trigger; params gain `moveIndex`, the slot the move was chosen from), ctx `setMoveSlot` / `transform` /
      `setAbility`. Engine: `Battler.saveForSummon(key)` remembers species / stats / ivs / ability / the move list
      before a battle-only change and `resetSummonData` restores it (`baseSpecies`, `baseMoves`; `toSpec` and the
      name use them); Sketch (`permanent`) also writes the saved list. Events `move:slot`, `transform`,
      `ability:change`. Gen 1 Mimic picks a random target move (the player can't choose yet).
      `phases/CopyMoves.test.js`
    - [x] (c) Trick, Recycle, Thief/Covet, Knock Off (2026-11-30): data `attrs/itemMoveAttrs.js` (`hit` trigger;
      Thief/Covet and Knock Off after damage, stopped by a Substitute; Trick and Recycle status moves), ctx
      `setItem(view, item, {permanent, knockedOff, recycled})`, BattlerView `knockedOff` / `usedItem`. Engine:
      `Battler.partyItem` (the item `toSpec` returns: Thief / Trick change it, Knock Off doesn't),
      `battleData.knockedOff` / `usedItem` (set by held-item consumption in M6), event `item:change`,
      `p.silentFail` (Sticky Hold vs Trick prints its own text). Gen 3: a wild / enemy Pokémon never steals or
      Tricks; Gen 2 Thief works both ways with its own text. `phases/ItemMoves.test.js`
    - [x] Every-move tests (2026-11-30): `phases/EveryMove.test.js`, a battle test per Gen 1–3 move (328) plus coverage; pending moves as todos until M4d, now none. Found Bounce missing its 30% paralysis (fixed in data `effectAttrs.js`)
    - [x] Generation-difference tests: decomp field check, `GEN_DIFFERENCES` registry + enforcement (data), a battle per entry and gen (`phases/GenDifferences.test.js`). No pending entries left (Gen 1 binding done in M4e). Dream Eater vs Substitute and Future Sight are done
    - [x] (d) Switching (2026-11-30): data `attrs/switchMoveAttrs.js` (ForceSwitchAttr, TeleportAttr, BatonPassAttr,
      PursuitAttr, BeatUpAttr), `mechanics/beatUp.js` (`beatUpDamage`), ctx `battleType`, `hasReplacement`,
      `forceSwitch` (random benched Pokémon, "dragged out" before Spikes), `endBattle` (outcome `run` / `fled`),
      `batonPass`, `partyMembers`, `rollCrit`, `damageRoll`; BattlerView `baseStats`. Engine: `BatonPassPhase`
      (request `{kind:'switch', reason:'batonPass'}`), `BattleField.place(…, {batonPass})` (passes stages and
      `BATON_PASS_TAGS`; the foe's Mean Look / Lock-On from the passer stay), the Pursuit hook in `SwitchPhase` (after
      the withdraw text; Gen 2 a full turn, Gen 3 no cancel or accuracy checks), MovePhase `deferAccuracy` /
      `missContinues` / `noHitCountText` / `fixedCrit` (Gen 2 Beat Up). Every Gen 1–3 move is now mapped.
      `phases/SwitchMoves.test.js`. Also fixed: BrightPowder by item id (`bright_powder`) in data `accuracy.js`.
      Approximation: a Gen 2 wild Pokémon's Beat Up strikes once with its own Attack vs the target's Defense
      (pokecrystal uses the enemy's stats with no party to read).
  - [x] M4e quirks and coverage (2026-11-30):
    - `phases/ResidualPhase.js`: Gen 1/2 residual damage right after each side's own action (move, switch, failed
      run), queued by TurnStartPhase; skipped once anyone has fainted. Gen 1 (pokered HandlePoisonBurnLeechSeed):
      poison/burn 1/16, Toxic ×counter, Leech Seed 1/16 and the Leech Seed/Toxic glitch (×counter, which goes up
      again). Gen 2 (pokecrystal ResidualDamage): poison/burn 1/8, Leech Seed 1/8, Nightmare 1/4, Curse 1/4.
      EndTurnPhase keeps only countdowns for Gen 1/2. data `residualDamage('TOXIC')` is 1/16 × counter in every gen.
    - Gen 1 partial trapping (pokered TrappingEffect): VOLATILE `BINDING` on the user `{left, damage, moveId,
      targetIndex}` (2–5 attacks at 3/8, 3/8, 1/8, 1/8); repeats "X's attack continues!" for the same damage with
      no PP or accuracy; the target "can't move!" but may switch; it clears the target's recharge even on a miss;
      a miss or lost turn ends it, as does any faint. `TrapAttr` triggers on `hit` and `miss`. Event
      `move:use {continued: true}`. Gen 2+ keep BOUND.
    - Gen 1 Substitute: cost maxHP/4 with no minimum, fails only below it (at exactly 1/4 the user faints);
      `substituteBlock` Gen 1 stops only poison ("It didn't affect X!"), confusion and stat drops; sleep,
      paralysis, Leech Seed and drain moves go through (pokered CheckTargetSubstitute callers).
    - Gen 1 Disable counts down in MovePhase on the disabled Pokémon's own turns (after flinch/recharge, before
      confusion; pokered .AnyMoveDisabledCheck); the disabled-move check comes after confusion.
    - Gen 2 Rage: being hit raises RAGE `{counter}` (max 255, "RAGE is building!") instead of Attack; Rage does
      ×(counter + 1) after type effectiveness, before the random factor (data `calcDamageGen2` `rageMultiplier`).
    - Coverage: every Gen 1–3 move has an attr list (data `attrs.test.js`, strict). Fuzz: 200 seeds × 7 configs
      with movesets from every move of the gen (`fuzz.js` `movePool`); a no-HP-change-in-50-turns stalemate is
      allowed (Gen 1 Ghost vs Ghost with only Struggle left). Goldens: `golden/genQuirks.test.js` (Gen 1 and
      Gen 2 trainer singles).
    - Follow-up (same day): the trapping user gets the battle menu back (request slot `continuing`; FIGHT
      continues the attack, switch / run still work; an enemy binder whose target is switching out chooses
      freely). Either side's send-out ends the lock (BattleField `releaseHolds`), so the binder's next FIGHT
      is a fresh Wrap with PP and accuracy. A hit into a Substitute now locks too, storing the full damage
      (pokered AttackSubstitute leaves wDamage unchanged). M6: using a bag item while binding uses up one attack
      (pokered `BagWasSelected` path decrements wPlayerNumAttacksLeft).
- [x] M5 Abilities (detailed plan below: M5a framework, M5b immunities/contact, M5c turn/move flow, M5d coverage)
    - 2026-11-30, data side done: all 76 Gen 3 abilities registered with AbAttr v2 attrs (data/docs/BattleRules.md
      "Abilities").
    - 2026-11-30, engine glue: `src/engine/abilities/abilities.js` (dispatch, switch-in / out, pending Intimidate /
      Trace, Forecast, cure checks, Cloud Nine), `AbilityCheckPhase`, BattleContext hooks in `trySetStatus` /
      `addTag` / `changeStatStages` (`byAbility`, `ignoreMist`, `fromSecondary`), `showAbility` / `changeForm`,
      effective weather, MovePhase hooks (Truant, Early Bird, Pressure, Damp, Soundproof, status-move blocks,
      absorb, Synchronize, contact), Liquid Ooze vs Leech Seed, end-of-turn abilities. Hook timing is in
      Generations.md. Harness tests: `abilities/abilities.test.js`.
    - 2026-11-30, M5d: `abilities/pokerogue.test.js` (54 tests translated from PokeRogue's ability tests, with
      pokeemerald expectations; differences in PortingReference.md "Deliberate divergences"), golden
      `testing/golden/abilities.test.js`, Flash Fire boost and Plus / Minus tests. Fix: contact abilities now act
      when the hit makes their holder faint (pokeemerald ABILITYEFFECT_ON_DAMAGE).
    - Moved to M7: Lightning Rod redirection (needs doubles targeting; its data attr is a marker).
- [x] M6 Items / catch / EXP / trainers (2026-12-02)
    - [x] 2026-12-01, M6a held items: data tables + HeldItemAttr v2 (data/docs/BattleRules.md "Held items");
      engine dispatch `src/engine/items/heldItems.js` (switch-in, battle start, Gen 2 turn start, Gen 3
      ENDTURN_ITEMS1/2, per-action battler-0 check in `AbilityCheckPhase`, Gen 2 end-of-turn block, MOVEEND
      cures, Choice lock, King's Rock / Shell Bell, Focus Band in MovePhase and Future Sight), BattleContext
      `consumeItem` / `restorePp` / `doublePrize`, the `choice` move restriction, held-item text. Harness tests:
      `items/heldItems.test.js`.
    - [x] 2026-12-01, M6b bag items: data `items/battle/battleEffects.js` (Gen 1–3 tables, checked against
      pokeemerald `item_effects.h` / `items.h`; `getBattleItemEffect`, `battleItemOutcome`, `battleItemFails`,
      `bagItemName`), `VOLATILE.X_ACCURACY` (Gen 1/2 skip the accuracy roll in MovePhase). Engine: `player.bag`,
      the `item` command (refused with "It won't have any effect."), `request.bag`, `ItemPhase` +
      `items/bagItems.js`, `item:use`, items taken from the game's bag as used (`items/bag.js`), harness `useItem`. Tests: `items/bagItems.test.js`.
    - [x] 2026-12-01, battle types documented in `docs/BattleTypes.md`. `normalizeConfig` now rejects a wild
      party larger than the field (it used to send the extras in with trainer text). Tests: `config.test.js`.
    - [x] 2026-12-02, trapping on run/switch (found while writing BattleTypes.md; done in M6e below).
    - [x] 2026-12-01, positions and field order (groundwork for M7b's gapped indexes):
      - Every event names its battlers' `side` / `slot` next to the `battlerIndex` (`targetSide` … for
        `target` / `source` / `from`, `targetPositions` for `targets`), added in one place
        (`core/eventPositions.js`, called by `Battle.emit`). Command requests carry `side` and `targetPositions`.
      - Ordering goes through `byFieldOrder` / `compareFieldIndex` / `byPlayerFirst` (`field/BattleField.js`);
        decoding goes through `sideOfIndex` / `slotOfIndex`. A guard test rejects `% 2`, `>> 1` and raw
        `battlerIndex` subtraction in `src/`.
      - `activeBattlers()` walks slot by slot over the larger side, so unequal sides work.
      - Fix: moves that also hit the user's ally (Earthquake, Explosion …) now hit in field order, as
        pokeemerald's `selectfirstvalidtarget` / `getnexttarget` do. P1's Earthquake used to hit 1, 3, 0; now 0, 1, 3.
      - Goldens: only the new position fields were added. Tests: `field/BattleField.test.js`,
        `core/eventPositions.test.js`.
      - The index helpers live in data's `battleEnums.js` (the engine re-exports them). data's `FakeBattleContext`
        places battlers by `index` or `{ side, slot }`, derives `side` / `slot` from the index (a spec can't
        contradict it), rejects a taken index, and returns `allies` / `opponents` in field order. The port's
        `BattlerView` has `slot`.
    - [x] 2026-12-01, M7b field layouts, set up in the test harnesses (ahead of M7b, on request):
      - data `FORMAT_LAYOUT` / `formatLayout` (`battleEnums.js`): slots per side, adjacency, allowed types, first gen
        for `single`, `double`, `triple`, `horde`, `boss`, `raid`. `normalizeConfig` validates against it and sets
        `config.layout`; `Battle` sizes each side from it. Boss and raid battles can't be fled (no run, Poké Doll, Teleport or Roar escape; 2026-12-02); a horde has its own intro.
      - The doubles rules now read "more than one": `choosableTargets` offers picks whenever the field has more than
        two slots (a horde's lone player Pokémon picks a foe); the spread and screen cuts in data's `calcMoveDamage`
        apply at `defendersAlive >= 2`; the plural side-condition text at more than one Pokémon out. Doubles are
        unchanged (goldens identical).
      - Harnesses: `BattleHarness` `players()` / `enemies()`; the fuzz plays every format; the dev harness Format
        menu lists all six, with five format presets and compact cards for big sides. Tests: `formats.test.js`,
        `config.test.js`, `eventPositions.test.js` (unequal layouts), harness page and preset tests.
      - Added on request: `sextuple`, our own 6v6 with six on the field a side (0, 2 … 10 v 1, 3 … 11), with a
        harness preset. The fuzz caps its random parties at six.
      - Not done (still M7b): triple `line` adjacency, Shift and auto-centring (done 2026-12-02), raid trainers and
        controllers, horde catching, rulesets (all done 2026-12-02).
    - [x] 2026-12-01, M6c catching:
      - data `mechanics/catch.js`: Gen 1 (pokered `ItemUseBall`: Rand1/W/X/Y/Z, Ultra/Great rerolls, status bonus,
        wobbles), Gen 2 (pokecrystal `PokeBallEffect`: the Apricorn ball rates, 8-bit HP arithmetic, the
        BRN/PSN/PAR status bug, Moon/Love ball bugs, `WOBBLE_PROBABILITIES`), Gen 3 kept; `rollCatch(p, rng, gen)`
        dispatches. `items/battle/balls.js`: `getBall(ball, gen)`, `ballIds`, `ballId`. Safari / Park Balls left out (the Safari Zone
        is its own kind of battle now, `SafariPhase`);
        the Heavy Ball's bank bug isn't copied.
      - Engine: the `ball` command (validated per gen, shares the bag count with item commands, refused while more
        than one wild foe stands), `CapturePhase` (`catch:throw` / `catch:shake` / `catch:fail` / `catch:success` /
        `catch:blocked`), outcome `caught` with `result.caught = { spec, ball, metLevel }`, Gen 1/2 transformed →
        Ditto, `ballContext` (turn, Repeat, Dive, Lure, Level, Heavy, Fast, Love), `options.canCatch`,
        `player.caughtSpecies`, `field.fishing`, per-gen ball text. Bags may spell balls any way (`bagItemId`).
      - Harness: `throwBall`, `forceCatch`; dev harness Bag field, Ball buttons, Catch / Ball breaks forces, four
        Catching presets. Golden: Gen 3 wild catch (`wildSingle`). Tests: `CapturePhase.test.js`, data `catch.test.js`.
      - Critical captures (added on request): data `criticalCaptureChance`, `hasCriticalCapture` (Gen 5+),
        `CRITICAL_CAPTURE_MULTIPLIERS`; `rollCatch` returns `critical`. Engine: on from Gen 5 or with
        the `criticalCapture` battle feature (was `options.extras.criticalCapture`), `player.caughtCount` / `catchingCharm`, its own `criticalCatch` rng stream,
        `critical` on `catch:throw` / `catch:fail` / `catch:success`. Harness: Dex caught and Catching Charm fields,
        a Critical catch force, a note in the messages, and a Critical capture preset.
      - Not done: the full-box refusal (left to the game: `canCatch: false`), horde catching once one foe is left (done in M7b-4).
    - [x] 2026-12-02, M6e trainers (decisions in "Trainers and money (M6e)" below):
      - Money: `enemy.prizeMoney` from the trainer config (checked: whole number ≥ 0, trainer battles only), ×2 for
        an Amulet Coin, "PLAYER got ¥N for winning!" after the win text; Pay Day "PLAYER picked up ¥N!" (also ×2).
        `money:gain {source, amount}`; `result.money` = `prizeMoney` + `payDayMoney`. Blackout money is the game's.
      - Badge boosts: `player.badges` (1–8, from the game's flags), data `mechanics/badges.js` and the `badgeBoosts`
        feature (Gen 1/2 ×9/8 on the staged stat before burn / paralysis, not on raw-stat crits; Gen 3 ×1.1),
        in `calcDamage*` and `getEffectiveSpeed`. Bugs: Gen 2 Glacier Badge (`faithfulBugsGen2`), Gen 1 stacking
        (`faithfulBugsGen1`, `BattleContext.restackBadgeBoosts`; reset on send-in and level-up).
      - Pickup: data `mechanics/pickup.js` (`emerald` / `frlg`, the `pickupTable` feature), rolled in
        `BattleEndPhase` on a win (`pickup` rng port), `item:pickup`, the item in `result.party`.
      - Trapping: data `escapeBlocker(ctx, user, { switching })` (exported): a foe's Shadow Tag / Arena Trap /
        Magnet Pull, Gen 3 ally Magnet Pull, Gen 4+ Shadow Tag vs Shadow Tag; Gen 3+ Smoke Ball / Run Away run but
        don't switch; Gen 1/2 Mean Look and Wrap still hold a Smoke Ball holder. The engine's `trapState` sets
        `switchOptions` / `canRun` and `trappedBy {battlerIndex, ability}` on the request; refused commands throw
        "X prevents escape with SHADOW TAG!".
      - Tests: `phases/BattleEndPhase.test.js`, `phases/Trapping.test.js`, data `badges.test.js`, `pickup.test.js`,
        `calcDamage.gen.test.js` badge block, `switchMoveAttrs.test.js`. Golden: `golden/trainerLevelUp.test.js`
        (badges, level-up + learn move, next trainer Pokémon, Amulet Coin prize, Pickup).
      - character: both world gameDefs list `badgeBoosts: 'gen3'` and `pickupTable: 'emerald'`.
- [x] M7 Doubles complete (2026-12-02; detailed plan "M7 detailed plan" below)
    - [x] Lightning Rod redirection (`targeting.js lightningRodTarget`, picked in `MovePhase.start` before PP;
      "X's LIGHTNING ROD took the attack!" after the "used" text; `InterceptMoves.test.js`)
    - [x] Pressure reads the redirected target (Lightning Rod, Follow Me)
    - [x] targeting tables (`moves/targeting.test.js`, every `MOVE_TARGET` from both sides of a double)
    - [x] golden "trainer double" (`testing/golden/trainerDouble.test.js`, seed 707)
    - [x] doubles fuzz with Lightning Rod / Pressure / trapping abilities (`fuzz.js` `abilities` pool)
    - [x] docs: BattleTypes (Lightning Rod, Pressure rows), PortingReference, Testing
    - [x] follow-up (2026-12-02): targets are worked out before PP is paid (`MovePhase.planTargets`), so
      Pressure reads the foe a move was retargeted to after its pick fainted (and a random pick)
    - [x] follow-up: battle feature `useModernAbilities` (Gen 5+: allies' Electric moves drawn too, immunity +
      Sp. Atk +1, data `TypeAbsorbStatAbAttr`; later ability reworks go under it too); character gameDefs list
      `useModernAbilities: false`
    - [x] follow-up (2026-12-05): `useModernAbilities` replaced by the numeric `abilityGen` feature (3–9) and data
      AbAttr `since` / `until`; Gen 4 Lightning Rod (allies drawn, no immunity) is now `abilityGen: 4`; character
      gameDefs list `abilityGen: 3`
- [x] M7b Battle formats and rulesets: triple, horde, boss, raid, world rulesets (detailed plan below; done 2026-12-02)
    - [x] 2026-12-02, M7b-3 triples (Showdown sim/battle.ts and side.ts as reference; Gens 1–3 have no triples):
      - Adjacency: data `isAdjacentIndex(i, j, adjacency, slots)` and `adjacentTo(ctx, from, list)`, the ctx port's
        optional `isAdjacent` (FakeBattleContext `adjacency` / `slotsPerSide` options); engine
        `BattleField.isAdjacent` / `adjacentOpponentsOf` / `adjacentAlliesOf`, from the layout's `adjacency`.
      - Targeting (`targeting.js` `NEAR`, `inReach`): the `NEAR_*` kinds, spread `ALL_NEAR_*`, `RANDOM_NEAR_ENEMY`,
        `ATTACKER` and `CURSE` reach adjacent battlers only; a pick out of reach (or fainted) goes to a random foe
        in reach, none left means "But there was no target…"; Counter / Mirror Coat hit the attacker even when
        far. Follow Me and Lightning Rod draw only moves that can reach them; Pressure counts only foes in reach.
        Intimidate, Trace and the trapping abilities (data `escapeBlocker`) act on adjacent foes only.
      - Data: moves that reach any battler (Showdown `target: "any"`: Gust, Wing Attack, Fly, Peck, Drill Peck,
        Sky Attack, Aeroblast, Aerial Ace, Bounce, Water Pulse … 24 in all) are `OTHER`
        (`gen-moves.mjs` `ANY_TARGET`); the per-gen files are unchanged.
      - Shift command (`{ type: 'shift', slot }`, request `canShift` on a triple's edge slots): `ShiftPhase`, ordered
        like a priority-0 move by speed (Showdown `shift: 200`, not switch priority as first planned); trapping
        doesn't stop it; the centre may be empty. `Battle.shift` / `BattleField.swapSlots` swap the slots and every
        stored battler index (tag `sourceIndex` / `targetIndex`, Synchronize, hit records, side conditions, this
        turn's order), so effects follow the Pokémon; slot effects stay with the position. "X moved to the
        center!" and `switch:shift`.
      - Auto-centring (`TurnInitPhase` `autoCentre`, Showdown endTurn): before a turn, when each side has one
        Pokémon left in all and they aren't adjacent, both move to the centre.
      - Harnesses: the dev harness SHIFT button; the fuzz shifts now and then in triples. Tests:
        `triples.test.js` (targeting table, Shift, auto-centring, reach), data adjacency / Intimidate / Trace /
        escapeBlocker tests, golden "trainer triple".
    - [x] 2026-12-02, M7b-1 rulesets:
      - Named `ruleset` (config key, `battle.ruleset`), not `rules` as first planned: `battle.rules` is the
        generation with its battle features, which stay a separate layer. The ruleset doesn't carry the generation
        or the gen's rules either; it is only formats, option defaults and per-format settings.
      - data `mechanics/ruleset.js`: `defaultRuleset(gen)` (mainline formats per generation: Gens 1–2 single,
        3–4 + double, 5 + triple, 6 + triple and horde, 7+ single and double; boss / raid / sextuple never),
        `resolveRuleset(gen, overrides)` (checks every key and value, `formats` and each `formatTypes` entry replace,
        `options` and the blocks merge, frozen), `rulesetRefusal(ruleset, format, type)`, `ALL_FORMATS`; on the
        `Mechanics` namespace. `FORMAT_LAYOUT` lost `types` / `minGeneration`: a layout is only the field.
      - engine: `normalizeConfig` resolves `config.ruleset` (errors as BattleError) and refuses a format / type it
        doesn't allow ("The battle ruleset doesn't allow triple battles (allowed: single, double)"); ruleset
        `options` sit between the defaults and the battle's own (`extras` key by key). `boss.actionsPerTurn` is the
        default for a boss spec without one.
      - Test tools aren't worlds: `TEST_RULESET` (`testing/testRuleset.js`, every format) is the default of
        `BattleHarness`, the fuzz and the dev harness. Existing goldens unchanged.
      - Tests: data `ruleset.test.js`; engine `config.test.js`, `Battle.test.js`, `bossSegments.test.js`.
    - [x] 2026-12-02, M7b-4 horde catching: ruleset `horde.catchWhenOneLeft` `true` (default): a ball needs one
      wild foe standing. `false`: a ball can be aimed at any of the horde. The request carries `ballTargets` while more
      than one stands and the `ball` command takes a `target`; a Pokémon caught while others stand leaves the field
      (`battler.caught`, its slot vacated; `hasUsable` / `benchable` skip it) and the battle goes on; catching the
      last one ends it `caught`. `catch:success` gets `remaining`; `result.catches` lists every catch. Dev harness:
      a **Horde catch** setup field, a ball target screen, preset "Gen 3 horde: catch any of them". Tests in
      `CapturePhase.test.js` and `HarnessApp.test.js`; golden "wild horde" (`golden/wildHorde.test.js`: Gen 3
      Swampert's Surf clears four Zigzagoon, a Great Ball catches the Lotad).
    - [x] 2026-12-02, M7b-6 raids (as planned below, with these choices):
      - `player.trainers` (1 trainer, or one per slot; 1–6 Pokémon each, not one) in any format; plain
        `player.party` is the implied trainer `player`, and giving both throws. Each trainer refills its own slot
        from its own bench (faints, switch commands, Baton Pass, Roar) and has its own bag; medicine goes on its
        own Pokémon only. Requests carry `owner` only with `player.trainers`; with several trainers each command
        slot has its own `bag`.
      - AI slots are commanded when the response comes in (EnemyAI, rng stream `ai`), send their trainer's first
        benched Pokémon after a faint, give up new moves at a level-up, and throw their first ball at a raid catch.
        Phases rebuild their request through `refreshRequest`, so `setController` works whatever is pending; it
        is logged as `{ setController }` and replayed. `trainer:controller` event.
      - Raid rules (field/raid.js): `turnLimit`, `faintLimit`, `reviveAfter` (a revival waiting counts as able to
        battle; it goes straight back into its slot), `canRun` (running always works), `catchOnWin` (a `catch`
        request for the human trainers with balls, after a won wild raid; one throw each at a 1-HP-equivalent,
        no-status boss). Teleport, Roar and escape items still can't end a raid.
      - `result.trainers` per trainer; the top-level party / EXP / evolutions are the first human trainer's.
        `getState()` sides carry `trainers` and party views `owner` / `reviveTurn`.
      - Fixed on the way: `battle.serialize()` returned the config after items had been taken from the bag, so a
        replay that used an item diverged; it now returns the config as it was at the start.
      - Dev harness: **Trainers** setup field, owner labels, per-trainer bags, a Trainers panel to drop out / join
        back (an undoable, replayed step), the catch screen; the raid preset is one human + three AI.
      - Tests: `raid.test.js`; harness tests (1 human + 3 AI, 2 humans + 2 AI, drop-out, catch); fuzz (raids with
        trainers flipping controllers, a double with two trainers); determinism (replay with `setController`);
        golden "raid" (`golden/raid.test.js`).
    - [x] 2026-12-02, M7b-7 coverage and docs: the fuzz plays every format × battle type × Gen 1–3 the ruleset
      types allow (`fuzz.test.js` "every format in every generation", 100 seeds each beyond the 200-seed cases; a
      test checks the matrix is complete). No failures came up. Docs: BattleTypes.md (Raids, ruleset `raid` rows),
      Integration.md (`player.trainers`, `owner`, per-slot bags, `setController`, the `catch` request,
      `result.trainers`, `serialize`), Events.md (`trainer:controller`, `raid:*`, raid catch fields,
      `battle:start` `layout` / `trainers`), Generations.md (Battle formats), Testing.md, TestHarness.md, data
      BattleRules.md (the `raid` block).
- [x] M8 AI (detailed plan "M8 detailed plan" below). `ai/presets.js` (the trainer-class presets `wild`, `trainer`,
      `gym_leader`, `elite_four`, `champions`, `gen_1` … `gen_8` plus PokeRogue's `random`, `smartRandom`, `smart`;
      `enemy.ai` + `aiFlags`), `ai/moveScoring.js` (checkBadMove, tryToFaint, Gen 1 type bug), PokeRogue target
      choice, `ai/switching.js` (matchup switching, dampener, boss threshold, replacements), `ai/trainerItems.js`
      (`enemy.items`, pokeemerald ShouldUseItem, decomp texts). Player-side AI trainers default to `smart` without
      switching or items. Harness Enemy AI / AI flags / Enemy items fields and the `trainer-ai-gen3` preset; a
      smart-vs-smart fuzz over every format × battle type × Gen 1–3 (no failures came up). Docs: AI.md (new),
      Integration.md, BattleTypes.md, Events.md (`item:use` with `side: 1`), Architecture.md, Testing.md,
      TestHarness.md, data BattleRules.md (`gen1AiTypeEffectiveness`, `abilityBlocks`).
- [x] M9 Phaser BattleScene (detailed plan "M9 detailed plan" below). PokeRogue-style layout on a 384×216 logical
      screen (PokeRogue's 320×180 zoomed out by 1.2) built from reusable, themeable parts (`Window`, `Menu` with `columnWidths`, `MessageBox`, `UiText`,
      `InputController`), a theme registry (`rogue` default, `gen1` … `gen4`, `'auto'` per generation; since 2026-12-04 only `dark` (was
      `rogue`) and `light` (was `gen3`), see UI.md; objects with
      `extends` and a character `windowSkin`); pure, tested modules for layout (every format), viewState, eventSteps
      (every Events.md event), CommandFlow, labels, info boxes and assets; BattleScene with `status`, music by battle
      type, `battle-complete` + `onComplete` (finishing on the `end` request, so a won raid still gets its catch);
      volume from launch data or the game registry's `volume` key, followed live (`setVolume`); the bag's balls are
      preloaded. Dev page launcher bar (preset, seed, theme, speed, background, Music and SFX sliders) and the
      harness's "Open in Phaser". All 36 presets play to the end in the browser with no errors. Docs: Scene.md (new),
      Integration.md, Architecture.md, TestHarness.md, Testing.md, CLAUDE.md.
- [x] M10 PokeRogue extras: passives (detailed plan "M10 detailed plan" below). data: `pokedex/passives.js` generated
      from PokeRogue (`scripts/gen-passives.mjs`, `getSpeciesPassive`), `abilityIs`, list-taking `is()` /
      `abilityBlocks` / calc ability inputs, passive-aware attrs, `hasAbility` / `fieldHasAbility`. Engine:
      `Battler.passive` / `hasAbility` / `abilityKeys`, `field/passives.js` (`options.extras.passives`, bosses always),
      hooks run the ability then the passive, per-key pending switch-in abilities, Transform copies the passive,
      `ability:show` `passive: true`, `switch:in` `passive`; every direct ability check, damage, crit, accuracy and the
      AI read both. Fuzz: passives cases and smart-vs-smart with passives. Harness `Passive:` lines, a Passives field
      and the `passives-gen3` preset; the scene's new ability bar (`AbilityBar`), passive tagged PASSIVE. Goldens
      unchanged. Docs: BattleTypes.md "Passives", Integration, Events, Scene, UI, TestHarness, Testing, data
      BattleRules.md.
- [x] M11 Docs + release build (2026-12-03). Every doc audited against the code (config, exports, events emitted vs
      documented, scene and harness fields, tests) and fixed; milestone tags dropped; package name corrected to
      `@spriteworld/battle` in the docs; README doc list completed; PortingReference's globalScene → ctx table;
      Architecture's phase, module and end-of-turn lists brought up to date; the empty `tags/`, `arena/`, `exp/`
      folders removed. `scenes` exports add `addText`, `setTextStyle`, `textStyle`, `shadowOffset`,
      `infoSelectedFill`, `cssToNumber`. Lib build checked (externals, no phaser or `Math.random` in the engine
      chunk, same exports and event logs as src). Gaps found, then fixed (2026-12-03): catch EXP (`catchExp`:
      CapturePhase queues ExpPhase after "Gotcha!"; a level-up from it lists `pendingEvolutions` on outcome `caught`),
      the new data feature `useModernExpSplit` (B_SPLIT_EXP, Gen 6+: participants get the full EXP, holders half), and
      `useModernScaledExp`, which only `calcExpGain` read, now applied in `splitExp`. Harness Catch EXP field and
      `catch-exp-gen3` preset. Gen 4+ absorb abilities (Storm Drain, Motor Drive, Sap Sipper, Dry Skin) were left for later; done with
      "Gen 4 and Gen 5 abilities" below.
- [x] M12 Character wiring (2026-12-03). Plan and record: `../character/docs/BattleWiring.md` (stored Pokémon shape in data,
      vitamins / PP Up / Pokérus / shiny, adapter, result handling). Play-tested by character's `e2e/battles.spec.js`
      through the real `BattleScene`: wild battle, catch into the box, white-out, level-up evolution, trainer
      (sight → prize money → defeated flag), the Old Man tutorial, nuzlocke zones, overworld encounters (8/8 pass).
      Unit suites green: character 318, battle 1961, data 18 233.
      Validated again 2026-12-04: e2e 9/9 (trainer lines added), character 321, battle 1976, data 18 237, plus a
      headless run of character's builders through the real engine for Gen 1–3. It found data's `buildMon` giving
      Gen 1 Pokémon FRLG moves, which the engine rejects; fixed in data's Gen 1 learnset. Still open (BattleWiring.md
      "Not wired yet"): no per-world ruleset (character now passes `format` for doubles and hordes, and a ruleset for
      hordes only); Gen 3 prize money in every generation.
- [x] Field indicators (2026-12-04). The battle screen shows what's going on, not just says it:
      - Poké Ball trays per side (the enemy's in trainer battles), with hover tooltips. A trainer's tray carries
        their name and sits above the enemy's info boxes (`battleLayout`'s `trainer` option).
      - Pills beside each info box for volatiles (Leech Seed, Confusion …) and stat stages.
      - Type icons on the info boxes.
      - Weather tint, particles and chip.
      - Side condition chips.
      - Light Screen / Reflect / Safeguard / Mist / Spikes drawn on the field, plus Gen 1's per-Pokémon screens.
      
      How it's built:
      - New widgets: `Tooltip`, `Pill`, `SideHud`, `WeatherView`, `SideEffectsView`.
      - Pure helpers: `indicators.js`, `fieldFx.js`, plus `layout.huds` / `layout.weather` / `spot.pills`.
      - `viewState` tracks `parties`, `sideConditions`, `slotEffects` and `weatherTurns`; `seedView` fills them at the start.
      - `BattleScene._syncIndicators()` runs after each event.
      - Theme `indicators` colours and the `tray` / `tooltip` window roles.
      - The weather tint moved out of `BattleFieldView`, fixing its `SUNNY` key (data's key is `SUN`).
      
      Docs: Scene.md "Field indicators", UI.md, Testing.md.
- [x] Shared party UI (2026-12-04). The battle's party screen and character's pause-menu POKéMON screen are the same
      widgets in `src/scenes/party/` (`PartyScreen`, `MonCard`, `MonDetailPane`, `SummaryScreen` with its MOVES /
      STATS / INFO pages), exported from `@spriteworld/battle`. Docs: SharedPartyUI.md.
- [x] Gen 4 and Gen 5 abilities (2026-12-05). See "Gen 4 and Gen 5 abilities" below.
- [x] Later-generation weather, Gens 4–9 (2026-12-07). See "Later-generation weather" below.
- [x] Work with no plan of its own here:
      - The moves of Gens 4 and up (Generations.md, `phases/ModernMoves.test.js`).
      - Terastallization, the `terastallization` battle feature (BattleFeatures.md, `TerastallizePhase`).
      - Safari Zone battles (`config.safari`, `SafariPhase`) and Pokémon Tower ghosts (`config.ghost`).
      - PokeRogue's move animations in the scene (Scene.md).
      - `LearnMoveScreen`, the screen for forgetting a move, shared with character (SharedPartyUI.md).
      - The UI gallery and the Showdown replay page (TestHarness.md).

---


## Context

The character app needs a battle engine that we own, understand and can test. The plan is a fresh port of PokeRogue's battle architecture (TypeScript, renderer-coupled, with `globalScene` used 5k times) into a new **plain-JS** Vite project, `battle/`.

**Hard constraints:**
- All Pokémon-specific data lives in `data/` (`@spriteworld/data`).
- Every calculation function takes a `generation` param, defaulting to GEN_3.
- JavaScript only; no TypeScript.
- Docs ship with the code.

**User decisions:**
1. Build both a headless engine and a new Phaser BattleScene.
2. Build on data/'s existing systems (Move classes, attrs, ability registry), fixing and extending them.
3. Mainline rules per generation, plus optional PokeRogue extras (passives, boss HP segments) behind flags.
4. Milestone 1 is Gen 1–3 content with **singles and doubles** fully working.

**Reference sources:**
- PokeRogue, for architecture:
  - `phase-tree.ts`, `phase-manager.ts`
  - `phases/move-phase.ts`, `move-effect-phase.ts`, `turn-start-phase.ts`
  - `field/pokemon.ts`
  - `data/moves/move.ts` (`initMoves()` starts at line 9409)
  - `abilities/ab-attrs.ts`, `battler-tags.ts`, `arena-tag.ts`
  - `docs/enemy-ai.md` (ours: [AI.md](AI.md))
- Local decomps, as the source of truth for Gen 2/3 numbers and ordering:
  - `decomps/pokeemerald-master` (`src/pokemon.c:3106 CalculateBaseDamage`, `battle_util.c`, `battle_script_commands.c`)
  - `decomps/pokecrystal-master`
- Gen 1 from Bulbapedia.

## Key findings that shape the plan

- **data/ attrs are dead code.** `applyMoveAttrs` reads `move._attrs`, but nothing sets it, so only the legacy `onEffect` closures (216 move classes) and `onAttack` overrides (42) are wired up.
- **data/ has known bugs:**
  - Contact abilities compare against `'physical'`, but categories are uppercase.
  - `calcBurnPower` compares against `'guts'`, but ability names are `'Guts'`.
  - Dex ability names are uppercase while the registry uses title case.
  - Attrs call `Math.random`.
  - `CalcDamage` calls `console.log`.
- **data/ has gaps:**
  - Moves have no target, flags or crit stage, and priority is incomplete.
  - Only 43 of the 76 Gen 3 abilities exist.
  - Held items have no effects.
  - There is no volatile, side-condition or terrain enum.
- **data/ has 30 uncommitted changes**, and the attrs and held-items work is untracked. Commit or branch it before M1.
- **Compatibility rule (revised 2026-11-29):** backward compatibility inside data/ no longer matters; **only character/ must keep working.** After each data/ change, character's `npm test` must pass and `npm run build` must not gain new errors. The build already fails to resolve `@spriteworld/battle`; that is out of scope.
- **Licence:** PokeRogue's LICENSE is AGPL-3.0, while data/ is MIT. We take PokeRogue's architecture and attr/hook naming only, and take the numbers from the decomps. Flagged for the user (see Risks).

## Architecture

```
data/       rules: species, move table (latest-gen base + per-gen overrides) → MoveDefs (+attrs), abilities (+attrs), held-item effects,
            per-gen mechanics (damage/crit/acc/catch/exp/status/turn-order), enums, ctx port typedef
battle/  engine (state + orchestration, renderer-free, deterministic, synchronous)
            scenes (Phaser BattleScene replays engine events with animations)
character/  consumer (wired in M12, 2026-12-03; character docs/BattleWiring.md)
```

**Attr behaviour lives in data/**, but attrs act only through an injected **context port** (`ctx`):
- `ctx.damage`, `ctx.heal`, `ctx.trySetStatus`, `ctx.changeStatStages`, `ctx.addTag`, `ctx.setWeather`, `ctx.addSideCondition`, `ctx.forceSwitch`, `ctx.queueMove`, `ctx.rng`, `ctx.message`, plus `BattlerView` getters.

battle's `BattleContext` and `Battler` implement the port, and data/ ships a `FakeBattleContext` for unit tests. This keeps "Pokémon data in data/, orchestration in battle" while staying close to PokeRogue's MoveAttr/AbAttr design.

## battle layout (mirrors character/)

```
battle/
  package.json      type:module, scripts dev/build/preview/test; dep "@spriteworld/data": "../data";
                    peerDep phaser ^3.90 (devDep too); exports ".", "./engine", "./scenes" → src
  vite.config.js    port 8087, public/ = symlinks to ../character/worlds/_base asset dirs, phaser dedupe+alias,
                    aliases @, @Engine, @Phases, @Scenes, @UI; `build` = browser build of harness → dist/;
                    `build:lib` (--mode lib) = es entries {index,engine,scenes} → dist-lib/,
                    external phaser + @spriteworld/data; index.html = dev harness
  jest.config.cjs / babel.config.cjs / jsconfig.json / __mocks__/phaser.js   (copied from character conventions)
  CLAUDE.md README.md docs/
  src/
    index.js
    engine/  Battle.js config.js
      core/     Phase, PhaseQueue (phase-tree push/unshift/deferred semantics), MovePhaseQueue
                (turn-start snapshot for gen≤7, dynamic for gen≥8), EventLog, BattleRng (seeded streams
                battle/ai/gen), BattleContext, Request, holders
      field/    Battler (+ summon/turn/battle data lifetimes), MoveSlot, BattleSide, BattleField
                (battlerIndex 0 P0, 1 E0, 2 P1, 3 E1), Trainer
      moves/    targeting, hitCheck, damage (builds input → data calcMoveDamage), applyMoveAttrs bridge
      abilities/applyAbAttrs (passive iteration behind extras flag, suppression)
      tags/     BattlerTag + ~45 Gen 1–3 tags, createBattlerTag
      arena/    Arena, Weather, ArenaTag + Reflect/LightScreen/Mist/Safeguard/Spikes/FutureSight/Wish/Sports
      items/    applyHeldItems, bagItems
      phases/   Encounter, Summon/PostSummon, TurnInit, Command/EnemyCommand, TurnStart, SwitchSummon,
                Item, AttemptCapture, AttemptRun, Move, MoveCharge, MoveEffect, Faint, MoveEnd, EndTurn,
                FaintSwitch, Victory/Exp/LevelUp/LearnMove, TrainerVictory/Money/GameOver/BattleEnd
      ai/       EnemyAI (random/smartRandom/smart), moveScoring, matchup, switching, trainerItems
      exp/      distributeExp
      text/     messages (English templates by key), format
      testing/  BattleHarness (GameManager-style), fixtures, golden/*.test.js
    scenes/  BattleScene, EventPlayer (serial event→animation queue), assets/preload (basePath),
             ui/ (MessageBox, CommandMenu, MoveMenu, TargetSelector, PartyMenu, BagMenu, HpBox w/ exp+segments,
             YesNo, LearnMove), sprites/, anim/, input/, layout.js (single+double)
    dev/     main.js, DevLauncherScene (presets: wild single, trainer single, trainer double; seed; gen;
             event-log panel), presets.js (buildMon)
```

Rule, enforced by a test: nothing under `src/engine/` imports `phaser`.

## Engine API (summary; full spec in docs/Integration.md and docs/Events.md)

```js
const battle = new Battle({ generation: GEN_3, format: 'single'|'double', type: 'wild'|'trainer', seed,
  player: { party: [buildMon specs], bag, name }, enemy: { party, ai: 'random'|'smartRandom'|'smart', trainerClass },
  field: { weather }, options: { canRun, canCatch, expEnabled, extras: { passives, bossSegments } } });
let { events, request } = battle.start();
while (request.kind !== 'end') ({ events, request } = battle.submit(response));
// request.kind: 'commands' (one SlotRequest per active player battler w/ legal moves + targetSpec),
//               'switch' (faint/batonPass/forced), 'learnMove', 'end' (BattleResult)
// commands: {type:'fight',slot,moveIndex,target?} | switch | item | ball | run
battle.getState(); battle.serialize(); Battle.replay(config, commandLog);
```

- **Events** have the shape `{seq, turn, type, ...payload}`. Every event that changes state carries the resulting values, so the scene never has to compute state.
- **Event categories:** flow, message, switch/faint, move:*, damage/heal (with cause), status/volatile, stat:change, ability:show, item:*, weather/side/field, catch:*, run:*, exp/level/move:learned/evolution:pending, boss:segment-break.
- **BattleResult:** `{outcome, turns, seed, party:[updated specs], caught, money, expGained, pendingEvolutions}` (no bag delta: bag items are taken from the game's bag as they're used).
- **Scene contract:** `scene.launch(SCENE_KEY, { battle: BattleConfig, assets: { basePath }, onComplete })`. When the battle ends the scene emits `game.events 'battle-complete'` with the result. The scene key is configurable.

## data/ additions and fixes

| Area | Files |
|---|---|
| Enums | `moves/targets.js` (MOVE_TARGET), `moves/flags.js` (MOVE_FLAG + hasFlag), `volatile.js`, `sideConditions.js`, `terrain.js`, `battleEnums.js` |
| Move fields | `target`, `flags`, `critStage`, `priority`, `effect` (pokeemerald vocabulary), `effectChance`, `effectThreshold` live **in the move table** (`moves/moveTable.js`, one row per move). A row holds the latest-gen base (from PokeRogue's Gen 9 data plus pokeemerald flags). `moves/genOverrides.js` holds only the per-gen differences (Gen 1–3 generated). Generator: `scripts/gen-moves.mjs`. There is no `getMoveMeta` |
| MoveDef | `moves/moveDefs.js`: `getMoveDef(idOrName, gen)` gives a frozen view of the gen_N Move instance, with category by type for Gen ≤ 3. From M3 it also attaches the attr list. Also `normalizeMoveKey` |
| MoveAttr v2 | `MoveAttr` gets `static key`, `canApply/apply(params)` with `ctx`, `trigger`, `chance`, and `getTargetBenefitScore`. `applyMoveAttrs(key, params)` is dual-mode, so the legacy positional call still works. Each move gets a declarative attr list keyed by id, with per-gen variants. That is about 110 Gen 1–3 attr classes, named after PokeRogue's |
| AbAttr v2 | Same pattern. All 76 Gen 3 abilities, about 40 hooks, and `getAbility(name, gen)` with name normalisation |
| Held items | `items/held/*`: all Gen 2–3 battle items and berries with `effects: HeldItemAttr[]`, plus Gen 2 name aliases |
| Bag items | `items/battle/battleEffects.js`; `BallItem.catchModifier` |
| Mechanics | `mechanics/statStages`, `crit`, `accuracy`, `catch`, `escape`, `exp`, `status`, `turnOrder`. All take `generation`, all are pure, and the engine passes the rng rolls in. Damage: `calcMoveDamage` in `pokemon/utilities/calcDamage.js` |
| Ctx port | `mechanics/context.js` (JSDoc typedefs), `mechanics/testing/FakeBattleContext.js` |
| Generation config | New fields on GEN_N: `damageFormula`, `statStageTable`, `critMode`, `hasAbilities`, `hasHeldItems`, `specialStat`, `dynamicSpeed`, `residualTiming`, `maxSpikesLayers`, `quirks{…}` | *(Superseded: the fields and `quirks` are removed; see docs/BattleFeatures.md.)*
| Types | `types/gen_{1,2,3}.js` hold the ordered decomp `MATCHUPS` + `FORESIGHT_INDEX` in a generated block. The legacy IMMUNITY/RESIST maps are derived from them. Generator: `scripts/gen-type-matchups.mjs` |
| Species | Gen 3 battle fields are written into `pokedex/{gen_3,rse,frlg}.js` (pokeemerald / pokefirered) by `scripts/gen-species-gen3.mjs`. `pokedex/battleSpecies.js` `getBattleSpecies(id, {game, generation})` gives a camelCase view |
| Fixes | Contact check uses `hasFlag(CONTACT)`; Guts check is case-insensitive; `console.log` removed from calcs |
| Legacy | `onEffect`/`onAttack`/`MOVE_EFFECTS`/`MOVE_OVERRIDES`/`CalcDamage.calculate`/`calcEscape`/`calcAccuracy`/`comparePriority` were removed in M12 (2026-12-03); see data `docs/BattleRules.md` "Legacy" |

## data/ refactor (2026-11-29) and how it maps onto the milestones

Two data/ documents drive this work:
- `data/docs/DecompIntegration.md` (**done**). The M1 parallel tables (`moves/meta/`, `types/matchups/`, `pokedex/battle/`) were folded into the existing files and deleted. The generators now write into those files.
- `data/docs/RefactorPlan.md`, a phased cleanup. Its phases are scheduled alongside the battle milestones:

| RefactorPlan phase | When | Content |
|---|---|---|
| Phase 0: housekeeping | user (commits); tooling items whenever convenient | commit data/; `npm test` → plain `jest`; drop ts-jest; delete dead files after a grep; rebuild `dist/`. **Done 2026-12-07** except rebuilding `dist/` (still stale; consumers read `src/`) |
| Phase 1: live bugs | **before M2** | `STATS.SP_ATTACK`/`SP_DEFENSE` in the move attr registry; generation passed to `BasePokemon` stats and `getMaxHp`; numeric `generation` handled everywhere via `genNumber`; Snow Warning / Dry Skin → Gen 4; charge messages from the decomp |
| Phase 2: one source per rule | M2–M3, as the engine starts calling each rule | category split, crit, stage tables and type charts each have a single source; `battleRulesFor` returns a frozen copy; mechanics read `damageFormula`/`critMode`/`statStageTable`; catch delegates to `mechanics/catch.js`; no circular imports |
| Phase 3: behaviour (attrs v2) | **M3–M6** (this is the attr work) | `getMoveDef` attaches attrs; attrs act only through ctx; `priority.js`/`multiHit.js`/`multiTurn.js` move onto Move fields; abilities use UPPER_SNAKE keys; held items are generated |
| Phase 4: data tables | after M11 (optional; not needed by the engine). **Done 2026-12-08**, except item ids, kept as they were | national dex from gen_9 plus deltas, one move list, learnsets by id, generated item ids |

**What this changes for the engine:**
- Read move data only through `getMoveDef(id, generation)`. Never read the move table or gen lists directly.
- Damage is `calcMoveDamage(input, generation)` from data's root export (implemented in `pokemon/utilities/calcDamage.js`).
- Type effectiveness is `Mechanics.getTypeMultipliers`, which is backed by `GEN_N.typeChart.MATCHUPS`.

## M3 detailed plan (2026-11-30)

**Attrs are keyed by move effect.** Every MoveDef already carries a pokeemerald `effect` (`PARALYZE_HIT`, `RECHARGE` …)
and an `effectChance`. data/ maps effect → attr list (`moves/attrs/effectAttrs.js`), with per-gen variants where a
generation behaves differently, and `getMoveDef` attaches the result as `def.attrs` (frozen). The old name-keyed
`moveAttrRegistry` and the v1 positional attrs are dead code (nothing set `move._attrs`) and are replaced.

**MoveAttr v2** (`data/src/moves/attrs/MoveAttr.js`): `static key`, `trigger`, `canApply(p)` / `apply(p)` where
`p = { ctx, user, target, move, ...trigger fields }`; `user`/`target` are ctx `BattlerView`s and every change goes
through `ctx`. `applyMoveAttrs(trigger, p)` runs the move's attrs for one trigger. Secondary attrs (`secondary: true`)
roll `move.effectChance` once per target via `rollEffectChance` (label `effectChance`).

| Trigger | When the engine fires it | Fields | Attrs |
|---|---|---|---|
| `charge` | before accuracy, once | `charging` (out) | ChargeAttr (Razor Wind, Solar Beam, Skull Bash, Sky Attack, Fly/Dig/Dive/Bounce) |
| `accuracy` | per target, before the hit roll | `accuracy`, `fail` (out) | OhkoAttr (level check and Gen 3 accuracy) |
| `hits` | once | `hitCount` (out) | MultiHitAttr (2–5, fixed 2, Twineedle) |
| `damage` | per target, replaces the formula | `fixedDamage` (out) | FixedDamageAttr (Sonic Boom, Dragon Rage, level damage, Super Fang, Psywave), OhkoAttr |
| `hit` | per target after a successful hit, or after a status move lands | `damage` | status, stat stages, flinch, confuse, drain, heal, Rest, protect/endure, weather, Haze, Focus Energy, Leech Seed, bind |
| `afterMove` | once, after all targets | `totalDamage`, `anyHit`, `targetFainted` | recoil, recharge, rampage, explosion |

**Engine (`battle`):**
- `core/BattleContext.js` implements the ctx port over Battle; `field/BattlerView.js` gives attrs read-only views.
  Every ctx change emits its event (`status:set`, `stat:change`, `volatile:add`, `heal`, `damage` with a cause, `weather:set` …).
- `ctx.rng.int(n, label)` / `chance(num, den, label)` take an optional label so tests can force single effects
  (`effectChance`, `sleepTurns`, `confusionTurns`, `multiHit`, `protect` …). FakeRng ignores the label.
- Battler volatile tags become a keyed map (`summon.tags`); status counters `statusTurns` (sleep) and `summon.toxicCounter`.
- `phases/MovePhase.js` runs pokeemerald's attack-canceller order: sleep → freeze (thaw roll / thawing move) → recharge →
  flinch → confusion (self-hit, 40-power typeless) → paralysis; then PP, charge, targets, accuracy, damage/hits, `hit`
  attrs, `afterMove` attrs. Protect blocks moves with the PROTECT flag.
- `phases/EndTurnPhase.js` runs the residual order from pokeemerald `battle_util.c`: weather countdown and Sandstorm/Hail
  damage, then per battler in turn order: Leech Seed, poison, toxic, burn, bind, rampage/lock countdowns, then
  turn-scoped tags (flinch, protect) clear.
- Gen 1 runs residual damage at end of turn in M3; the Gen 1 after-each-move timing and partial-trap lock are M4 quirks (done in M4e: `ResidualPhase`).

**Not in M3 (M4):** screens/Mist/Safeguard/Spikes (ArenaTags), Disable/Encore/Taunt, Counter/Bide, Metronome/Mirror Move,
Transform/Substitute, crash damage, Dream Eater/Snore/Sleep Talk preconditions, Baton Pass/Roar, Gen 1/2 quirks.

**Verify:** data attr tests against FakeBattleContext; battle harness tests translated from PokeRogue's move tests
(Gen 3 expectations); goldens updated on purpose; fuzz still green.

## M4 detailed plan (2026-11-30)

M3 left 39 damaging effects and 63 status effects of Gens 1–3 unmapped (`attrs === null`). M4 maps all of them, in
five batches. Each batch ships with data attr tests (FakeBattleContext), engine harness tests and doc updates.

**New attr trigger `power`** (per target, per hit, before the damage formula). Fields: `power` (in/out, starts at the
move's power), `moveType` (in/out), `dmgMultiplier` (out; Gen 3 `sDMG_MULTIPLIER`, folded into power in Gen 1/2),
`hitIndex`, `noRandom`/`noCrit` (Spit Up), `leaveOneHp` (False Swipe), `skipDamage` (Present heal branch).
**New trigger `miss`** (per target when the move misses or is protected against): crash damage. `p.estimateDamage()`
gives the damage the move would have dealt.

**Engine pieces:**
- Side conditions: `BattleSide.conditions` (Reflect, Light Screen, Mist, Safeguard 5 turns; Spikes layers). Field
  conditions: `BattleField.conditions` (Mud/Water Sport, tied to the user being on the field in Gen 3).
  `ctx.addSideCondition / removeSideCondition / addFieldCondition`. End of turn counts them down before weather
  (pokeemerald DoFieldEndTurnEffects order). Spikes hurt on switch-in (1/8, 1/6, 1/4; Flying and Levitate are immune).
- `computeDamage` reads screens, sports, Charge, Helping Hand and Foresight, and takes power/type/multiplier overrides.
- Gen 1 Reflect/Light Screen/Mist are volatiles on the user (`*_GEN1`), not side conditions.
- New ctx methods: `removeSideCondition`, `setTypes`, `setStatStages`, `cureTeam`, `scatterCoins`.
- `CommandPhase` move restrictions (Disable, Encore, Taunt, Torment, Imprison) in M4b; `ctx.forceSwitch` and friends in M4d (done);
  called moves use the `call` trigger instead of `ctx.queueMove` (M4c).

| Batch | Moves |
|---|---|
| M4a power/field/simple status | Low Kick, Flail/Reversal, Return/Frustration, Magnitude, Hidden Power, Facade, SmellingSalt, Eruption/Water Spout, Weather Ball, Revenge, Rollout/Ice Ball, Fury Cutter, Triple Kick, Present, Endeavor, False Swipe, Dream Eater, Snore, Secret Power, Sky Uppercut, Jump Kick crash, Pay Day, Rapid Spin, Brick Break; Reflect, Light Screen, Mist, Safeguard, Spikes; Belly Drum, Pain Split, Heal Bell/Aromatherapy, Psych Up, Memento, Curse, Refresh, Charge, Stockpile/Spit Up/Swallow, Ingrain, Yawn, Nightmare, Attract, Foresight/Odor Sleuth, Lock-On/Mind Reader, Destiny Bond, Perish Song, Mud/Water Sport, Camouflage, Conversion, Conversion 2 |
| M4b restrictions and reactive moves | Disable, Encore, Taunt, Torment, Imprison, Spite, Grudge, Uproar, Rage, Bide, Counter, Mirror Coat, Focus Punch, Substitute, Future Sight/Doom Desire, Wish, Helping Hand, Follow Me, Magic Coat, Snatch |
| M4c called/copied moves and items | Metronome, Mirror Move, Sleep Talk, Assist, Nature Power, Mimic, Sketch, Transform, Role Play, Skill Swap, Trick, Recycle, Thief/Covet, Knock Off |
| M4d switching | Roar/Whirlwind, Teleport, Baton Pass, Pursuit on switch-out, Beat Up |
| M4e quirks and coverage | Gen 1 residual after each move, partial-trap lock, Gen 1/2 Counter/Hyper Beam/Focus Energy quirks; coverage test (every Gen 1–3 move mapped or plain), fuzz over every move, Gen 1 and Gen 2 goldens |

## M5 detailed plan (2026-11-30)

The legacy `data/src/abilities/` (positional `canApply(pokemon, args)`, about 43 abilities, no ctx) has no users
outside data/, so it is replaced outright. Every one of the 76 Gen 3 abilities gets an entry; pokeemerald
(`battle_util.c AbilityBattleEffects`, `battle_script_commands.c`, `pokemon.c CalculateBaseDamage`) is the reference.

**AbAttr v2** (data `abilities/AbAttr.js`), shaped like MoveAttr v2: `static key`, `trigger` (a hook name),
`canApply(p)` / `apply(p)` on a params object with `ctx`, `holder` (BattlerView of the ability's owner) and hook
fields. `getAbility(nameOrKey, gen)` normalises the name (`'Huge Power'`, `'HUGE_POWER'`) and returns
`{ id, name, attrs }` (null before Gen 3). `applyAbAttrs(hook, p)` runs the holder's attrs for that hook and returns
whether one applied; an applied attr with `showAbility` calls `ctx.showAbility(holder)` (event `ability:show`).
Abilities whose effect already sits in a formula (damage, accuracy, speed, escape, the move attrs) carry a
`FormulaAbAttr` marker naming where; abilities with no battle effect in Gen 3 (Stench, Illuminate, Cacophony,
Pickup until M6) carry `NoBattleEffectAbAttr`. The coverage test needs one of the two or a real attr for all 76.

**Hooks** (pokeemerald call site in brackets):

| Hook | Where the engine calls it | Abilities |
|---|---|---|
| `switchIn` | after a send-out and its Spikes (`Cmd_switchineffects`); battle start: all leads in speed order, then Intimidate, then Trace (`TryDoEventsBeforeFirstTurn`) | Drizzle, Drought, Sand Stream, Intimidate, Trace, Forecast, Cloud Nine / Air Lock (Castform refresh) |
| `moveBlock` | per target, after "X used Y!" and PP, before Magic Coat (`ABILITYEFFECT_MOVES_BLOCK`) | Soundproof |
| `absorb` | per target, after the accuracy check passes (`JumpIfMoveFailed`) | Volt Absorb, Water Absorb, Flash Fire |
| `preStatus` | `ctx.trySetStatus` | Limber, Immunity, Water Veil, Magma Armor, Insomnia, Vital Spirit |
| `preTag` | `ctx.addTag` | Own Tempo (confusion), Oblivious (infatuation), Inner Focus (flinch) |
| `preStatDrop` | `ctx.changeStatStages` for drops from another battler | Clear Body, White Smoke, Keen Eye, Hyper Cutter |
| `afterHit` | per hit, after the move's own `hit` attrs (`MOVEEND_SYNCHRONIZE_TARGET`, `MOVEEND_ON_DAMAGE_ABILITIES`) | Synchronize, Rough Skin, Static, Poison Point, Flame Body, Effect Spore, Cute Charm, Color Change |
| `cureCheck` | every active battler at move end (`ABILITYEFFECT_IMMUNITY`) | the status-immunity abilities and Own Tempo / Oblivious cure what they now block |
| `endTurn` | EndTurnPhase, per battler (`ENDTURN_ABILITIES`) | Rain Dish, Shed Skin, Speed Boost, Truant |
| `switchOut` | SwitchPhase / Baton Pass before the battler leaves | Natural Cure |
| `beforeMove` | MovePhase cancellers (`CANCELLER_TRUANT`) | Truant |
| field queries | `ctx` helpers / engine | Damp (Self-Destruct, Explosion), Pressure (PP), Shield Dust, Serene Grace, Early Bird, Liquid Ooze, Lightning Rod, Cloud Nine / Air Lock (`field.effectiveWeather`) |

| Batch | Content |
|---|---|
| M5a framework | AbAttr v2, registry for all 76 (markers included), `applyAbAttrs`, engine glue (`ctx.showAbility`, `ability:show`), effective weather, `switchIn` (weather, Intimidate, Trace, Forecast), `moveBlock`, `absorb`; legacy ability code removed |
| M5b immunities and contact | `preStatus`, `preTag`, `preStatDrop`, `cureCheck`, Synchronize, contact abilities, Color Change, Shield Dust, Serene Grace, Liquid Ooze |
| M5c turn and move flow | `endTurn`, Truant, Damp, Pressure, Early Bird, Natural Cure, Battle / Shell Armor, Levitate and Wonder Guard texts |
| M5d coverage | coverage test (every Gen 3 ability and every dex ability name resolves), translated PokeRogue ability tests, ability golden, docs |

Lightning Rod's doubles redirection lands with M7's targeting (Gen 3 Lightning Rod has no immunity); Pickup's
post-battle item with M6.

## M6 detailed plan (2026-12-01)

References: pokeemerald `src/data/items.h` (holdEffect, holdEffectParam), `battle_util.c ItemBattleEffects`,
`battle_script_commands.c` (Cmd_handleballthrow, Cmd_getexp, Cmd_getmoneyreward), `battle_main.c`;
pokecrystal `data/items/attributes.asm`, `engine/battle/core.asm` (held items, EXP), `engine/items/item_effects.asm`
(PokeBallEffect); pokered `engine/items/item_effects.asm` (ItemUseBall).

**Item identity.** A MonSpec's `item` and bag entries use data's snake_case item ids (`'leftovers'`, docs/items.md);
the engine also accepts the upper-snake form. Data gets one held-item table generated from the decomps:
`getHeldItem(id, gen)` → `{ id, name, holdEffect, param, berry? }` (null before Gen 2, or for an item with no hold
effect in that gen). `holdEffect` keys are pokeemerald's (`LEFTOVERS`, `FIRE_POWER`, `EVASION_UP`, `RESTORE_HP`);
Gen 2 effects map onto the same key where they behave the same and keep a Gen 2 key otherwise. `BattlerView` splits
into `item` (the id, for Thief / Trick / Knock Off) and `holdEffect` / `holdParam` (for formulas and attrs); data's
formulas already read hold effects (damage, crit, accuracy, turn order, escape), so the engine passes the resolved
key instead of the raw item.

**HeldItemAttr v2** (data `items/held/attrs/`), shaped like AbAttr v2: `trigger` hook, `canApply(p)` / `apply(p)`
with `ctx` and `holder`; `applyHeldItem(hook, p)`. Consuming an item goes through `ctx.consumeItem(view)` (sets
`battleData.usedItem` for Recycle, emits `item:consume`). Hooks (pokeemerald `ItemBattleEffects` cases):

| Hook | Where | Items |
|---|---|---|
| `hpCheck` | after damage / at end of turn when HP ≤ threshold (`ITEMEFFECT_NORMAL`, `ITEMEFFECT_MOVE_END`) | Oran / Sitrus / Berry / Gold Berry, Figy … Aguav (confuse on disliked flavour), Liechi … Salac, Lansat, Starf |
| `statusCheck` | after a status or confusion is set, and at end of turn | Cheri … Lum, PRZCureBerry … MiracleBerry, Persim / Bitter Berry, Mental Herb (infatuation) |
| `endTurn` | EndTurnPhase (`ENDTURN_ITEMS`) | Leftovers, Leppa / Mystery Berry (empty PP) |
| `statDropCheck` | after a stat drop | White Herb |
| `afterHit` | per hit on the attacker (`ITEMEFFECT_KINGSROCK_SHELLBELL`) | King's Rock (flinch), Shell Bell |
| `beforeFaint` | in `ctx.damage` for a would-be KO | Focus Band |
| `onChoose` | CommandPhase / restrictions | Choice Band lock (Gen 3) |
| formula-only | data formulas | type boosters, Sea Incense, Light Ball, Thick Club, Metal Powder, Deep Sea Tooth / Scale, Soul Dew, Scope Lens, Lucky Punch, Stick, BrightPowder / Lax Incense, Quick Claw, Macho Brace, Smoke Ball |
| after battle | EXP / money / evolution | Exp. Share, Lucky Egg, Amulet Coin, Everstone, Soothe Bell (level-up friendship) |

**Bag items.** Command `{ type: 'item', slot, itemId, target? }` (target = party index for medicine, or the active
battler) runs first in the turn, before Pursuit and moves (Gen 3 action order). Data's bag item classes get
`battleUse(ctx, target, gen)`: HP / status medicine, Ether / Elixir (pick a move: `moveIndex`), X items, Guard Spec.
(Mist), Dire Hit (Focus Energy), Poké Doll / Fluffy Tail (escape from a wild battle), Full Restore, Revive on a
party member. The item is taken out of the game's bag (`player.bag`) when it's used; the result carries no bag delta. Trainer AI items (Hyper Potion, Full Heal, X items) belong
to M8.

**Catching.** Command `{ type: 'ball', itemId }` (wild singles; in wild doubles the target must be the only foe left,
pokeemerald). Data adds pokered ItemUseBall and pokecrystal PokeBallEffect (with its status bug and Gen 2
Apricorn balls) next to the Gen 3 formula. `CapturePhase` emits `catch:throw`, `catch:shake` (0–3), `catch:success` /
`catch:fail`, adds the caught spec to `result.caught` (ball, met level) and ends the battle; trainer battles block
the ball ("The TRAINER blocked the BALL!"). Ball context: turn (Timer), level (Nest), types (Net), caught before
(Repeat, from config `caughtSpecies`).

**EXP (M6d, done 2026-12-02).** Rules from pokeemerald `Cmd_getexp` / `MonGainEVs` / `BattleScript_LevelUp`,
pokecrystal `GiveExperiencePoints` and pokered `GainExperience`:

- **Participants.** Each foe's `summon.participants` holds the player party indexes that were on the field while it
  was: set to the living player actives when the foe comes in (`BattleField.place`), and each player Pokémon sent in
  is added to every active foe's set. Switching out does not remove it (pokeemerald `gSentPokesToOpponent` is only
  rebuilt when a foe is sent in). FaintPhase takes the set before the foe leaves the field and queues `ExpPhase`.
- **Split (data `Mechanics.splitExp`).** Gen 3: base EXP × level / 7; with a living Exp. Share holder, participants
  share half and holders share half (one line for a Pokémon that is both); minimum 1; Lucky Egg, trainer and traded
  ×1.5 each ("a boosted" for traded only); level-100 and fainted Pokémon get nothing. Gen 2: halve base stats and EXP
  when a holder lives, a participant pass and a holder pass, each divided by its count; traded / trainer / Lucky Egg
  boosts. Gen 1: divide by living participants, traded then trainer ×1.5, no Exp. All.
- **EVs / stat exp.** Gen 3 full EV yield (`gainEvs`: Pokérus ×2, Macho Brace ×2, 510 / 255 caps). Gen 1/2 stat exp
  from the base stats (`gainStatExp`, Pokérus Gen 2, cap 65535), stored in `evs` with Special in both special stats.
- **Level-up.** Gen 3 one level at a time, each with "grew to LV. N!" and that level's moves; Gen 2 one message for
  the final level, then the moves for every level passed; Gen 1 one message and the final level's moves only.
  Stats are recalculated on level-up only, HP rises by the max-HP gain, friendship +5/+3/+2 (Soothe Bell ×1.5,
  Luxury Ball +1, Gen 3).
- **Learnsets.** data `getLevelUpMoves(species, level, gen)` from new generated tables (pokered `evos_moves.asm`,
  pokecrystal `evos_attacks.asm`, pokeemerald `level_up_learnsets.h`). A known move is skipped; a free slot learns
  it; four moves suspend with a `learnMove` request (`{ forget: index | null }`; HMs, data `isHmMove`, can't go).
- **Evolutions.** `result.pendingEvolutions` on a win only, for Pokémon that levelled up in the battle, from data
  `getLevelUpEvolution` (first match Gen 1/2, last match Gen 3; Everstone from Gen 2; day/night needs
  `field.timeOfDay`). The engine never changes the species.
- **Events** `exp:gain`, `level:up`, `move:learned`, `move:not-learned`, `evolution:pending`; `options.exp: false`
  turns EXP off.

**Trainers and money (M6e, revised 2026-12-02).** User decisions: prize money comes from the trainer
configuration (the game works it out; no trainer-class money table), the Amulet Coin is a held item (done in M6a),
and badges are game flags the game passes in.

- **Prize money.** `enemy.prizeMoney` (a number, trainer battles only) is the prize as the game set it. On a win:
  "PLAYER got ¥N for winning!" with N = prizeMoney × `prizeMultiplier` (Amulet Coin ×2; pokeemerald
  `GetTrainerMoneyToGive` / pokecrystal `.DoubleReward` multiply the prize), right after the defeat text.
- **Pay Day.** On a win, the coins × `prizeMultiplier` (pokeemerald `Cmd_givepaydaymoney`, pokecrystal
  `CheckPayDay` double them too) with "PLAYER picked up ¥N!". Nothing on any other outcome (all three games).
- **Result.** `money` = prize + Pay Day (what the game adds), with `prizeMoney` and `payDayMoney` beside it.
  Event `money:gain { source: 'prize' | 'payDay', amount }`.
- **Blackout money is left to the game.** pokeemerald halves the money in the overworld (`DoWhiteOut`), pokered /
  pokecrystal after the battle too; the engine reports the `lose` / `draw` outcome and the game charges it (FRLG
  uses a badge-based amount).
- **Badges.** `player.badges`: badge numbers 1–8 the player owns, from the game's flags. Data `mechanics/badges.js`:
  - which badge boosts which stat, per table: `gen1` Boulder (1) Attack, Thunder (3) Defense, Soul (5) Speed,
    Volcano (7) Special (pokered `ApplyBadgeStatBoosts`); `gen2` Zephyr (1) Attack, Plain (3) Speed, Mineral (6)
    Defense, Glacier (7) Sp. Atk + Sp. Def (pokecrystal `BadgeStatBoosts`); `gen3` badge 1 Attack, 3 Speed,
    5 Defense, 7 Sp. Atk + Sp. Def (pokeemerald `ShouldGetStatBadgeBoost`, `GetWhoStrikesFirst`; FRLG the same
    flags).
  - Gen 1/2: ×9/8 (stat + stat/8, cap 999) on the staged stat, before burn / paralysis; a crit that ignores stages
    ignores the boost (the games read the unboosted stats). Gen 3+: ×110/100 on the raw stat before stages
    (damage), after stages for Speed.
  - The battle feature `badgeBoosts: 'gen1' | 'gen2' | 'gen3' | 'none'` (default by generation; `'none'` Gen 4+)
    picks the table.
  - Bugs: `faithfulBugsGen2`, the Glacier Badge boosts Sp. Def only when the staged Sp. Atk is 206–432 or 661+
    (pokecrystal docs/bugs_and_glitches.md); `faithfulBugsGen1`, the boosts stack: when the player's Pokémon's
    own move raises a stat, or a foe's move lowers one, that stat goes back to one boost and every other badge stat
    gains one more (pokered effects.asm), and a level-up in battle resets all to one.
  - Only the player's side gets them. The game passes no badges for battles that have none (link, Battle Tower,
    Secret Bases).
- **Pickup.** On a win only (pokeemerald `BattleScript_PayDayMoneyAndPickUpItems`), each party Pokémon whose own
  ability is Pickup and that holds nothing finds an item 1 time in 10 (fainted ones too): data `rollPickup`, tables
  `emerald` (by level band, the 98/99 rare rolls) and `frlg`, picked by the `pickupTable` battle feature (default
  `emerald`). The item becomes the party Pokémon's held item; event `item:pickup`, no text (the games print none).
- **Also closes M6:** trapping on run and switch (Shadow Tag, Arena Trap, Magnet Pull block the player; Gen 3
  Smoke Ball and Run Away escape anything when running; pokeemerald `IsRunningFromBattleImpossible`).

| Batch | Content |
|---|---|
| M6a held items | decomp-generated held-item table, `getHeldItem`, BattlerView `item` / `holdEffect` / `holdParam`, HeldItemAttr v2 + all Gen 2–3 battle items, engine dispatch (`items/heldItems.js`), `ctx.consumeItem`, harness tests |
| M6b bag items | `battleUse` on data's bag items, the `item` command, items taken from the live `player.bag`, harness tests |
| M6c catching (done) | Gen 1/2 catch formulas, ball context, `CapturePhase`, catch events, wild catch golden |
| M6d EXP (done) | participants, EXP / EVs / stat exp, level-up, learn-move request, pending evolutions, Exp. Share / Lucky Egg / Macho Brace, harness learn-move screen |
| M6e trainers (done) | prize money (`enemy.prizeMoney` × Amulet Coin), Pay Day text, badge boosts (`player.badges`, `badgeBoosts` feature, Gen 1 stacking / Gen 2 Glacier bugs), Pickup (`pickupTable`), trapping on run/switch, trainer level-up golden, docs; blackout money left to the game |
| M7 doubles complete (done) | Lightning Rod redirection and `useModernAbilities`, Pressure on the planned target, targeting tables, trainer double golden, doubles fuzz with targeting abilities, docs |

## M7 detailed plan (2026-12-02): doubles complete

Audit at the start of M7: most doubles work landed earlier. Two-slot `commands` and `switch` requests, every
`MOVE_TARGET` in `resolveTargets`, spread ×0.5 (feature `useModernSpreadMultiplier`), screens ×2/3, fainted-target
retargeting (feature `retargetFaintedTargets`), Follow Me, Helping Hand, Pressure counting per target kind, faint
replacement per empty slot and a doubles fuzz all exist. What is left:

- **Lightning Rod redirection** (pokeemerald `HandleAction_UseMove`, Gen 3): in a battle with more than one
  Pokémon per side, a chosen Electric move (any target but the user) whose chosen target hasn't got Lightning Rod
  goes to the user's foe with Lightning Rod that is earliest in this turn's order (not the chosen one). Follow Me
  comes first. A move another move called (Metronome) isn't redirected (`GetMoveTarget` has no Lightning Rod
  check). Text after "X used Y!": "Z's LIGHTNING ROD took the attack!" (`BattleScript_TookAttack`); the move then
  hits normally (no Gen 3 immunity). `ability:show` for the holder before the text; `move:use` lists it as the target. Gen 4 (allies too)
  and Gen 5+ (immunity, Sp. Atk +1): both are the `abilityGen` battle feature now (follow-ups below). Pokeemerald checks no HP in its loop; a fainted holder is
  skipped here (it has left the field in every case the engine can produce).
- **Pressure on the redirected target**: `Cmd_ppreduce` reads `gBattlerTarget`, which Follow Me and Lightning Rod
  already set, so the one-target Pressure check uses the centre of attention or the Lightning Rod holder.
- **Follow-up: targets before PP**: `HandleAction_UseMove` also replaces a fainted pick and rolls a random
  target before the script runs, so `MovePhase.planTargets` (in `start`, before `usePp`) works out the whole target
  list; `execute` uses it, and `pressureCount` reads its first battler. A called move works out its own.
- **Follow-up: `useModernAbilities` feature** (boolean, default Gen 5+; the switch for later ability reworks):
  on, any other battler's Lightning Rod draws (allies too) and data `TypeAbsorbStatAbAttr('ELECTRIC', 'spAttack')`
  absorbs any Electric move aimed at the holder, Sp. Atk +1 or "made X ineffective!" at +6. Gen 4's in-between
  Lightning Rod (allies drawn, no immunity) has no setting. Superseded by `abilityGen` (next).
- **Follow-up: `abilityGen` feature** (2026-12-05; number 3–9, default the generation, 3 at the least): a boolean
  can't say "Gen 4 abilities", and each later rework would need its own flag. Instead data's AbAttr takes
  `since` / `until` (generation numbers, inclusive), checked against `abilityGen` by `AbAttr.appliesIn`;
  `applyAbAttrs`, `abilityRunsOn` and `abilityBlocks` skip an attr out of range. Lightning Rod's absorb is
  `{ since: 5 }`, and `lightningRodTarget` draws allies' moves from `abilityGen` 4. A changed behaviour is two attrs,
  `until: N - 1` and `since: N` (the next candidate: Gen 5 Sturdy, which survives any hit from full HP, as a
  `since: 5` attr on a `preventFaint`-style hook beside Endure and Focus Band in `MovePhase`). Per-ability
  overrides (`abilityGenOverrides`) wait until a world asks for them.
- **Targeting tables**: a test of `choosableTargets` and `resolveTargets` for every `MOVE_TARGET` from each
  doubles position, so the table in docs/BattleTypes.md stays true.
- **Golden "trainer double"**: Gen 3 trainer double with spread moves, Follow Me, Helping Hand, Lightning Rod,
  a faint replacement and a two-slot switch request.
- Docs: BattleTypes (doubles table), PortingReference (Lightning Rod), Testing.
- Doubles fuzz: an opt-in ability pool so the random doubles meet Lightning Rod, Pressure and trapping.

## M7b detailed plan (2026-12-01): battle formats and rulesets

The user wants four new battle formats on top of single and double, and a battle **ruleset per world**, so the
roguelike can later customise battles completely. M7b comes after M7, so it builds on finished doubles.

| Format | Player | Enemy | Types | What's new |
|---|---|---|---|---|
| `single` | 1 | 1 | wild, trainer | — |
| `double` | 2 | 2 | wild, trainer | — |
| `triple` | 3 | 3 | wild, trainer | Gen 5 adjacency, the Shift command, auto-centring. Not rotation battles |
| `horde` | 1 | 5 | wild | Five wild Pokémon against one; catching only once one is left |
| `boss` | 2 | 1 | wild, trainer | One boss with PokeRogue HP segments against two of the player's Pokémon |
| `raid` | 4 (one trainer each, 1 Pokémon) | 1 | wild | Four trainers against a segmented boss. Slots with no human controller are played by the AI |

**User decisions (2026-12-01):**
- Raid: slots with no human controller are played by the AI, including when a player drops out mid-battle.
- Boss and raid toughness: PokeRogue boss HP segments (pulled forward from M10), not Max Raid shields.
- Which formats are allowed is decided by a **battle ruleset per world**, not hard-coded per generation.
- Roadmap: after M7.

**Defaults I chose; each is a ruleset setting the user can change:** horde is wild-only; raids can't be run
from; triples use Gen 5 adjacency; the boss acts once per turn.

### Rulesets

> Done 2026-12-02 as `config.ruleset` (see the M7b-1 progress entry, which supersedes the sketch below: no
> `generation` / `quirks` in it, no `resolveBattleRules`; data `resolveRuleset` instead).

> Note (2026-12-02): data `pokedex/battleRules.js` and `generation.quirks` are gone. Single rules and the Gen 1/2
> bugs are battle features (docs/BattleFeatures.md); a ruleset adds formats and options on top of them.

A ruleset is plain data: the generation's `BattleRules` (data `pokedex/battleRules.js`, since removed) plus new fields,
with a world's overrides merged on top.

```js
// character/worlds/<world>/battleRules.js (M12), passed to the engine as config.rules
export default {
  generation: 3,
  formats: ['single', 'double', 'triple', 'horde', 'boss', 'raid'],
  formatTypes: { horde: ['wild'], raid: ['wild'] },
  options: { maxTurns: 1000, extras: { passives: false } },
  horde: { catchWhenOneLeft: true },
  boss: { actionsPerTurn: 1 },
  raid: { canRun: false, turnLimit: null, faintLimit: null, reviveAfter: null, catchOnWin: true },
  quirks: { /* overrides of the generation's quirks */ },
};
```

- **data:**
  - New fields on `BattleRules`: `formats`, `formatTypes`, `options`, and per-format
    blocks (`triple`, `horde`, `boss`, `raid`).
  - Default rulesets follow mainline: Gens 1–2 allow `single` only; Gen 3 allows `single` and `double`. No
    Gen 1–3 game has the new formats, so a world turns them on.
  - `resolveBattleRules(generation, overrides)` deep-merges a world ruleset onto the generation's rules. Unknown
    keys throw, so typos surface.
  - The resolved object is a full generation config (`{ ...GEN_N, ...rules }`). It goes everywhere the engine
    passes `generation` now, so a world's overrides reach every data calc through the existing gen param.
  - Rule lookups read the passed object, not `battleRulesFor(n)`. Mechanics that branch on the gen number
    become overridable one at a time, as they move to read rules; M7b converts the rules the new formats need.
- **engine:**
  - `config.rules` takes a partial ruleset. `normalizeConfig` resolves it, then checks `format` and `type`
    against it. The hard-coded "Double battles need generation 3 or later" check becomes "generation 2's
    ruleset allows: single".
  - Ruleset `options` are defaults; the battle's own `options` override them.
  - With no `rules`, the battle behaves exactly as today: the existing goldens must not change.

### Field: N slots per side

- **Indexing:** keep `battlerIndex = slot * 2 + side`. Indexes are sparse when the sides differ in size:
  - horde: player 0; enemy 1, 3, 5, 7, 9
  - raid: player 0, 2, 4, 6; boss 1
  - boss: player 0, 2; boss 1

  Single and double keep their exact indexes. Events carry `side` / `slot` beside every battlerIndex, so
  renderers never decode one.
- **Done ahead of M7b (2026-12-01):** the indexing and field-order helpers (now in data), positions on events and
  requests, `activeBattlers()` over unequal sides, `FakeBattleContext` placement by side and slot, and the six
  `FORMAT_LAYOUT`s running on the field (see the progress entries).
- **Layouts:** data `battleEnums.js` holds the `FORMAT_LAYOUT`s (`{ player, enemy, adjacency }`; done). The ruleset
  is the gate (`types` / `minGeneration` were removed 2026-12-02).
  `format` may also be a custom layout object, `{ player: 1–5, enemy: 1–5, adjacency }`, for roguelike
  rulesets. A custom layout must also be allowed by the ruleset.
- **Adjacency:** `field.isAdjacent(a, b)`.
  - `all` (single, double, horde, boss, raid): everyone is adjacent to everyone.
  - `line` (triple, Gen 5): allies are adjacent when their slots are next to each other. Foes are adjacent
    when `|slotA − (n − 1 − slotB)| ≤ 1`, so the left Pokémon can't reach the foe on the far side.
- **Targeting:** `choosableTargets` and `resolveTargets` respect adjacency:
  - `NEAR_*` targets and spread moves (`ALL_NEAR_ENEMIES`, `ALL_NEAR_OTHERS`) reach only adjacent battlers.
  - `OTHER`, `ALL_ENEMIES` and `ALL_OTHERS` reach anyone.
  - A move aimed at a fainted foe moves to an adjacent foe.
  - Follow Me draws only the moves that could have reached it.
  - Data's move targets use the `NEAR_*` / any distinction (done 2026-12-02: the 24 Showdown `any` moves are `OTHER`).
- **Generalise the doubles rules** from "two" to "more than one" (done 2026-12-01; the spread multiplier is the `useModernSpreadMultiplier` battle feature):
  - spread damage (`useModernSpreadMultiplier`, applied when more than one target is standing);
  - screens ×2/3 (when the defending side has more than one Pokémon out);
  - the plural side-condition text;
  - the run command covering every slot.

### Triple battles

Done 2026-12-02 (see the progress entry).

- **Shift command** (`{ type: 'shift', slot }`): only from an edge slot. The Pokémon swaps places with the centre
  ally, and that takes its turn. It is ordered like a priority-0 move, by speed (Showdown; this replaces "switch
  priority"). Event `switch:shift` with `battlerIndex` (new) and `from` (old). Slot effects (Future Sight, Wish)
  stay with the position.
- **Auto-centring:** at the end of a turn, when each side has one Pokémon left and they aren't adjacent, both move
  to the centre ("X moved to the center!"). This also emits `switch:shift`.
- **Faint replacement:** fills any empty slot, as in doubles.

### Horde battles

- One player slot against five wild slots, with adjacency `all`.
- Intro: "A horde of wild Pokémon appeared!" (our own text: Gens 1–3 have none).
- Catching (M6c): not allowed while more than one foe is standing; `horde.catchWhenOneLeft: false` lets a ball be
  aimed at any of them, and a caught one leaves the field (done 2026-12-02).
- Running works as in any wild battle. EXP (M6d) is given per fainted foe.

### Boss segments and boss battles

- [x] 2026-12-01 **Boss segments:** PokeRogue's segments in data (`mechanics/bossSegments.js`: boundaries, the clamp,
  boost stages, the weighted stat pick) and the engine (`field/bossSegments.js`, BattleContext.damage,
  BossBoostPhase, the Master-Ball-only catch). Full rules in [BattleTypes.md](BattleTypes.md#boss-segments).
  - `spec.boss = N | { segments: N }` splits the HP bar.
  - A hit stops at the next boundary; an overflow of 2^k segments breaks k more shields (PokeRogue's log2 rule,
    not "one boundary only"). Self-inflicted and residual causes are not clamped.
  - Each break emits `boss:segment-break` `{ battlerIndex, segments, shieldsLeft }`; a wild boss gets a weighted
    stat boost after the move.
  - Segments are on in `boss` and `raid` formats, and anywhere `extras.bossSegments` is set.
  - Dev harness: the `Boss: N` team line, one health bar per segment on boss cards, a log note per broken shield;
    the boss, trainer boss and raid presets use it. Tests: data `bossSegments.test.js`, engine
    `field/bossSegments.test.js`, harness page and team-text tests.
- [x] 2026-12-02 **`boss.actionsPerTurn`** (`spec.boss = { segments, actionsPerTurn }`): EnemyCommandPhase picks
  the extra fight commands into `battle.extraCommands`, TurnStartPhase orders every action on its own (the first
  in turn order is the boss's turn, later ones are `extra`), and MovePhase skips an extra after a cancelled or
  locking action. data's ProtectAttr fails when the user is already protected. Harness: `Boss: 5 (2 actions)`,
  "2 actions a turn" on the card, and the raid preset's Metagross has 2 actions. Golden: `golden/wildBoss.test.js`
  (Gen 3, Metagross + Swampert against a 3-bar, 2-action Aggron). The ruleset's `boss.actionsPerTurn` is the
  default for a spec without one (2026-12-02).
- **`boss` format:** two player slots against one enemy slot. Wild: one boss. Trainer: the trainer's Pokémon come
  out one at a time, each with its own `boss` spec.
- `boss.actionsPerTurn` (default 1) lets a ruleset give the boss extra actions. Each extra action is an extra
  `MovePhase` in turn order.

### Raids: trainers and controllers

- **Config:** `player.trainers: [{ id, name, party, bag?, controller: 'human' | 'ai', ai? }]`. Slot *i* belongs to
  trainer *i*; each trainer has 1–6 Pokémon (built: see the M7b-6 log entry). The plain `player: { name, party, bag }` stays as shorthand
  for a single human trainer. Multi battles (two trainers per side) fall out of the same model later.
- **Requests:**
  - `commands` and `switch` requests list only the human-controlled slots, each tagged with `owner` (the
    trainer's id).
  - With several humans, the caller collects each player's commands and submits them together. Networking stays
    outside the engine.
  - The engine commands the AI slots with the same `EnemyAI`, which aims at the slot's foes. Since M8 they play
    `smart` without switching or items by default (docs/AI.md).
- **Drop-outs:** `battle.setController(trainerId, 'ai')` can be called between submits; the AI then plays that
  trainer's slots. A human trainer with no player at the start is configured as `'ai'`.
- **Raid rules** (ruleset `raid`, all optional):

  | Rule | Effect |
  |---|---|
  | `turnLimit` | After this many turns the raid is lost |
  | `faintLimit` | Once this many player Pokémon have fainted in total, the raid is lost |
  | `reviveAfter` | A fainted raid Pokémon comes back at full HP after this many turns |
  | `catchOnWin` | Each human trainer gets a catch request when the boss is beaten (needs M6c) |
  | `canRun` | Running from a raid (default `false`) |

  New events `raid:turn-limit`, `raid:faint-limit`, `raid:revive`.
- **Result:**
  - `result.trainers: [{ id, party, caught }]` reports each player-side trainer.
  - `result.party` stays as the first human trainer's, for single-trainer callers.
- **`battle:start`** gains `layout: { player, enemy }` and each side's `trainers: [{ id, name, controller }]`.

### Steps

| Step | Deliverable | Verify |
|---|---|---|
| M7b-1 Rulesets (done) | data ruleset fields, defaults, `resolveBattleRules`, rule lookups from the passed gen object; engine `config.rules`; format/type checks move to the ruleset | ruleset unit tests; existing goldens unchanged; character `npm test` + build |
| M7b-2 N-slot field (done) | layouts, sparse indexes, helpers, adjacency, targeting and spread/screen generalisation, FakeBattleContext with N slots | adjacency and targeting tables for every layout; doubles tests and goldens unchanged |
| M7b-3 Triple (done) | Shift, auto-centring, `switch:shift`, triple text | harness tests; golden "trainer triple" |
| M7b-4 Horde (done) | 1v5 layout, intro, catch restriction (once M6c lands) | harness tests; golden "wild horde" |
| M7b-5 Boss (done) | boss segments, `boss:segment-break`, `boss` format, `actionsPerTurn` | segment unit tests; golden "wild boss" |
| M7b-6 Raid (done) | `player.trainers`, controllers, `owner` on requests, `setController`, per-trainer result, raid rules and events | harness tests (1 human + 3 AI, 2 humans + 2 AI, drop-out); golden "raid" |
| M7b-7 Coverage and docs (done) | fuzz over every format and generation with a permissive ruleset; BattleTypes.md, Integration.md, Events.md, Generations.md, data BattleRules.md | full suites in battle, data and character |

### Dependencies and risks

- **Other milestones:**
  - M6c (catching): needed for the horde catch rule and the raid catch.
  - M8: partner AI quality.
  - M9: sprite and HP-box layouts for up to five Pokémon a side.
  - M10: now covers passives only.
  - M12: wires `worlds/<world>/battleRules.js` into character.
- **Gen 1 and 2 in multi-slot formats:** a ruleset may allow it, but their rules were written for singles
  (Gen 1 residual damage after each move, partial-trap lock, Counter). It is covered by fuzz only. Doubles in
  Gen 1–2 become possible the same way.
- **Text:** triples, hordes and raids have no Gen 1–3 text. We write our own lines in the same style.
- **Raid balance:** a single-action boss against four Pokémon is easy. `boss.actionsPerTurn`, segments and the
  raid limits are the levers, all in the ruleset.

## M8 detailed plan

**User decision (2026-12-02):** keep the trainer-class AI ladder the game already uses (character's `use-ai`
values: `wild`, `trainer`, `gym_leader`, `elite_four`, `champions`, `gen_1` … `gen_8`) and add PokeRogue's
`random` / `smartRandom` / `smart` next to it. A trainer's AI is a preset name (`enemy.ai`) plus optional flags
(`enemy.aiFlags`).

**What the ladder means** (character `docs/ideas/challenge-mode.md`): every class scores the moves the same way and
differs in how often it strays from the best one (`deviation`: the chance of a random usable move instead):

| Preset | Move choice | Flags |
|---|---|---|
| `random` | any usable move, random foe (the M2 AI; still the default, so goldens don't change) | none |
| `smartRandom` | PokeRogue: walk the sorted moves, stop on each with 5/8 | `checkBadMove` |
| `smart` | PokeRogue: advance to the next move only when the scores are close (sign equal, `randInt(100) < round(next/best × 50)`) | `checkBadMove`, `switching`, `items` |
| `wild` | `random` | none |
| `gen_1` | deviation 0.5, scored with pokered's AIGetTypeEffectiveness (the first matching chart row wins: the "type bug") | `checkBadMove`, `items`, `typeBug` |
| `gen_2` | deviation 0.4 | `checkBadMove`, `items` |
| `gen_3` … `gen_8` | deviation 0.3 | `checkBadMove`, `switching`, `items` |
| `trainer` | deviation 0.3 | `checkBadMove`, `switching`, `items` |
| `gym_leader` | deviation 0.1 | + `tryToFaint`, `boss` |
| `elite_four`, `champions` | deviation 0 (always the best score) | + `tryToFaint`, `boss` |

The deviations of `gen_1`, `trainer`, `gym_leader`, `elite_four` and `champions` are the ladder's; `gen_2` and
`gen_3` … `gen_8` are ours (the ladder ranks `gen_2` / `gen_3` between `gen_1` and `trainer`). One table
(`ai/presets.js`), so a world can retune it.

**Flags** (`enemy.aiFlags` adds to or, with a leading `-`, removes from the preset's):
- `checkBadMove`: a move that would fail or do nothing scores −∞-like (type or ability immunity, status on a
  statused or immune target, a stat already at ±6, Dream Eater on an awake target, a second Substitute / Leech Seed
  / Light Screen …, healing at full HP).
- `tryToFaint`: a move that KOs at its lowest roll gets a large bonus; among KOs the most accurate / fastest wins.
- `switching`: PokeRogue's matchup switch (trainer battles only; never when trapped, locked or binding):
  `(atkScore + defScore) × hpDiffRatio`, best bench member × switch dampener ≥ 3 × the active one's (2 × with
  `boss`). The same score picks the replacement for a fainted Pokémon (otherwise the first benched one).
- `items`: trainer item use with pokeemerald `ShouldUseItem`'s rules from `enemy.items` (up to 4, used once each,
  shared by the trainer's Pokémon): Full Restore under 1/4 HP; HP items under 1/4 HP or when the missing HP is more
  than the item heals (the decomp's own rule); status cures for the matching status / confusion; X items and Dire
  Hit only on the Pokémon's first turn out; Guard Spec. on the first turn with no Mist. The decomp's "keep items for
  later" rule (skip item *i* while more Pokémon are left than items after it) is kept.
- `typeBug`: Gen 1 type check (above).
- `boss`: the 2× switch threshold (PokeRogue's boss trainers).

**Scoring** (`ai/moveScoring.js`, our own; PokeRogue's user-benefit / target-benefit split as the idea):
- Damaging moves: expected damage as a share of the target's HP, from `computeDamage` with `noCrit` / `noRandom`
  (no rng is taken) × the average roll × accuracy; ×1.5 for a KO; immune → bad.
- Status moves by effect group: status conditions, confusion, stat stages (own up / foe down, worth less as the
  stage grows and as the user's HP falls), healing (worth more below 1/2 HP), screens / Safeguard / Mist, Protect
  (low, never twice in a row), Substitute, weather, field hazards. Unknown effects get a small flat score.
- Target choice: weighted among foes (PokeRogue's normalise, drop below half the best, weighted pick); damaging
  moves never aim at an ally (partner AI). Spread moves score the sum over their targets, minus any ally hit.
- All randomness uses the `ai` rng stream with its own labels (`aiMove`, `aiTarget`, `aiDeviation`, `aiSwitch`).

**Config:**
- `enemy.ai` (default `random`), `enemy.aiFlags = []`, `enemy.items = []` (trainer battles).
- `player.trainers[i].ai` for AI-played player slots (raid partners; default `smart`, flags without `switching`
  / `items`).
- Unknown presets or flags throw.

| Step | Deliverable | Verify |
|---|---|---|
| M8-1 Framework | `ai/presets.js`, flags, config checks, EnemyAI dispatch (random / smartRandom / smart / deviation), player-side AI presets | unit tests per policy with stubbed scores; existing goldens unchanged |
| M8-2 Scoring | `moveScoring.js`, `checkBadMove`, `tryToFaint`, target choice, Gen 1 type bug (data helper on the Gen 1 MATCHUPS order) | scoring tests (super-effective beats resisted, no status on statused, KO preferred, ally never hit); data helper tests |
| M8-3 Switching | `ai/switching.js`: matchup score, dampener, boss threshold, replacement choice | harness tests (switches to the counter, not when trapped, counter dampens) |
| M8-4 Trainer items | `enemy.items`, `ai/trainerItems.js`, enemy `ItemPhase` (same item events, `side: 1`) | harness tests for each item rule; golden "trainer items" |
| M8-5 Coverage and docs | harness AI preset / flags / items fields; smart-vs-smart fuzz over every format and Gen 1–3; Integration.md, BattleTypes.md, Events.md, AI.md (new) | full suites in battle, data and character |

**Progress:**
- M8-1 and M8-2 are done:
  - `ai/presets.js`, `ai/moveScoring.js` and the EnemyAI pickers, with `ai/ai.test.js`.
  - Data has `gen1AiTypeEffectiveness` (mechanics) and `abilityBlocks` (abilities).
  - Every player-side trainer defaults to `smart` with `-switching -items`. That includes the implicit single trainer, so it also covers a slot handed to the AI with `setController`.
  - The raid golden pins its partners to `ai: 'random'`, so it still follows the raid rules.
  - The harness raid test now uses Memento, which makes P1's replacement deterministic.
- M8-3 is done:
  - `ai/switching.js` has the matchup score, Spikes cut, dampener (`side.aiSwitches`) and boss 2× threshold.
  - Fainted, Baton Pass and faint-switch replacements go through `aiReplacement`.
  - A boss's extra actions are `fightOnly`. Tests are in `ai/switching.test.js`.
- M8-4 is done:
  - `ai/trainerItems.js` has the pokeemerald ShouldUseItem rules, including the itemsNo keep rule and the first-turn checks for X items and Guard Spec. Items are taken out when chosen.
  - `enemy.items` is checked in config: at most 4, each usable by a trainer, trainer battles only.
  - ItemPhase sends `trainerItem: true` commands to `useTrainerItem` (items/bagItems.js). It emits the same events, uses the decomp texts (Gen 3 OpponentUses*, Gen 1/2 "used X on Y"), and leaves the player's bag alone.
  - Tests are in `ai/trainerItems.test.js`, plus the "trainer items" golden.
  - Not reproduced:
    - pokered/pokecrystal trainer-class item AI. pokeemerald's rules play every generation.
    - pokeemerald's doubles Guard Spec text bug.
- M8-5 is done:
  - Harness: Enemy AI (preset select), AI flags and Enemy items fields, which round-trip through replays, plus the `trainer-ai-gen3` preset.
  - `playRandom(…, { ai: true })` plays both sides with `smart` (player slots as AI trainers) and gives an enemy trainer 0–4 random usable items. fuzz.test.js "smart vs smart" runs 20 seeds of every format × battle type × Gen 1–3. No failures came up.
  - Docs: AI.md (new), Integration.md, BattleTypes.md, Events.md, Architecture.md, Testing.md, TestHarness.md and data BattleRules.md.

## M9 detailed plan

**User decisions (2026-12-02):**
- **PokeRogue's UI layout**, built from reusable, themeable parts. A `Window` class draws the bordered panels, and a
  theme sets their look (frame texture or drawn border, colours, font, cursor), so each generation can have its own
  theme.
- **Dev launcher:** a DOM bar over the Phaser page that reuses the harness presets, plus "Open in Phaser" on the
  harness page.
- **Character must be able to import the result:** the scene, its UI parts and its themes are exported from
  `@spriteworld/battle/scenes` (and `dist-lib/scenes.js`), take everything they need from their launch data (no
  dev-only imports), and window skins use the same fields as character's `windowSkins.json` (`file`,
  `leftWidth`, `rightWidth`, `topHeight`, `bottomHeight`, `textColor`), so the game's own skins plug in.
  The actual swap in character stays M12.

**Shape:**
- **Logical screen:** PokeRogue's 320×180 zoomed out by 1.2, so 384×216, at a whole-scene zoom (`ui/screen.js`;
  revised from 320×180 after the first look, which was too close). Character's 1920×1024 canvas and
  the dev page's 960×640 both fit it; the arena background covers the whole canvas. Text is drawn at 6× and scaled
  down, as PokeRogue does, so the pixel font stays crisp.
- **Pure modules** (no Phaser, unit-tested): `battle/layout.js` (sprite, base and info-box positions for every
  format), `battle/viewState.js` (what is on screen, reduced from events), `battle/eventSteps.js` (each engine event →
  presentation steps: text, HP tween, faint, send-out, stat arrows …), `battle/commandFlow.js` (a request → menu
  screens → the response, with Back), `ui/themes.js` (theme registry and resolution).
- **Phaser parts** (`src/scenes/ui/`): `Window`, `UiText`, `MessageBox`, `CommandMenu`, `FightMenu` (+ move info),
  `TargetSelect`, `PartyMenu`, `BagMenu`, `OptionList` (learn move, raid catch, yes/no), `BattleInfo` (HP/EXP box,
  status, boss bars; compact for horde/raid/6v6). `src/scenes/battle/`: `BattleField` (bases and sprites),
  `StepRunner` (plays steps with tweens and sounds), `anims.js` (hit flash, faint, send-out / recall, stat
  arrows, status tint, catch throw and shakes).
- **BattleScene** owns a `Battle`: `start()` → play events → show the request's menus → `submit()` … → on `end`
  emit `game.events 'battle-complete'` with the result and call `onComplete(result)`. Launch data:
  `{ battle: BattleConfig, assets: { basePath, background }, theme, onComplete }`.
- **Engine additions** for the boxes: `switch:in` battler views gain `gender`, `shiny`, and the EXP bar's
  `exp`, `expLevel` (EXP at the current level) and `expNext` (at the next). The goldens are updated on purpose.

| Step | Deliverable | Verify |
|---|---|---|
| M9-1 Foundations | `ui/screen.js` (logical 384×216, zoom, resize), `ui/themes.js` (`rogue` default, `gen1`, `gen2`, `gen3`, a window skin from launch data), `Window` (nine-slice texture or drawn frame), `UiText`, `input/InputController.js` (keys, pointer, gamepad → up/down/left/right/confirm/cancel), preload (backgrounds, sprites for both parties, UI) | theme tests; Window/UiText with a Phaser stub; scene boots in the dev page |
| M9-2 Field and boxes | `battle/layout.js` for single, double, triple, horde, boss, raid, sextuple; `BattleField`; `BattleInfo`; `viewState.js`; engine `switch:in` view fields | layout tests (inside the screen, no overlaps, every format); viewState tests over recorded battles; goldens updated on purpose |
| M9-3 Event player | `eventSteps.js` for every event in Events.md, `StepRunner`, `MessageBox` (text speed, prompt, auto-advance), HP/EXP tweens, simple animations, sounds | a test fails when a documented event has no step mapping; step tests for damage, faint, switch, catch, level-up |
| M9-4 Menus | `commandFlow.js` (commands, switch, learnMove, catch requests; Back; targets; bag pockets; Ether move pick); CommandMenu, FightMenu, TargetSelect, PartyMenu, BagMenu, OptionList | commandFlow tests produce valid responses for every format and request kind (driven against real battles) |
| M9-5 Contract, launcher, docs | BattleScene flow and `battle-complete`; music by battle type; dev launcher bar (harness presets, seed, theme) and the harness's "Open in Phaser"; `scenes` exports; Playwright: a wild single (catch and run) and a doubles trainer battle played to the end by keyboard with no console errors and a valid `battle-complete`; docs: Scene.md (new: layout, components, themes), Integration.md (launch data, `battle-complete`, assets under `basePath`), Events.md, Architecture.md, TestHarness.md, Testing.md | full suites; `npm run build`, `build:lib`; e2e |

## M10 detailed plan (2026-12-02): passives

**User decisions (2026-12-02):**
- **Passives come from PokeRogue's species passive list** (the user's call: the species data it sits on is
  Nintendo's). data/ gets the table, generated from a PokeRogue checkout. `spec.passive` overrides it per Pokémon.
- **Bosses always have theirs:** in the `boss` and `raid` formats, and for any segmented boss, the passive works even
  with `options.extras.passives` off, like PokeRogue's bosses. Everywhere else it needs the flag.

**What the table gives Gens 1–3:** 81 of the 386 species have a Gen 3 ability as their passive (Sturdy, Intimidate,
Drought …); the other 305 have a later ability (Tough Claws, Sheer Force …) that does nothing until that generation's
abilities exist. Abilities are looked up per generation, so these drop out by themselves.

**Rules (PokeRogue's, mainline-safe):**
- A battler's passive is `spec.passive` (an ability key, or `false` for none), else its species' table entry (form 0).
  It counts only with the `abilities` battle feature, when the battle's generation has it, and when it isn't the
  main ability.
- Every ability check covers both: hooks run the main ability, then the passive unless the main one blocked the
  action; formula abilities (Huge Power, Thick Fat, Swift Swim, Compound Eyes, Run Away …) read either.
- Trace, Role Play and Skill Swap copy and swap the main ability only. Transform copies the passive too.
- `ability:show` gets `passive: true` when it shows the passive. Battler views and `switch:in` carry `passive` only
  when there is one, so with passives off the event log is unchanged.

| Step | Deliverable | Verify |
|---|---|---|
| M10-1 data | `pokedex/passives.js` (generated by `scripts/gen-passives.mjs <pokerogue>`), `getSpeciesPassive`; `is()` and `abilityBlocks` take a list; `calcDamage`, crit, accuracy, turn order, escape read either; `hasAbility` / `fieldHasAbility` and the attrs that compared `ability` directly check `passive` too; FakeBattleContext views take `passive` | data tests (table, formula with a passive, hasAbility); character `npm test` + build |
| M10-2 engine | `Battler.passive`, `hasAbility`, `abilityKeys`; Battle sets passives (flag, boss rule); `runAbility` / `hasHook` run both; ctx `showAbility` / `abilityBlocks` / `transform`; every direct `ability ===` in phases, targeting, damage and the AI | harness tests (Intimidate passive at switch-in, Levitate passive vs Ground, Huge Power passive damage, Skill Swap keeps the passive, a boss gets one with the flag off); goldens unchanged with passives off; fuzz with passives on |
| M10-3 harness, scene, docs | harness Passive field + extras checkbox + a `passives-gen3` preset; the scene's ability bar marks a passive; BattleFeatures/BattleTypes/Integration/Events/data BattleRules docs | presets test; e2e |

**Done (2026-12-03):** all three steps. Changes from the plan: the scene had no ability popup, so M10-3 added one
(`AbilityBar`, PokeRogue's ability bar, for every ability; a passive is tagged PASSIVE). The Passives section went in
BattleTypes.md next to Boss segments (the extras live there; BattleFeatures.md is per-generation rules). The harness
control is a "Passives: bosses only / everyone" select, like the form's other options. A Pokémon's pending switch-in
abilities became a list (`summon.abilityPending`), so a Trace ability and an Intimidate passive both go off.

## M11 detailed plan (2026-12-03): docs and release build

No approval needed: battle only, no data/ or character/ code changes.

| Step | Work | Verify |
|---|---|---|
| M11-1 | Mechanical doc checks: relative links resolve, every `src/…` path named in a doc exists (here, in data/ or character/), no milestone tags or "not yet" left on finished work | scripted check, no misses |
| M11-2 | Content audit of every doc against the code: config and options, exports, events (emitted vs documented), scene and harness fields, test files and counts. Fix what is wrong | each finding checked in the code before the doc is changed |
| M11-3 | Package name: the package is `@spriteworld/battle` (so the npm link into character is a drop-in for the old package); the docs' imports of the old package name are corrected | grep finds no import of the old package name |
| M11-4 | Lib build: `dist-lib/` imports only `phaser` and `@spriteworld/data` from outside, the engine chunk has no phaser and no `Math.random`, its exports equal src's, and the built `Battle` plays the same event log as src's | a throwaway Jest check over every format × Gen 1–3 × passives, two seeds each |
| M11-5 | README and CLAUDE.md: doc list, snippets run, Plan "Docs" and "Risks" brought up to date | README engine snippet run in Jest |
| M11-6 | Full gate | `npx jest`, `npm run build`, `npm run build:lib`, `npm run test:e2e` (and `E2E_PREVIEW=1` on dist/) |

Done (2026-12-03): all six steps; see the M11 entry in the milestone list.

## Gen 4 and Gen 5 abilities (2026-12-05)

Goal: every Gen 4 (47) and Gen 5 (41) ability works in the engine, and the Gen 3 abilities that changed in
Gen 4/5 change with the `abilityGen` battle feature. Gen 4/5 species weren't in battle data yet (they are now), so new abilities
reached a battle through a PokeRogue passive, a spec's `ability` or harness team text.

**Rules:**
- A new ability always works when a battler has it. `abilityGen` only picks the version of a behaviour that changed
  (attrs with `since` / `until`). A Gen 4 ability at `abilityGen: 3` behaves as it did when it came out.
- Sources: pokeplatinum `battle_lib.c` and its battle scripts (Gen 4), pokeemerald-expansion `B_*` gen constants
  (what changed when), PokeRogue's ability list for the ignorable (Mold Breaker) set. Gen 5 numbers come from
  pokeemerald-expansion with its gen constants at 5.
- Engine battles run the Gen 3 damage formula. The Gen 4/5 damage abilities apply their Gen 4/5 multipliers at the
  matching step of that formula (power, stat, or after the type rows), not with Gen 5's 4096-based rounding.

**data (`../data`):**
- `abilities/gen4Abilities.js` and `gen5Abilities.js` hold the new tables; `getAbility` gives `gen` 4 / 5.
  `GEN4_ABILITY_KEYS`, `GEN5_ABILITY_KEYS` and `ABILITY_KEYS` (all) join `GEN3_ABILITY_KEYS`.
- New attrs by place: switch-in (Download, Anticipation, Forewarn, Frisk, announcements, Imposter), after a hit on
  the holder (Aftermath, Cursed Body, Weak Armor, Mummy, Iron Barbs, Justified, Rattled, Anger Point, Pickpocket),
  a new `afterAttack` hook on the attacker (Moxie, Poison Touch, Gen 5 Stench), stat changes (`afterStatDrop`:
  Defiant), end of turn (Dry Skin, Solar Power, Hydration, Ice Body, Bad Dreams, Moody, Harvest, Healer, Slow
  Start), absorb (Motor Drive, Sap Sipper, Storm Drain 5+, Dry Skin), a new `afterFlinch` hook (Steadfast) and
  `switchOut` (Regenerator).
- Formulas: `mechanics/abilityDamage.js` (power, stat and final modifiers, shared by `calcDamageGen3` and
  `calcDamageModern`), accuracy (No Guard, Tangled Feet, Snow Cloak, Victory Star, Wonder Skin, Unaware), crit
  (Super Luck), turn order (Quick Feet, Slow Start, Unburden, Sand Rush, Stall), `abilityStatDelta` (Simple,
  Contrary), `abilityWeight` (Heavy / Light Metal), `IGNORABLE_ABILITIES` (Mold Breaker).
- Gen 3 abilities with `since` / `until`: contact statuses and Cute Charm 30% from 4, Effect Spore 30% from 4,
  Rough Skin 1/8 from 4, Shed Skin 30% from 4, Volt Absorb status moves from 4 (Water Absorb from 5), Flash Fire
  while frozen from 5, Plus / Minus with each other from 5, Shadow Tag not trapping Shadow Tag from 4, Synchronize
  passing Toxic from 5, Stench flinch from 5, Trace's untraceable list from 4, Pressure's switch-in text from 4.

**battle:**
- Mold Breaker / Teravolt / Turboblaze: while the user's move runs, the other battlers' ignorable abilities are
  off (`Battler.ability` / `passive` read through the suppression).
- MovePhase: Normalize, No Guard against semi-invulnerable targets, Magic Bounce at the Magic Coat step, Gen 5 Sturdy
  after Endure, Sheer Force (no secondaries), Skill Link, crit passed to `afterHit`, `afterAttack`, Storm Drain
  redirection (Lightning Rod's targeting, generalised).
- BattleContext: Magic Guard (indirect damage), Simple / Contrary / Defiant in `changeStatStages`, Infiltrator
  (screens, Safeguard, Mist), Unburden on item loss.
- EndTurnPhase: Poison Heal, weather immunities (Ice Body, Snow Cloak, Sand Force / Rush, Overcoat, Magic Guard).
- TurnStartPhase: Prankster, Stall. Held items: Klutz, Gluttony, Unnerve, Harvest.

**Tests:** data unit tests per attr and per formula ability (with `abilityGen` cases for the changed Gen 3
abilities); battle harness tests for each engine hook; presets for the harness.

**Docs:** data BattleRules.md (hooks, attrs, formula table); battle's BattleFeatures.md, Generations.md,
BattleTypes.md, Testing.md, the generated `docs/gen*/abilities.md`.

**Status (2026-12-05): done.**
- data: all 88 abilities, the new hooks (`afterStatDrop`, `afterAttack`, `afterFlinch`; `afterHit` gets `crit` /
  `physical`) and the Gen 3 `since` / `until` changes; `abilities/gen45Abilities.test.js`, plus Skill Link
  (`moves/attrs/attrs.test.js`) and Gluttony (`items/held/heldItems.test.js`).
- battle: Mold Breaker goes through `runAbility`'s `moldBreaker` param (it skips `IGNORABLE_ABILITIES`) rather
  than suppressing `Battler.ability`. The rest is in the list above, plus No Guard against semi-invulnerable targets,
  Klutz / Unnerve in `itemWorks`, and Illusion's name through `battlerName`. Tests: `abilities/gen45.test.js`.
- Harness: the Ability gen field (`abilityGen`) and the `abilities-gen45` preset.
- Generated docs: `docs/gen4/abilities.md` and `docs/gen5/abilities.md` (new abilities with checks, plus the older
  abilities each generation changes); `docs:check` covers them.
- Known gaps: Multitype's Plate typing; Illusion's sprite (the name only); Zen Mode's stats (types only).

## Later-generation weather (2026-12-07)

**Status: done (2026-12-07).** Everything below is in, except the out-of-scope list. Tests: data
`src/weather.test.js`, battle `engine/phases/Weather.test.js` and the later-weather presets in
`dev/harness/presets.test.js`. The harness setup form now offers Gens 4–9 and each gen's weathers. The AI's weather
move scoring reads `iceWeather` and the primal block. No golden changed.

Goal: the weathers and weather rules after Gen 3 work in the engine. That covers the Gen 4 changes to the four
Gen 3 weathers, Gen 4 fog, the Gen 6 primal weathers (extremely harsh sunlight, heavy rain, strong winds) and Gen 9
snow. A rule that changed between generations is a battle feature modelled on its pokeemerald-expansion `B_*`
define. A weather that only exists in later games needs no feature: it only reaches a battle through the field
config or an ability that sets it.

**Sources:** pokeemerald-expansion `battle_util.c` (`gBattleWeatherInfo`, `TryChangeBattleWeather`,
`GetAttackerWeather`, `GetWeatherDamageModifier`, the defence modifiers, strong winds in the type modifier),
`battle_move_resolution.c` (`CancelerWeatherPrimal`), `battle_script_commands.c` (`BS_TryToClearPrimalWeather`,
the Morning Sun group), `battle_message.c` (texts) and `include/config/battle.h`. Fog comes from pokeplatinum
(`battle_controller_player.c` field-condition checks).

**Weather families (data `weather.js`):** extremely harsh sunlight counts as sun, and heavy rain as rain,
for everything that reads sun or rain: Chlorophyll, Solar Beam, Morning Sun, Weather Ball, Thunder, Castform,
Leaf Guard and the rest. Hail and snow are both icy weather (Blizzard, Ice Body, Snow Cloak, Slush Rush, Castform's
snowy form). A Utility Umbrella holder ignores sun and rain (expansion `GetAttackerWeather` /
`IsBattlerWeatherAffected`).

**Battle features (data `mechanics/features.js`):**
- `useModernSandstormSpDef` (Gen 4+, `B_SANDSTORM_SPDEF_BOOST`): Rock types get Sp. Def ×1.5 in a sandstorm.
- `useModernBlizzard` (Gen 4+, `B_BLIZZARD_HAIL`): Blizzard never misses in hail or snow.
- `iceWeather` ('HAIL' | 'SNOW'; 'SNOW' from Gen 9; `B_SNOW_WARNING` / `B_PREFERRED_ICE_WEATHER`): the weather
  Snow Warning and the Hail move set. data's moves stop at Gen 8, so with 'SNOW' the Hail move does Snowscape's
  job.

**Rules that are the same in every generation that has them (no feature):**
- Thunder is 50% in sun from Gen 3 on (it was Gen 3 only). Thunder and Hurricane never miss in rain.
- The Gen 4+ formula halves Solar Beam / Solar Blade in rain, sand, hail, snow and fog (`B_SANDSTORM_SOLAR_BEAM`;
  the Gen 3 formula already does this for rain, sand and hail). Snow gives Ice types Def ×1.5.
- Weather rocks (Damp / Heat / Smooth / Icy Rock, held items from Gen 4) make the holder's weather last 8 turns,
  whether a move or (with `useModernAbilityWeather`) an ability set it.
- Fog: accuracy ×3/5 (pokeplatinum), Weather Ball ×2 staying Normal, the Morning Sun group heals 1/4, and "The fog
  is deep..." each turn. It comes only from the field config and has no end.
- Snow: no end-of-turn damage, Ice Def ×1.5, Weather Ball Ice ×2.
- Primal weathers (Desolate Land, Primordial Sea, Delta Stream; Gen 6 abilities):
  - they set permanent weather, and only another primal weather replaces them;
  - a weather move or ability under them fails with "The extremely harsh sunlight was not lessened at all!" /
    "There is no relief from this heavy rain!" / "The mysterious strong winds blow on regardless!";
  - a damaging Water move fails in extremely harsh sunlight, and a damaging Fire move in heavy rain;
  - strong winds make moves that are super effective against Flying neutral on the Flying type, with "The mysterious
    strong winds weakened the attack!";
  - the weather ends when no battler with its ability is left on the field.
- Slush Rush (Gen 7) doubles Speed in hail or snow.
- Safety Goggles (Gen 6) block sandstorm / hail damage. Utility Umbrella (Gen 8) is above.

**data:**
- `weather.js`: the families (`isSunny`, `isRainy`, `isIcy`, `isPrimalWeather`), `weatherFor` (a battler's
  weather: Utility Umbrella), `WEATHER_ROCKS`, `weatherTurns`, `PRIMAL_WEATHER_ABILITIES`, `primalWeatherBlockText`,
  `weatherChangeBlocked`, `primalWeatherBlocksMove`.
- Formulas: `accuracy.js` (Thunder / Hurricane / Blizzard by move id, fog, Snow Cloak in snow), `calcDamage.js`
  (both formulas: families, umbrella, sand Sp. Def, snow Def, Solar Beam, strong winds), `typeMultipliers.js`
  (`strongWinds` option), `turnOrder.js` (Slush Rush, families, umbrella), `abilityDamage.js`.
- Attrs: `WeatherChangeAttr` (rocks, `iceWeather`, the primal block), `WeatherBallAttr`, `HealAttr`, `ChargeAttr`,
  the weather abilities (families and umbrella), `WeatherOnSwitchInAbAttr` (rocks, primal block, `iceWeather` for
  Snow Warning), a new `PrimalWeatherAbAttr`, Castform's snowy form in snow.
- `abilities/laterAbilities.js`: Desolate Land, Primordial Sea, Delta Stream (gen 6), Slush Rush (gen 7). They are
  gated by `abilityGen` like any ability.
- `items/held/later.js`: the four rocks, Safety Goggles and Utility Umbrella, each from its generation.

**battle:**
- `BattleContext.setWeather`: only a primal weather replaces a primal weather.
- `EncounterPhase`: the start line for every weather. `EndTurnPhase.weather`: the tick and end lines of the new
  weathers, plus Safety Goggles.
- `MovePhase`: the primal move failure after "X used Y!", and the strong-winds line before the hit.
- A battler leaving the field (switch-out, faint) ends a primal weather that has no holder left
  (`abilities.js tryClearPrimalWeather`, called from `switchOutAbility` and `FaintPhase`).
- `messages.js`: the texts, and `WEATHER_TEXT` rows for SNOW, FOG, HARSH_SUN, HEAVY_RAIN, STRONG_WINDS. The scene
  already draws all nine weathers (`fieldFx.js`, `indicators.js`).
- Harness: weather presets for the new weathers.

**Out of scope:**
- Snowscape and Chilly Reception: data has no Gen 9 move table.
- Defog clearing fog, and Aurora Veil: their moves have no effect key yet.
- Ice Face, Sand Spit, Orichalcum Pulse, Protosynthesis: Gen 8 / 9 abilities that need forms or paradox stats.
- Gen 9's overworld weather that can't be replaced (`B_OVERWORLD_WEATHER_OVERRIDE`).
- Safety Goggles against powder moves.

**Tests:** data unit tests per rule; battle harness tests for the primal flow (set, block, move failure, end on
switch-out), fog, snow and the rocks; goldens only if the event stream changes.

**Docs:** BattleFeatures.md (the three features), Generations.md (a weather section), Integration.md (`field.weather`
keys), Events.md (weather keys), data BattleRules.md.

## Generations (in scope for milestone 1)

**Gen 1:**
- Crit chance from base speed; crit ignores stages.
- Single Special stat.
- 1/256 miss.
- No recharge after a KO with Hyper Beam.
- Partial-trap lock.
- Residual damage after each move.
- Freeze thaws only when hit by Fire.
- Counter works only against Normal/Fighting.
- Stat cap 999.
- Gen 1 type chart, catch and run formulas.
- No items or abilities.

**Gen 2:**
- DVs and stat exp.
- Gen 2 crit table.
- Held items and berries.
- Weather.
- One layer of Spikes.
- Gen 2 damage order.
- Catch status bug.
- Pursuit and Baton Pass.

**Gen 3:**
- pokeemerald damage order.
- Abilities, natures, EVs.
- Doubles, including spread ×0.5 and screens ×2/3 in doubles.
- Ability weather is permanent.
- Up to 3 layers of Spikes.
- Quick Claw.
- Fixed turn order.
- End-of-turn order from `battle_util.c`.
- In doubles, a move aimed at a fainted target moves to the other foe.

The bugs are the `faithfulBugsGen1` / `faithfulBugsGen2` battle features (default on in their generation); rule changes are `useModern*` features (docs/BattleFeatures.md). Gen 4+ uses data's `calcDamageModern`; what else differs there is in docs/Generations.md.

## PokeRogue extras (`options.extras`, default off)

- **Passives:** `spec.passive`. The ability dispatcher iterates over the main ability and the passive.
- **Critical capture** (done with M6c; now the `criticalCapture` battle feature, see BattleFeatures.md): turns on the Gen 5+ critical capture in any generation,
  as PokeRogue has it in every battle. We use the mainline caught-count table (`player.caughtCount`, more than 30 /
  150 / 300 / 450 / 600 species), not PokeRogue's 100 / 200 / 400 / 600 / 800, which assumes a full national dex.
- **Boss segments:** `spec.boss.segments`. Damage is clamped at each segment boundary, each break emits `boss:segment-break` and gives a weighted stat boost, and HpBox draws the segment ticks. Moved to M7b, because the boss and raid formats are built on it; `extras.bossSegments` still turns it on in any other format.

With extras off, the event log must be identical to a run without extras.

## Milestones

| # | Deliverable | Verify |
|---|---|---|
| M0 Scaffold | battle config, harness canvas, empty exports, CLAUDE.md, README, docs skeletons, `docs/ImplementationPlan.md` (this plan) | `npm install`, `npm test` (smoke + no-phaser-in-engine), `npm run dev` on port 8087 shows a background asset, `npm run build` → dist/ loads standalone in a browser; `npm run build:lib` → dist-lib/ with phaser external |
| M1 data foundations | enums, gen config fields, mechanics/*, ctx port + FakeBattleContext, Gen 1–3 move meta, getMoveDef, getBattleSpecies, bug fixes | `npx jest --watchAll=false` in data/; character `npm test` + `npm run build` |
| M2 Engine core | rng, EventLog, PhaseQueue, MovePhaseQueue, Battler/Side/Field, Battle facade, singles with plain damage, run, faint/replace, random AI | PhaseQueue suite, determinism/replay tests, golden "wild single" |
| M3 Attr v2 + core effects | about 40 attrs (status, stages, recoil, drain, heal, flinch, confuse, multi-hit, two-turn, recharge, fixed, OHKO, protect), core tags, per-gen status, weather, pre-move checks, end-turn order | data attr tests; about 40 translated PokeRogue move tests |
| M4 All Gen 1–3 moves | remaining attrs, ArenaTags, Gen 1/2 quirks | coverage test: every Gen 1–3 move is attr-mapped or on the plain-damage allowlist; singles fuzz; Gen 1 and Gen 2 goldens |
| M5 Abilities | AbAttr v2, hooks, all 76 Gen 3 abilities | ability coverage test; translated ability tests |
| M6 Items/catch/EXP/trainers | held items and berries, bag items, catch, run, EXP/EVs/level-up/learn-move, pending evolutions, trainer money/items | goldens: wild catch, trainer level-up |
| M7 Doubles complete | every MOVE_TARGET, spread, retargeting, Follow Me / Lightning Rod / Helping Hand, faint replacement, two-slot requests | golden "trainer double", doubles fuzz, targeting tables |
| M7b Formats and rulesets | battle rulesets (data + `config.rules`), N-slot field with adjacency, triple (3v3), horde (1v5), boss (2v1), raid (4v1) with per-slot controllers, boss HP segments | existing goldens unchanged; goldens per new format; fuzz over every format; adjacency and ruleset tests |
| M8 AI | port of random/smartRandom/smart scoring, target choice, matchup switching, trainer items | AI unit tests; smart-vs-smart fuzz |
| M9 Phaser BattleScene | preload, layouts for every format (single, double, triple, horde, boss, raid, sextuple), EventPlayer handlers for every event, menus, HP/EXP tweens, simple animations, input, dev launcher | in `npm run dev`, play a wild single (catch and run) and a doubles trainer battle to the end with no console errors; the scene emits a valid `battle-complete` |
| M10 Extras | passives (boss segments moved to M7b; critical capture done in M6c) | unit tests + golden; extras-off log is identical |
| M11 Docs + release | all docs finalised, lib build checked | `npm test`, `npm run build`, dist inspected |
| M12 Character wiring (*separate approval*) | adapt character call sites, swap the dependency (EvolutionScene already done), retire data/ legacy | character `npm test`, `npm run build`, manual play |

Doubles data structures (battlerIndex 0–3, slot arrays, targetSpec) are used from M2 onward. M7 completes the doubles mechanics on top of them.

## Testing

- **Unit tests** sit next to the code as `*.test.js`, using `describe('Class.method')` and `test('does X when Y')`.
- **data/ tests:**
  - Attrs, abilities and items are tested against FakeBattleContext.
  - Per-gen formula vectors (damage, crit, catch, exp, escape) are worked by hand from the decomps.
  - Coverage tests check every Gen 1–3 move, all 76 abilities, and that every dex ability name resolves.
- **`BattleHarness`** mirrors PokeRogue's `GameManager`:
  - `player()`, `enemy()`, `start()`, `select()`, `selectTarget()`, `switchTo()`, `useItem()`, `throwBall()`
  - `forceHit/Miss/Crit/Roll/EffectChance`, `runToTurnEnd()`, `runUntil()`, `events(type)`
- **Translated PokeRogue tests:** about 120 tests from `test/tests/moves` and `test/tests/abilities` whose move or ability exists in Gens 1–3, with expectations changed to Gen 3 mechanics. Each divergence is listed in PortingReference.md.
- **Golden battles** use a fixed seed, scripted commands and event-log snapshots: wild catch, run, trainer single with level-up, trainer double, Gen 1, Gen 2.
- **Determinism:** the same seed and commands must give the same event log, and replay must reproduce it.
- **Fuzz:** 200 seeds of random vs random AI across gens and formats. Invariants: HP within bounds, stages within ±6, PP ≥ 0, no events after the end, no exceptions, and the battle ends within 500 turns.

## Docs

**battle:**
- `CLAUDE.md`: commands, conventions, the no-phaser rule, the data/ compatibility rule (character/ must keep working) and regression gate, and how to add a move, ability or item.
- `README.md`
- `docs/Architecture.md`
- `docs/Integration.md`
- `docs/BattleTypes.md`: formats, wild / trainer, rulesets, boss segments, passives, raids.
- `docs/BattleFeatures.md`: single rules switched on or off without changing the generation.
- `docs/Events.md`
- `docs/AI.md`
- `docs/Scene.md`, `docs/UI.md`: the Phaser BattleScene and the UI kit.
- `docs/SharedPartyUI.md`: the party, summary and learn-move screens shared with character's pause menu.
- `docs/PortingReference.md`: PokeRogue file and class → our file map, globalScene → ctx table, divergences, decomp references.
- `docs/Generations.md`: quirk matrix.
- `docs/Testing.md`, `docs/TestHarness.md`
- `docs/gen1`–`gen3/` (moves, abilities) and `gen4/`, `gen5/` (abilities): generated pages (`npm run docs:gen`).
- `docs/ImplementationPlan.md`

**data:**
- `data/docs/BattleRules.md`: attr, ability and item contracts, the ctx port, and what was removed.

## Risks and open points

1. **Licence.** PokeRogue is AGPL-3.0. The approach is architecture-only plus decomp-derived numbers, with attr and hook names kept for mapping; no code bodies are translated line for line. The one table taken from PokeRogue is the passive ability list (M10), on the user's decision (the data is Nintendo's).
2. **Consumers of data/.** Since 2026-11-29 only character/ and battle/ have to keep working, so their test suites are the safeguard. The user commits data/.
3. **Scale.** About 110 attrs, 76 abilities and around 60 items. Coverage tests and the `implemented` flag track progress.
4. **Learnsets.** ~~There is no RSE learnset~~ Resolved: data has the pokeemerald Gen 3 level-up learnsets (`src/learnsets/levelUp/gen3.js`, read by `getLevelUpMoves`).
5. **Gen 1 Special.** Resolved: Special is the dex's Sp. Atk (data `pokedex/battleSpecies.js`).
6. **EvolutionScene.** Done (2026-11-30): `src/scenes/EvolutionScene.js`, matching character's existing launch data.
7. **Small Gen 3 rule details**, settled from pokeemerald as each was built (M2–M6): action order, Pursuit on switch-out, catching in wild doubles, exact end-of-turn order.
