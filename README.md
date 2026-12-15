# @spriteworld/battle

A headless, deterministic Pokémon battle engine written in plain JavaScript, with a Phaser 3 `BattleScene` on top. Its architecture follows PokeRogue (phase queue, move and ability attrs, battler and arena tags). Rules follow the mainline games for each generation, with optional PokeRogue extras.

Pokémon data comes from the sibling [`../data`](../data) package (`@spriteworld/data`). The game in
[`../character`](../character) runs its battles on this engine.

## What it covers

- **Generations:** Gens 1–3 in full, as the decomps play them. Later rules are battle features a world turns on one
  at a time ([BattleFeatures.md](docs/BattleFeatures.md)): Gen 4–5 ability versions, modern burn / paralysis /
  sleep / confusion, spread moves, the Fairy type chart, and more.
- **Formats:** single, double, triple, horde, 6v6, raids, boss battles with HP segments; PokeRogue passives
  ([BattleTypes.md](docs/BattleTypes.md)).
- **Weather:** rain, sun, sandstorm and hail, plus fog (Gen 4), the primal weathers (Gen 6: extremely harsh sunlight,
  heavy rain, strong winds) and snow (Gen 9), with weather rocks, Safety Goggles and Utility Umbrella.
- **Around the battle:** catching, EXP and level-ups, evolution, trainer AI and items, prize money, badges, Pokérus.
- **Deterministic:** a seed and the same commands always give the same event log.

## Quick start

```bash
git submodule update --init   # worlds/_base: the battle assets public/ links to
npm install
npm run dev       # http://localhost:8087 — dev harness; /harness.html — battle test harness; /showdown/ — Showdown replays (docs/TestHarness.md)
npx jest          # tests
npm run test:e2e  # Playwright browser tests
npm run build     # dist/ — standalone browser build of the harness (open via `npm run preview`)
npm run build:lib # dist-lib/ — ES library modules (phaser + @spriteworld/data external)
npm run shots     # party / summary screenshots → docs/screenshots
npm run docs:gen  # regenerate docs/gen*/ (npm run docs:check fails when they are stale)
```

The battle test harness (`/harness.html`) sets up any battle from Showdown team text, in Gens 1–9, with presets for
each mechanic, forced rolls, undo and replays.

`/showdown/` plays a finished Pokémon Showdown replay through the battle scene: paste the replay's address and the
page fetches its `.log` and replays it (docs/TestHarness.md#showdown-replays).

## Usage (engine)

```js
import { Battle } from '@spriteworld/battle/engine';

const battle = new Battle({
  generation: 3, format: 'single', type: 'wild', seed: 1234,
  player: { party: [{ species: 'PIKACHU', level: 20, moves: ['THUNDER_SHOCK', 'QUICK_ATTACK'] }] },
  enemy:  { party: [{ species: 'PIDGEY', level: 18, moves: ['TACKLE'] }], ai: 'random' },
  field:  { weather: 'RAIN' }, // optional: the weather the battle starts in, for good
});

let { events, request } = battle.start();
while (request.kind !== 'end') {
  // Answers only `commands`; switch, learnMove and catch requests are in docs/Integration.md "Requests".
  ({ events, request } = battle.submit([{ type: 'fight', slot: 0, moveIndex: 0 }]));
}
console.log(request.result.outcome);
```

## Usage (Phaser scene)

```js
import { BattleScene, SCENE_KEY } from '@spriteworld/battle/scenes';
// add BattleScene to your game config, then:
this.scene.launch(SCENE_KEY, { battle: battleConfig, assets: { basePath: '/' } });
this.game.events.once('battle-complete', result => { /* … */ });
```

`EvolutionScene` (see docs/Integration.md):

```js
import { EvolutionScene } from '@spriteworld/battle/scenes';
this.scene.launch('EvolutionScene', { fromSpecies: 1, toSpecies: 2, fromName, toName, canCancel: true,
  onComplete: didEvolve => { /* apply the species change */ } });
```

## Docs

- [Architecture](docs/Architecture.md)
- [Integration](docs/Integration.md): config, requests, results, launching the scenes
- [Battle types](docs/BattleTypes.md): formats, wild / trainer, rulesets, boss segments, passives, raids
- [Battle features](docs/BattleFeatures.md): single rules switched without changing the generation
- [Generations](docs/Generations.md), with generated per-gen move and ability pages
  ([gen1](docs/gen1/moves.md), [gen2](docs/gen2/moves.md), [gen3](docs/gen3/moves.md),
  [gen4 abilities](docs/gen4/abilities.md), [gen5 abilities](docs/gen5/abilities.md))
- [Events](docs/Events.md)
- [AI](docs/AI.md)
- [Scene](docs/Scene.md) and [UI](docs/UI.md): the Phaser BattleScene and its reusable, themeable UI kit
- [Shared party UI](docs/SharedPartyUI.md): the party and summary screens character uses too
- [Test harness](docs/TestHarness.md) and [Testing](docs/Testing.md)
- [Porting reference](docs/PortingReference.md)
- [Implementation plan](docs/ImplementationPlan.md)
