// Stats tab: progress over time and weak spots.
import { state, scenarioList, today, isTraining } from './store.js';
import { ACTIONS } from './defaults.js';
import { LEAK_LABEL, leakOf, MAX_LEVEL } from './srs.js';
import { h, pct, rangeGrid, sparkSvg } from './ui.js';

const DAY = 86400000;

export function streakDays() {
  let n = 0;
  const active = d => Object.values(state.daily[d] || {}).some(v => v.n + (v.pr || 0) + (v.rc || 0) > 0);
  let t = Date.now();
  if (!active(today(t))) t -= DAY; // today not started yet doesn't break the streak
  while (active(today(t))) { n++; t -= DAY; }
  return n;
}

function byScenario(log) {
  const m = {};
  for (const e of log) {
    const r = (m[e.s] ||= { n: 0, ok: 0, ms: 0 });
    r.n++; if (e.ok) r.ok++; r.ms += e.ms;
  }
  return m;
}

export function weakScenarios(k = 3) {
  const recent = state.log.filter(e => e.t > Date.now() - 30 * DAY);
  const m = byScenario(recent);
  return Object.entries(m)
    .filter(([sid, r]) => r.n >= 15 && isTraining(state.scenarios[sid]))
    .map(([sid, r]) => ({ sid, acc: pct(r.ok, r.n), n: r.n }))
    .sort((a, b) => a.acc - b.acc).slice(0, k).filter(x => x.acc < 95);
}

function weakHands(limit = 15) {
  const out = [];
  for (const [k, it] of Object.entries(state.items)) {
    const [sid, hand] = k.split('|');
    const sc = state.scenarios[sid];
    if (!isTraining(sc) || it.n < 2) continue;
    const miss = it.n - it.ok;
    if (!miss) continue;
    out.push({ sid, hand, it, score: miss / it.n + (it.b === 0 ? 0.3 : 0) + Math.min(miss, 5) * 0.05 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

let root;
let detail = null;

export function mountStats(el) {
  root = el;
  detail = null;
  render();
}

function render() {
  if (detail) return renderDetail(detail);
  const log = state.log;
  const now = Date.now();
  const last7 = log.filter(e => e.t > now - 7 * DAY);
  const allN = Object.values(state.daily).reduce((s, d) => s + Object.values(d).reduce((a, v) => a + v.n, 0), 0);
  const allOk = Object.values(state.daily).reduce((s, d) => s + Object.values(d).reduce((a, v) => a + v.ok, 0), 0);
  const items = Object.values(state.items).filter(i => i.n);
  const mastered = items.filter(i => i.b >= 4).length;

  // last 30 days
  const pts = [];
  for (let i = 29; i >= 0; i--) {
    const d = today(now - i * DAY);
    const vs = Object.values(state.daily[d] || {});
    const n = vs.reduce((s, v) => s + v.n, 0), ok = vs.reduce((s, v) => s + v.ok, 0);
    pts.push({ label: d, n, value: n ? pct(ok, n) : null });
  }

  // mistake types, last 500 answers
  const recent = log.slice(-500);
  const leaks = { loose: 0, tight: 0, aggressive: 0, passive: 0 };
  for (const e of recent) if (!e.ok) leaks[leakOf(e.a, e.c.split('|'))]++;
  const leakTotal = Object.values(leaks).reduce((a, b) => a + b, 0);

  const m30 = byScenario(log.filter(e => e.t > now - 30 * DAY));
  const rows = scenarioList({ training: true }).map(sc => {
    const r = m30[sc.id];
    const its = Object.entries(state.items).filter(([k]) => k.startsWith(sc.id + '|')).map(([, v]) => v);
    return { sc, n: r?.n || 0, acc: r ? pct(r.ok, r.n) : null, ms: r ? r.ms / r.n / 1000 : null, mastered: its.filter(i => i.b >= 4).length, seen: its.length };
  }).sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));

  const weak = weakHands();
  const lastRecall = {};
  for (const r of state.recalls) lastRecall[r.s] = r;

  const chart = h('div', { class: 'chart' });
  chart.innerHTML = sparkSvg(pts);

  root.replaceChildren(
    h('h2', {}, 'Stats'),
    h('div', { class: 'stat-row' },
      tile('Hands drilled', allN), tile('Accuracy (all time)', allN ? pct(allOk, allN) + '%' : '—'),
      tile('Last 7 days', last7.length ? pct(last7.filter(e => e.ok).length, last7.length) + '%' : '—'),
      tile('Streak', streakDays() + 'd'), tile('Hands mastered', mastered, 'level 4+')),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Accuracy by day (last 30 days)'), h('p', { class: 'muted small' }, 'Line = % right. Bars = how many hands you drilled.'), chart),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Your mistake types'), h('p', { class: 'muted small' }, 'Out of your last 500 answers.'),
      leakTotal ? Object.entries(leaks).map(([k, n]) => h('div', { class: 'leakbar' },
        h('div', { class: 'row between' }, h('span', {}, LEAK_LABEL[k]), h('b', {}, n)),
        h('div', { class: 'bar' }, h('i', { style: { width: `${pct(n, leakTotal)}%` } })))) : h('p', {}, 'No mistakes recorded yet.')),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Weakest hands'),
      weak.length ? [
        h('div', { class: 'missed' }, weak.map(w => h('div', { class: 'missed-row' },
          h('b', {}, w.hand), h('span', { class: 'muted' }, state.scenarios[w.sid].name),
          h('span', {}, `${w.it.ok}/${w.it.n} right`)))),
        h('button', { class: 'btn primary', onclick: () => window.app.go('train', { focus: weak.map(w => ({ sid: w.sid, hand: w.hand })) }) }, 'Drill these hands'),
      ] : h('p', { class: 'muted' }, 'Drill some hands and your weak ones show up here.')),
    h('section', { class: 'card-box col' }, h('h3', {}, 'By spot (last 30 days)'), h('p', { class: 'muted small' }, 'Weakest first. Tap a spot for a map of where you go wrong.'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['Spot', 'Hands', 'Right', 'Avg time', 'Mastered', 'Recall'].map(t => h('th', {}, t)))),
        h('tbody', {}, rows.map(r => h('tr', { onclick: () => { detail = r.sc.id; render(); } },
          h('td', {}, r.sc.name), h('td', {}, r.n), h('td', { class: accClass(r.acc) }, r.acc == null ? '—' : r.acc + '%'),
          h('td', {}, r.ms == null ? '—' : r.ms.toFixed(1) + 's'), h('td', {}, r.mastered), h('td', {}, lastRecall[r.sc.id] ? lastRecall[r.sc.id].score + '%' : '—'))))))),
  );
}

const accClass = a => a == null ? '' : a >= 90 ? 'good' : a >= 75 ? 'mid' : 'bad';

function tile(label, value, sub) {
  return h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, value), h('div', { class: 'tile-l' }, label, sub ? h('div', { class: 'muted small' }, sub) : null));
}

function renderDetail(sid) {
  const sc = state.scenarios[sid];
  const per = {};
  for (const e of state.log) if (e.s === sid) { const r = (per[e.h] ||= { n: 0, ok: 0 }); r.n++; if (e.ok) r.ok++; }
  const fill = hand => {
    const r = per[hand];
    if (!r) return '#1b2130';
    const miss = 1 - r.ok / r.n;
    if (miss === 0) return '#24553a';
    return `rgba(217, 83, 79, ${0.35 + miss * 0.65})`;
  };
  const its = Object.entries(state.items).filter(([k]) => k.startsWith(sid + '|'));
  const levels = Array(MAX_LEVEL + 1).fill(0);
  for (const [, it] of its) levels[it.b]++;
  const recalls = state.recalls.filter(r => r.s === sid).slice(-10);
  root.replaceChildren(
    h('div', { class: 'drill-head' }, h('button', { class: 'btn small', onclick: () => { detail = null; render(); } }, 'Back'), h('div', { class: 'drill-prog' }, sc.name)),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Where you go wrong'),
      h('p', { class: 'muted small' }, 'Red = how often you miss that hand. Green = always right. Dark = not drilled yet.'),
      rangeGrid({ range: sc.range, def: sc.def, fill, cellTitle: hd => per[hd] ? `${hd}: ${per[hd].ok}/${per[hd].n} right` : `${hd}: not drilled` })),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Memory levels'),
      h('p', { class: 'muted small' }, 'Each right answer moves a hand up a level and pushes its next review further out (1, 3, 7, 14, 30, 60 days). A miss sends it back to 0.'),
      h('div', { class: 'levels' }, levels.map((n, i) => h('div', { class: 'lvl' }, h('b', {}, n), h('span', { class: 'muted small' }, `L${i}`))))),
    recalls.length ? h('section', { class: 'card-box col' }, h('h3', {}, 'Range recall scores'),
      h('div', { class: 'row wrap' }, recalls.map(r => h('span', { class: 'chip' }, `${new Date(r.t).toLocaleDateString()} · ${r.score}%`)))) : null,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn primary', onclick: () => window.app.go('train', { recall: sid }) }, 'Recall this range'),
      h('button', { class: 'btn', onclick: () => window.app.go('ranges', { edit: sid }) }, 'Edit range')));
}
