// App state: saved in this browser, and merged with the cloud copy when sync is on.
import { defaultScenarios, STARTER_PRINCIPLES } from './defaults.js';

const KEY = 'pt_state_v1';
const LOG_CAP = 15000;
const listeners = new Set();

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const today = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DEFAULT_SETTINGS = {
  autoAdvance: true,      // move on by itself after a right answer
  showRange: 'wrong',     // show the range after an answer: always | wrong | never
  slowMs: 6000,           // a right answer slower than this does not move the hand up a level
  fourColor: true,
  sessionLength: 25,
  mode: 'smart',
};

function fresh() {
  const now = Date.now();
  const scenarios = {};
  for (const sc of defaultScenarios()) scenarios[sc.id] = sc;
  const principles = {};
  for (const p of STARTER_PRINCIPLES) {
    const id = uid();
    principles[id] = { id, ...p, createdAt: now, updatedAt: now, srs: null };
  }
  return {
    v: 1,
    rv: RANGES_VERSION,
    deviceId: uid(),
    scenarios,
    principles,
    items: {},      // "scenarioId|hand" -> spaced-repetition state
    log: [],        // answered hands
    daily: {},      // day -> deviceId -> { n, ok, pr }
    recalls: [],    // range-recall scores
    settings: { ...DEFAULT_SETTINGS, updatedAt: 0 },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
      s.recalls ||= [];
      s.daily ||= {};
      migrateRanges(s);
      return s;
    }
  } catch (e) { console.error('Could not read saved data', e); }
  return fresh();
}

// Bump when the starter ranges change, so browsers that already saved the old ones pick up the new ones.
// v2: 3-bet range JJ+, AQs+, AKo in every "facing an open" spot.
// v3: train only opens and 3-bets: facing-open spots become 3-bet or fold, facing-3-bet spots switched off.
const RANGES_VERSION = 3;
function migrateRanges(s) {
  if ((s.rv || 1) >= RANGES_VERSION) return;
  const now = Date.now();
  for (const d of defaultScenarios()) {
    const cur = s.scenarios[d.id];
    if (!cur || cur.deleted) continue;
    if (d.type === 'vs_3bet') {
      if (cur.active !== false) s.scenarios[d.id] = { ...cur, active: false, updatedAt: now };
      continue;
    }
    if (d.type !== 'vs_open') continue;
    // Hands whose right answer changed start over in spaced repetition.
    for (const k of Object.keys(s.items)) {
      const [sid, hand] = k.split('|');
      if (sid === d.id && (cur.range[hand] || cur.def) !== (d.range[hand] || d.def)) delete s.items[k];
    }
    s.scenarios[d.id] = { ...cur, range: d.range, def: d.def, actions: d.actions, updatedAt: now };
  }
  s.rv = RANGES_VERSION;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* saved on next change */ }
}

export const state = load();

let saveTimer = null;
export function save(opts = {}) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { console.error('Save failed', e); alert('Could not save: browser storage is full.'); }
  }, 50);
  if (!opts.quiet) listeners.forEach(fn => fn());
}
export function saveNow() {
  clearTimeout(saveTimer);
  localStorage.setItem(KEY, JSON.stringify(state));
}
export const onChange = fn => listeners.add(fn);

export function replaceState(next) {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
  state.settings = { ...DEFAULT_SETTINGS, ...state.settings };
  saveNow();
  listeners.forEach(fn => fn());
}

// A spot is "in training" unless you switched it off (active: false) or deleted it.
export const isTraining = sc => !!sc && !sc.deleted && sc.active !== false;

export function scenarioList({ includeDeleted = false, training = false } = {}) {
  return Object.values(state.scenarios)
    .filter(s => (includeDeleted || !s.deleted) && (!training || isTraining(s)))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function principleList() {
  return Object.values(state.principles).filter(p => !p.deleted).sort((a, b) => b.createdAt - a.createdAt);
}

export function logAnswer(ev) {
  state.log.push(ev);
  if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
  bumpDaily(ev.ok ? { n: 1, ok: 1 } : { n: 1 });
}

export function bumpDaily(add) {
  const d = today();
  const day = (state.daily[d] ||= {});
  const mine = (day[state.deviceId] ||= { n: 0, ok: 0, pr: 0 });
  for (const k of Object.keys(add)) mine[k] = (mine[k] || 0) + add[k];
}

// Merge two copies of the state (this device + cloud) without losing work from either.
export function merge(a, b) {
  if (!b) return a;
  const out = { ...a };
  const byNewer = (x = {}, y = {}, stamp) => {
    const res = { ...x };
    for (const [k, v] of Object.entries(y)) {
      if (!res[k] || (stamp(v) > stamp(res[k]))) res[k] = v;
    }
    return res;
  };
  out.scenarios = byNewer(a.scenarios, b.scenarios, v => v.updatedAt || 0);
  out.principles = byNewer(a.principles, b.principles, v => v.updatedAt || 0);
  out.items = byNewer(a.items, b.items, v => v.last || 0);
  const seen = new Set();
  out.log = [...(a.log || []), ...(b.log || [])]
    .filter(e => (seen.has(e.id) ? false : seen.add(e.id)))
    .sort((x, y) => x.t - y.t)
    .slice(-LOG_CAP);
  const rseen = new Set();
  out.recalls = [...(a.recalls || []), ...(b.recalls || [])]
    .filter(e => (rseen.has(e.id) ? false : rseen.add(e.id)))
    .sort((x, y) => x.t - y.t).slice(-500);
  out.daily = { ...(a.daily || {}) };
  for (const [day, devs] of Object.entries(b.daily || {})) {
    const d = (out.daily[day] = { ...(out.daily[day] || {}) });
    for (const [dev, v] of Object.entries(devs)) {
      const cur = d[dev];
      d[dev] = !cur || (v.n + (v.pr || 0)) > (cur.n + (cur.pr || 0)) ? v : cur;
    }
  }
  out.settings = (b.settings?.updatedAt || 0) > (a.settings?.updatedAt || 0) ? b.settings : a.settings;
  out.deviceId = a.deviceId;
  return out;
}
