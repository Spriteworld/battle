import Phaser from 'phaser';
import {
  BattleScene, SCENE_KEY, EvolutionScene, EVOLUTION_SCENE_KEY, themeKeys, resolveVolume, VOLUME_KEY,
  UI_ACTION_EVENT,
} from '@Scenes/index.js';
import { PRESETS, CATEGORIES, presetById } from './harness/presets.js';
import { configFromSetup, PHASER_CONFIG_KEY } from './harness/HarnessApp.js';
import { BACKGROUNDS } from '@Scenes/battle/assets.js';

// ─── Dev page ───────────────────────────────────────────────────────────────
// The Phaser BattleScene with a DOM launcher bar above it: pick a harness preset, a seed, a theme and a
// speed, then Start. The FOV (0–10) slider changes the running scene's field of view at once (setFov). The Music
// and SFX sliders set the game registry's `volume` (saved in localStorage), which a running scene follows at once. URL parameters do the same (?preset=double-gen3&seed=5&theme=light&speed=2&fov=10); the test
// harness's "Open in Phaser" hands its battle over with ?from=harness. ?evolve=1,2[,shiny][,locked][,quiet]
// plays the evolution sequence instead. On a touch screen (or with ?touch=1) an on-screen d-pad and A/B buttons
// sit under the canvas.


const params = new URLSearchParams(window.location.search);
const $ = id => document.getElementById(id);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  // Full HD, so the wider FOV steps have the canvas pixels they need (screen.js MIN_FOV_ZOOM).
  width: 1920,
  height: 1080,
  pixelArt: true,
  backgroundColor: '#101010',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { gamepad: true }, // a game hosting the scenes needs it too (docs/Integration.md)
  scene: [],
});
window.__battleGame = game;
// Phaser measures its parent on window resize only; the launcher bar can change height (it wraps).
new ResizeObserver(() => game.scale.refresh()).observe($('game-container'));

// ─── Launcher bar ───────────────────────────────────────────────────────────

const presetSelect = $('preset');
if (params.get('from') === 'harness') presetSelect.append(new Option('(from the test harness)', 'harness'));
for (const c of CATEGORIES) {
  const group = document.createElement('optgroup');
  group.label = c.name;
  for (const p of PRESETS.filter(x => x.category === c.id)) group.append(new Option(p.name, p.id));
  presetSelect.append(group);
}
$('theme').append(new Option('auto (per generation)', 'auto'), ...themeKeys().map(k => new Option(k, k)));
$('background').append(...BACKGROUNDS.map(b => new Option(b, b)));

presetSelect.value = params.get('from') === 'harness' ? 'harness' : params.get('preset') ?? 'wild-gen3';
$('theme').value = params.get('theme') ?? 'auto';
$('speed').value = params.get('speed') ?? '1';
$('background').value = params.get('background') ?? 'field';
$('fov').value = params.get('fov') ?? '0';
const seedFor = id => presetById(id)?.seed ?? '';
$('seed').value = params.get('seed') ?? seedFor(presetSelect.value);
presetSelect.addEventListener('change', () => { $('seed').value = seedFor(presetSelect.value); });

// ─── Touch pad ──────────────────────────────────────────────────────────────
// Each press sends its action on the game bus (UI_ACTION_EVENT), the way character's MobileControls does.

if (params.get('touch') === '1') document.body.classList.add('touch');
for (const button of document.querySelectorAll('#touchpad [data-action]')) {
  const release = () => button.classList.remove('pressed');
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    button.classList.add('pressed');
    game.events.emit(UI_ACTION_EVENT, button.dataset.action);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, release);
}

// ─── Volume ─────────────────────────────────────────────────────────────────

const VOLUME_STORAGE_KEY = 'battle-pr:volume';
const savedVolume = () => {
  try {
    return JSON.parse(localStorage.getItem(VOLUME_STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
};
const volume = resolveVolume(savedVolume());
game.registry.set(VOLUME_KEY, volume);
$('music').value = Math.round(volume.music * 100);
$('sfx').value = Math.round(volume.sfx * 100);
for (const id of ['music', 'sfx']) {
  $(id).addEventListener('input', () => {
    const next = resolveVolume({ music: $('music').value / 100, sfx: $('sfx').value / 100 });
    game.registry.set(VOLUME_KEY, next);
    localStorage.setItem(VOLUME_STORAGE_KEY, JSON.stringify(next));
  });
}

const status = text => { $('status').textContent = text; };

/** The BattleConfig the launcher describes. */
function launchConfig() {
  const seed = $('seed').value;
  if (presetSelect.value === 'harness') {
    const config = JSON.parse(localStorage.getItem(PHASER_CONFIG_KEY) || 'null');
    if (!config) throw new Error('No battle from the test harness');
    return seed !== '' ? { ...config, seed: Number(seed) >>> 0 } : config;
  }
  const preset = presetById(presetSelect.value) ?? PRESETS[0];
  return configFromSetup({ ...preset, seed: seed !== '' ? seed : preset.seed });
}

function start() {
  let battle;
  try {
    battle = launchConfig();
  } catch (err) {
    status(String(err.message || err));
    return;
  }
  const query = new URLSearchParams({
    ...(presetSelect.value === 'harness' ? { from: 'harness' } : { preset: presetSelect.value }),
    seed: $('seed').value, theme: $('theme').value, speed: $('speed').value, background: $('background').value,
    fov: $('fov').value,
  });
  window.history.replaceState(null, '', `?${query}`);
  status('Battling…');
  game.scene.start(SCENE_KEY, {
    battle,
    assets: { basePath: './', background: $('background').value },
    theme: $('theme').value,
    speed: Number($('speed').value) || 1,
    fov: Number($('fov').value) || 0,
    onComplete: (result) => {
      status(`Done: ${result?.outcome ?? 'ended'}`);
      console.log('[dev] battle complete:', result); // eslint-disable-line no-console
    },
  });
}

$('start').addEventListener('click', start);
// The running battle follows the FOV slider at once (BattleScene.setFov); the URL keeps it for a reload.
$('fov').addEventListener('input', () => {
  game.scene.getScene(SCENE_KEY)?.setFov?.(Number($('fov').value) || 0);
  const query = new URLSearchParams(window.location.search);
  query.set('fov', $('fov').value);
  window.history.replaceState(null, '', `?${query}`);
});

game.scene.add(SCENE_KEY, BattleScene, false);

const evolve = params.get('evolve');
if (evolve) {
  const [from, to, ...flags] = evolve.split(',');
  game.scene.add(EVOLUTION_SCENE_KEY, EvolutionScene, true, {
    fromSpecies: Number(from),
    toSpecies: Number(to),
    fromName: `#${from}`,
    toName: `#${to}`,
    shiny: flags.includes('shiny'),
    canCancel: !flags.includes('locked'),
    music: !flags.includes('quiet'),
    assets: { basePath: './' },
    onComplete: didEvolve => console.log('[dev] evolution complete:', didEvolve), // eslint-disable-line no-console
  });
} else {
  start();
}
