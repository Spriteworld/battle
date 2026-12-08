import HarnessApp, { STORAGE_KEY } from './HarnessApp.js';
import trainerSprites from 'virtual:trainer-sprites';
import './harness.css';

// ─── Battle test harness entry (harness.html) ───────────────────────────────
// ?preset=<id> picks the setup preset; ?fresh=1 ignores the autosaved replay.

const params = new URLSearchParams(window.location.search);
if (params.has('fresh')) {
  window.localStorage.removeItem(STORAGE_KEY);
  // Drop the flag so a reload keeps the battle started after this.
  params.delete('fresh');
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
}
const app = new HarnessApp(document.getElementById('harness'), {
  basePath: './',
  trainerSprites,
  preset: params.get('preset') ?? undefined,
}).mount();

window.__harness = app;
