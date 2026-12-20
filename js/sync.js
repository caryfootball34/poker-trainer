// Optional cloud sync through Supabase (free tier). Uses its REST API directly, no library.
import { state, merge, replaceState, saveNow } from './store.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

const CFG_KEY = 'pt_sync_cfg';
const AUTH_KEY = 'pt_auth';
let status = { state: 'off', msg: 'Sync is off', at: 0 };
const listeners = new Set();
export const onSyncStatus = fn => listeners.add(fn);
const setStatus = (s, msg) => { status = { state: s, msg, at: Date.now() }; listeners.forEach(fn => fn(status)); };
export const syncStatus = () => status;

export function getCfg() {
  const saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
  return { url: (saved.url || SUPABASE_URL || '').replace(/\/$/, ''), key: saved.key || SUPABASE_ANON_KEY || '' };
}
export function setCfg(cfg) { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); }
export const getAuth = () => JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
const setAuth = a => a ? localStorage.setItem(AUTH_KEY, JSON.stringify(a)) : localStorage.removeItem(AUTH_KEY);
export const isConfigured = () => { const c = getCfg(); return !!(c.url && c.key); };

async function authCall(path, body) {
  const { url, key } = getCfg();
  const res = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || `Sign-in failed (${res.status})`);
  return data;
}

function keepSession(d) {
  if (!d.access_token) return null;
  const a = { access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, uid: d.user?.id, email: d.user?.email };
  setAuth(a);
  return a;
}

export async function signIn(email, password) {
  const a = keepSession(await authCall('token?grant_type=password', { email, password }));
  await syncNow();
  return a;
}
export async function signUp(email, password) {
  const d = await authCall('signup', { email, password });
  const a = keepSession(d);
  if (!a) return { confirm: true };
  await syncNow();
  return a;
}
export function signOut() { setAuth(null); setStatus('off', 'Signed out'); }

async function token() {
  let a = getAuth();
  if (!a) return null;
  if (Date.now() > a.exp - 60000) {
    try { a = keepSession(await authCall('token?grant_type=refresh_token', { refresh_token: a.refresh })); }
    catch (e) { setAuth(null); throw new Error('Signed out: please sign in again'); }
  }
  return a;
}

async function rest(method, query, body) {
  const a = await token();
  const { url, key } = getCfg();
  const res = await fetch(`${url}/rest/v1/trainer_state${query}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${a.access}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Sync failed (${res.status}): ${t.slice(0, 160)}`);
  }
  return method === 'GET' ? res.json() : null;
}

let running = null;
export function syncNow() {
  if (running) return running;
  running = (async () => {
    if (!isConfigured() || !getAuth()) { setStatus('off', isConfigured() ? 'Not signed in' : 'Sync is off'); return; }
    if (!navigator.onLine) { setStatus('offline', 'Offline: will sync when back online'); return; }
    setStatus('busy', 'Syncing…');
    try {
      const a = await token();
      const rows = await rest('GET', `?select=data&user_id=eq.${a.uid}`);
      const remote = rows[0]?.data;
      const merged = merge(JSON.parse(JSON.stringify(state)), remote);
      replaceState(merged);
      await rest('POST', '', { user_id: a.uid, data: state, updated_at: new Date().toISOString() });
      localStorage.setItem('pt_last_sync', String(Date.now()));
      setStatus('ok', 'Synced');
    } catch (e) {
      console.error(e);
      setStatus('error', e.message);
    }
  })().finally(() => { running = null; });
  return running;
}

// Sync a little while after changes, when the app is hidden, and when it comes back.
let timer = null;
export function scheduleSync(delay = 20000) {
  if (running || !isConfigured() || !getAuth()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}
export function initSync() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveNow(); if (getAuth()) syncNow(); }
    else if (getAuth()) syncNow();
  });
  window.addEventListener('online', () => getAuth() && syncNow());
  if (getAuth()) syncNow(); else setStatus('off', isConfigured() ? 'Not signed in' : 'Sync is off');
}
export const lastSync = () => +localStorage.getItem('pt_last_sync') || 0;
