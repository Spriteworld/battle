import Phaser from 'phaser';
import { BattleScene, SCENE_KEY, themeKeys, resolveVolume, VOLUME_KEY } from '@Scenes/index.js';
import { BACKGROUNDS, assetUrl, pokemonSprite } from '@Scenes/battle/assets.js';
import { buildReplay, createReplayDriver, extractLog, replayLogUrl, replayPerspective } from './showdownLog.js';

// ─── Showdown replay page ───────────────────────────────────────────────────
// /showdown/: a finished Pokémon Showdown battle played through BattleScene. Put a replay's address (or its id) in
// the box: the page fetches the address with `.log` on the end (replay.pokemonshowdown.com serves the raw
// `|move|…` protocol there, to any origin) and parses it on the fly; a raw log pasted into the box plays too. The
// log is turned into engine events (showdownLog.js) and handed to the scene as a driver, so nothing is simulated:
// the replay shows what the log says happened. URL parameters: ?url=<replay>&side=p2&theme=light&speed=2&background=field
// (`random`, the default, picks a field for every battle). Speed changes the running battle (BattleScene.setSpeed);
// Pause holds it where it is (BattleScene.setPaused), and a new replay or a changed setting starts unpaused.

const params = new URLSearchParams(window.location.search);
const $ = id => document.getElementById(id);
const BASE_PATH = '../';

/** BattleScene that also loads the forme sprites (Mega Evolution …) the replay switches to. */
class ShowdownBattleScene extends BattleScene {
  preload() {
    super.preload();
    for (const f of this.driver.replay?.formSprites ?? []) {
      for (const back of [false, true]) {
        const s = pokemonSprite(f.species, { back, shiny: f.shiny });
        if (!this.textures.exists(s.key)) this.load.image(s.key, assetUrl(BASE_PATH, s.path));
      }
    }
  }
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 1920,
  height: 1080,
  pixelArt: true,
  backgroundColor: '#101010',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { gamepad: true },
  scene: [],
});
window.__battleGame = game;
new ResizeObserver(() => game.scale.refresh()).observe($('game-container'));
game.scene.add(SCENE_KEY, ShowdownBattleScene, false);

// ─── Launcher bar ───────────────────────────────────────────────────────────

$('theme').append(new Option('auto (per generation)', 'auto'), ...themeKeys().map(k => new Option(k, k)));
const RANDOM = new Option('random', 'random');
$('background').append(RANDOM, ...BACKGROUNDS.map(b => new Option(b, b)));
$('url').value = params.get('url') ?? '';
$('theme').value = params.get('theme') ?? 'auto';
$('speed').value = params.get('speed') ?? '1';
$('background').value = BACKGROUNDS.includes(params.get('background')) ? params.get('background') : 'random';

/** The field for the next battle: the one picked, or a random one other than the last (named in the option). */
let lastBackground = null;
const pickBackground = () => {
  if ($('background').value !== 'random') {
    RANDOM.text = 'random';
    lastBackground = $('background').value;
    return lastBackground;
  }
  const choices = BACKGROUNDS.filter(b => b !== lastBackground);
  lastBackground = choices[Math.floor(Math.random() * choices.length)];
  RANDOM.text = `random (${lastBackground})`;
  return lastBackground;
};

/** The side picker names the log's players. */
const refreshSides = (players = { p1: 'Player 1', p2: 'Player 2' }, keep = 'p1') => {
  $('side').replaceChildren(new Option(`p1: ${players.p1}`, 'p1'), new Option(`p2: ${players.p2}`, 'p2'));
  $('side').value = keep === 'p2' ? 'p2' : 'p1';
};
refreshSides(undefined, params.get('side'));

// ─── Volume (this page's own: music off and quiet effects until changed) ────

const VOLUME_STORAGE_KEY = 'showdown:volume';
const PAGE_VOLUME = { music: 0, sfx: 0.1 };
const savedVolume = () => {
  try {
    return JSON.parse(localStorage.getItem(VOLUME_STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
};
const volume = resolveVolume(savedVolume(), PAGE_VOLUME);
game.registry.set(VOLUME_KEY, volume);
$('music').value = Math.round(volume.music * 100);
$('sfx').value = Math.round(volume.sfx * 100);
for (const id of ['music', 'sfx']) {
  $(id).addEventListener('input', () => {
    const next = resolveVolume({ music: $('music').value / 100, sfx: $('sfx').value / 100 }, PAGE_VOLUME);
    game.registry.set(VOLUME_KEY, next);
    localStorage.setItem(VOLUME_STORAGE_KEY, JSON.stringify(next));
  });
}

// ─── Load and play ──────────────────────────────────────────────────────────

const status = (text, error = false) => {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
};

/** The loaded log: what was typed in the box, and the log's text (kept, so the controls replay it unfetched). */
let current = null;
let pending = null;
/** A log pasted into the box, kept whole: a text box drops line breaks, so the box only names it. */
let pastedLog = null;

/** Fetch the replay the box names (or take the raw log pasted into it), then play it. */
async function load() {
  const input = $('url').value.trim();
  if (!input) {
    status('Put a Showdown replay address in the box', true);
    return;
  }
  pending?.abort();
  let text;
  if (pastedLog) {
    text = extractLog(pastedLog);
  } else if (input.includes('|switch|') || input.includes('|poke|')) {
    text = extractLog(input);
  } else {
    const url = replayLogUrl(input);
    if (!url) {
      status('Not a replay address', true);
      return;
    }
    const controller = new AbortController();
    pending = controller;
    status(`Fetching ${url}…`);
    try {
      const res = await fetch(url, { credentials: 'omit', signal: controller.signal });
      if (!res.ok) throw new Error(res.status === 404 ? 'No replay at that address' : `${url}: HTTP ${res.status}`);
      text = extractLog(await res.text());
    } catch (err) {
      if (err.name === 'AbortError') return;
      status(err instanceof TypeError ? `Could not fetch ${url} (offline, or the server refused)` : err.message, true);
      return;
    } finally {
      if (pending === controller) pending = null;
    }
  }
  let players;
  try {
    players = buildReplay(text).meta.players;
  } catch (err) {
    status(String(err.message || err), true);
    return;
  }
  // The same replay keeps the side picked; a new one takes the page's ?side= on first load, else the link's ?p2.
  const keep = current?.input === input ? $('side').value
    : (!current && params.get('side')) || replayPerspective(input);
  current = { input: pastedLog || input.startsWith('|') ? null : input, text };
  refreshSides(players, keep);
  play();
}

/** Keep the launcher's settings in the address, so a link plays the same replay the same way. */
function rememberSettings() {
  const query = new URLSearchParams({ ...(current?.input ? { url: current.input } : {}), side: $('side').value,
    theme: $('theme').value, speed: $('speed').value, background: $('background').value });
  window.history.replaceState(null, '', `?${query}`);
}

/** Play the loaded log with the launcher's side, theme, speed and background. */
function play() {
  if (!current) return;
  let replay;
  try {
    replay = buildReplay(current.text, { perspective: $('side').value });
  } catch (err) {
    status(String(err.message || err), true);
    return;
  }
  if (replay.unhandled.length) {
    console.info(`[showdown] ${replay.unhandled.length} log line(s) not shown:\n${replay.unhandled.join('\n')}`); // eslint-disable-line no-console
  }
  rememberSettings();
  setPaused(false);
  const { players, tier } = replay.meta;
  const title = `${players.p1} vs ${players.p2}${tier ? ` · ${tier}` : ''}`;
  status(`${title} · turn 0/${replay.result?.turns ?? '?'}`);
  game.scene.start(SCENE_KEY, {
    battle: createReplayDriver(replay),
    // Both players are named on their ball trays: the opponent's as a trainer's, the followed one's here.
    playerName: replay.state.sides[0].name,
    assets: { basePath: BASE_PATH, background: pickBackground() },
    theme: $('theme').value,
    speed: Number($('speed').value) || 1,
    onComplete: (result) => {
      const winner = result?.winner ? `${result.winner} won` : 'ended';
      status(`${title} · ${winner} after ${result?.turns ?? '?'} turns`);
    },
  });
  trackTurns(title, replay.result?.turns);
}

/** The status bar follows the turn the scene is showing. */
let turnTimer = null;
function trackTurns(title, total) {
  clearInterval(turnTimer);
  turnTimer = setInterval(() => {
    const scene = game.scene.getScene(SCENE_KEY);
    if (!scene?.status || scene.status.phase === 'ended') {
      clearInterval(turnTimer);
      return;
    }
    status(`${title} · turn ${scene.view?.turn ?? 0}/${total ?? '?'}${scene.paused ? ' · paused' : ''}`);
  }, 500);
}

// A pasted log (several lines with `|` protocol in them) plays straight away; typing in the box drops it.
$('url').addEventListener('paste', (event) => {
  const text = event.clipboardData?.getData('text') ?? '';
  if (!text.trim().includes('\n') || !/\|(switch|poke|player)\|/.test(text)) return;
  event.preventDefault();
  pastedLog = text;
  $('url').value = `pasted log (${text.trim().split('\n').length} lines)`;
  load();
});
$('url').addEventListener('input', () => {
  pastedLog = null;
});

$('load').addEventListener('submit', (event) => {
  event.preventDefault();
  load();
});
for (const id of ['side', 'theme', 'background']) $(id).addEventListener('change', play);
// Speed changes the battle under way; the next one starts at it.
$('speed').addEventListener('change', () => {
  const scene = game.scene.getScene(SCENE_KEY);
  if (scene?.sys.isActive()) scene.setSpeed(Number($('speed').value) || 1);
  rememberSettings();
});

/** Pause or go on with the running replay; the button shows which. */
function setPaused(paused) {
  const scene = game.scene.getScene(SCENE_KEY);
  if (scene?.sys.isActive() || scene?.sys.isPaused()) scene.setPaused(paused);
  const on = !!scene?.paused;
  $('pause').setAttribute('aria-pressed', String(on));
  $('pause').textContent = on ? '▶ Resume' : '⏸ Pause';
}
$('pause').addEventListener('click', () => setPaused($('pause').getAttribute('aria-pressed') !== 'true'));

if ($('url').value) load();
else status('Put a Showdown replay address in the box');
