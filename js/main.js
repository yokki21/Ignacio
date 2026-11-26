// Ignacio · arranque, navegación y botón + central
import { S, N, store } from './core/state.js';
import { setRenderer, rerender } from './core/nav.js';
import * as sync from './core/sync.js';
import { viewToday } from './views/today.js';
import { viewFood } from './views/food.js';
import { viewTrain, miniBar } from './views/train.js';
import { viewProgress } from './views/progress.js';
import { viewProfile } from './views/profile.js';
import { openOnboarding } from './views/onboarding.js';
import { openQuickActions } from './views/log.js';
import { startLocalReminders } from './logic/reminders.js';

const main = document.getElementById('main');
const VIEWS = { hoy: viewToday, comida: viewFood, entreno: viewTrain, progreso: viewProgress, perfil: viewProfile };
let last = '';

function render() {
  if (!S.profile() || store.get('onboarded') !== 1) {
    main.innerHTML = '';
    document.getElementById('tabbar').classList.add('hidden');
    if (!document.querySelector('#ob')) openOnboarding();
    return;
  }
  document.getElementById('ob')?.closest('.sheet-wrap')?.remove(); // datos recuperados de la cuenta
  document.getElementById('tabbar').classList.remove('hidden');
  const [rawRoute, ...params] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/');
  const [route, query] = rawRoute.split('?');
  if (query === 'a=foto') { history.replaceState(null, '', '#/hoy'); import('./views/log.js').then(m => m.openPhotoAI(N.iso(), m.guessSlot())); }
  const r = VIEWS[route] ? route : 'hoy';
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.r === r));
  document.body.dataset.route = r;
  const key = location.hash;
  if (key !== last) { window.scrollTo(0, 0); last = key; }
  VIEWS[r](main, params);
  miniBar(r, params);
}

function boot() {
  setRenderer(render);
  window.addEventListener('hashchange', render);
  store.onChange((k) => { if (k === '*') render(); });
  document.getElementById('fab').addEventListener('click', () => openQuickActions());
  sync.init();
  sync.onStatus(st => document.querySelectorAll('.avatar').forEach(a => { a.dataset.st = st; }));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  render();
  startLocalReminders();
  setInterval(() => { if (document.getElementById('mini-wk')) { const [r, ...p] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/'); miniBar(r, p); } }, 1000);
}
export { rerender };
boot();
