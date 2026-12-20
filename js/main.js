import { onChange, state } from './store.js';
import { mountTrain } from './train.js';
import { mountRanges } from './ranges.js';
import { mountPrinciples } from './principles.js';
import { mountStats } from './stats.js';
import { mountSettings } from './settings.js';
import { initSync, scheduleSync, onSyncStatus } from './sync.js';
import { dueItems, principlesDue } from './srs.js';

const views = { train: mountTrain, ranges: mountRanges, principles: mountPrinciples, stats: mountStats, settings: mountSettings };
const main = document.getElementById('view');
let current = 'train';

function go(name, opts = {}) {
  current = name;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
  main.replaceChildren();
  window.scrollTo(0, 0);
  views[name](main, opts);
  if (!opts.silent) history.replaceState(null, '', '#' + name);
  badges();
}
window.app = { go };

function badges() {
  const due = dueItems(Object.keys(state.scenarios)).length + principlesDue().length;
  const b = document.querySelector('[data-view="train"] .badge');
  b.textContent = due > 99 ? '99+' : due;
  b.hidden = !due;
}

document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
onChange(() => { badges(); scheduleSync(); });
onSyncStatus(s => {
  document.getElementById('sync-dot').className = 'sync-dot ' + s.state;
  document.getElementById('sync-dot').title = s.msg;
  // fresh data arrived: redraw screens that only display data
  if (s.state === 'ok' && (current === 'stats' || (current === 'train' && main.querySelector('.scenario-picker')))) go(current, { silent: true });
});

const start = location.hash.slice(1);
go(views[start] ? start : 'train');
initSync();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js');
}
