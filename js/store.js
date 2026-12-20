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
      return s;
    }
  } catch (e) { console.error('Could not read saved data', e); }
  return fresh();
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

export function scenarioList({ includeDeleted = false } = {}) {
  return Object.values(state.scenarios)
    .filter(s => includeDeleted || !s.deleted)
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
