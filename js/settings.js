// Settings tab: drill options, sync, backup.
import { state, save, merge, replaceState, DEFAULT_SETTINGS } from './store.js';
import { defaultScenarios } from './defaults.js';
import { getCfg, setCfg, getAuth, signIn, signUp, signOut, syncNow, syncStatus, onSyncStatus, lastSync } from './sync.js';
import { h, toast } from './ui.js';

let root;
export function mountSettings(el) { root = el; render(); }

function render() {
  const s = state.settings;
  const set = (k, v) => { s[k] = v; s.updatedAt = Date.now(); save(); };
  const toggle = (k, label, hint) => h('label', { class: 'switch-row' },
    h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null),
    h('input', { type: 'checkbox', checked: !!s[k], onchange: e => set(k, e.target.checked) }));

  root.replaceChildren(
    h('h2', {}, 'Settings'),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Drill'),
      toggle('autoAdvance', 'Move on after a right answer', 'Skips the Next button when you get it right.'),
      toggle('fourColor', 'Four-colour deck', 'Spades black, hearts red, diamonds blue, clubs green.'),
      h('label', { class: 'field' }, 'Show the full range after you answer',
        h('select', { onchange: e => set('showRange', e.target.value) },
          [['wrong', 'Only when I get it wrong'], ['always', 'Every time'], ['never', 'Never']].map(([v, l]) => h('option', { value: v, selected: s.showRange === v }, l)))),
      h('label', { class: 'field' }, 'Count a right answer as "slow" after (seconds)',
        h('input', { type: 'number', min: 2, max: 30, step: 1, value: s.slowMs / 1000, onchange: e => set('slowMs', Math.max(2, +e.target.value || 6) * 1000) })),
      h('p', { class: 'muted small' }, 'A slow right answer does not move the hand up a level, so it comes back sooner. Speed matters because at the table you need these answers to be automatic.')),
    syncSection(),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Backup'),
      h('p', { class: 'muted small' }, 'Download everything (ranges, principles, stats) as a file, or load one back. Loading merges with what is here.'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', onclick: exportData }, 'Download backup'),
        h('label', { class: 'btn' }, 'Load backup', h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, onchange: importData })))),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Reset'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', onclick: addMissingDefaults }, 'Restore missing starter spots'),
        h('button', { class: 'btn danger', onclick: resetProgress }, 'Clear practice history'))),
    h('p', { class: 'muted small center' }, 'Poker Trainer · your data stays in this browser unless you turn on sync.'),
  );
}

function syncSection() {
  const box = h('section', { class: 'card-box col' });
  const draw = () => {
    const cfg = getCfg();
    const auth = getAuth();
    const st = syncStatus();
    const statusLine = h('div', { class: `sync-status ${st.state}` }, st.msg, lastSync() ? h('span', { class: 'muted small' }, ` · last synced ${new Date(lastSync()).toLocaleString()}`) : null);
    if (!cfg.url || !cfg.key) {
      const url = h('input', { placeholder: 'https://xxxx.supabase.co', value: cfg.url });
      const key = h('input', { placeholder: 'anon public key', value: cfg.key });
      box.replaceChildren(h('h3', {}, 'Sync between devices'),
        h('p', { class: 'muted small' }, 'Sync uses a free Supabase project. The README has the 5-minute setup. Paste your project URL and anon key here, or put them in config.js so every device has them.'),
        h('label', { class: 'field' }, 'Project URL', url), h('label', { class: 'field' }, 'Anon key', key),
        h('button', { class: 'btn primary', onclick: () => { if (!url.value.trim() || !key.value.trim()) return toast('Fill in both'); setCfg({ url: url.value.trim(), key: key.value.trim() }); draw(); } }, 'Save'));
      return;
    }
    if (!auth) {
      const email = h('input', { type: 'email', placeholder: 'Email', autocomplete: 'username' });
      const pw = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
      const go = async fn => {
        try {
          const r = await fn(email.value.trim(), pw.value);
          if (r?.confirm) toast('Check your email to confirm, then sign in.', 5000);
          else toast('Signed in');
        } catch (e) { toast(e.message, 4000); }
        draw();
      };
      box.replaceChildren(h('h3', {}, 'Sync between devices'),
        h('p', { class: 'muted small' }, 'Sign in with the same account on your laptop and phone.'),
        email, pw,
        h('div', { class: 'row wrap' }, h('button', { class: 'btn primary', onclick: () => go(signIn) }, 'Sign in'), h('button', { class: 'btn', onclick: () => go(signUp) }, 'Create account')),
        h('button', { class: 'link', onclick: () => { setCfg({}); draw(); } }, 'Change project'));
      return;
    }
    box.replaceChildren(h('h3', {}, 'Sync between devices'),
      h('div', {}, 'Signed in as ', h('b', {}, auth.email || 'you')),
      statusLine,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary', onclick: async () => { await syncNow(); draw(); } }, 'Sync now'),
        h('button', { class: 'btn', onclick: () => { signOut(); draw(); } }, 'Sign out')));
  };
  onSyncStatus(() => box.isConnected && draw());
  draw();
  return box;
}

function exportData() {
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `poker-trainer-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
}

async function importData(e) {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data.scenarios || !data.items) throw new Error('That file is not a Poker Trainer backup');
    replaceState(merge(JSON.parse(JSON.stringify(state)), data));
    toast('Backup loaded');
    render();
  } catch (err) { toast(err.message, 4000); }
}

function addMissingDefaults() {
  let n = 0;
  for (const sc of defaultScenarios()) {
    const cur = state.scenarios[sc.id];
    if (!cur || cur.deleted) { state.scenarios[sc.id] = { ...sc, updatedAt: Date.now() }; n++; }
  }
  save();
  toast(n ? `Restored ${n} spot${n > 1 ? 's' : ''}` : 'All starter spots are already there');
}

function resetProgress() {
  if (getAuth()) return toast('Sign out of sync first, or the cloud copy will bring the history back.', 4500);
  if (!confirm('Clear all drill history, stats and review schedules? Your ranges and principles stay. This cannot be undone.')) return;
  state.items = {}; state.log = []; state.daily = {}; state.recalls = [];
  save();
  toast('History cleared on this device');
}
export { DEFAULT_SETTINGS };
