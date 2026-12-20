// Train tab: start screen, the preflop drill, and range-recall.
import { state, save, scenarioList, logAnswer, uid, today, bumpDaily, isTraining } from './store.js';
import { ACTIONS, SCENARIO_TYPES, describe } from './defaults.js';
import { dealCards, combos, ALL_HANDS } from './hands.js';
import { Session, grade, dueItems, principlesDue, LEAK_LABEL, itemKey, answerOf } from './srs.js';
import { h, rangeGrid, cardEl, tablePic, pct, toast, rangeBreakdown } from './ui.js';
import { weakScenarios, streakDays } from './stats.js';

let root;
let selected = null; // Set of scenario ids picked on the start screen
let keyHandler = null;

export function mountTrain(el, opts = {}) {
  root = el;
  setKeys(null);
  if (opts.focus) return startDrill({ sids: [...new Set(opts.focus.map(f => f.sid))], mode: 'review', length: 0, focus: opts.focus });
  if (opts.recall) return startRecall(opts.recall);
  renderHome();
}

function setKeys(fn) {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = fn;
  if (fn) document.addEventListener('keydown', fn);
}

function renderHome() {
  setKeys(null);
  const scs = scenarioList({ training: true });
  if (!selected) selected = new Set(state.settings.lastSelected || scs.map(s => s.id));
  for (const id of [...selected]) if (!isTraining(state.scenarios[id])) selected.delete(id);

  const allIds = scs.map(s => s.id);
  const due = dueItems(allIds).length;
  const pDue = principlesDue().length;
  const streak = streakDays();
  const todayN = Object.values(state.daily[today()] || {}).reduce((s, v) => s + v.n, 0);

  const chips = h('div', { class: 'scenario-picker' });
  const drawChips = () => {
    chips.replaceChildren(...Object.entries(SCENARIO_TYPES).map(([type, info]) => {
      const group = scs.filter(s => s.type === type);
      if (!group.length) return null;
      const allOn = group.every(s => selected.has(s.id));
      return h('div', { class: 'chip-group' },
        h('div', { class: 'chip-group-head' },
          h('span', {}, info.label),
          h('button', { class: 'link', onclick: () => { group.forEach(s => allOn ? selected.delete(s.id) : selected.add(s.id)); drawChips(); } }, allOn ? 'none' : 'all')),
        h('div', { class: 'chips' }, group.map(s => h('button', {
          class: 'chip toggle' + (selected.has(s.id) ? ' on' : ''),
          onclick: () => { selected.has(s.id) ? selected.delete(s.id) : selected.add(s.id); drawChips(); },
        }, s.name))));
    }));
  };
  drawChips();

  const weak = weakScenarios(3);
  const modeSel = h('select', { id: 'mode' },
    [['smart', 'Smart: reviews + hands near the edges'], ['borderline', 'Edges only: the close decisions'], ['random', 'Realistic: hands as often as they are dealt'], ['review', 'Reviews only: hands due today']]
      .map(([v, l]) => h('option', { value: v, selected: state.settings.mode === v }, l)));
  const lenSel = h('select', { id: 'len' }, [10, 25, 50, 100, 0].map(n => h('option', { value: n, selected: state.settings.sessionLength === n }, n ? `${n} hands` : 'No limit')));

  const start = () => {
    if (!selected.size) return toast('Pick at least one spot');
    state.settings.mode = modeSel.value;
    state.settings.sessionLength = +lenSel.value;
    state.settings.lastSelected = [...selected];
    save({ quiet: true });
    startDrill({ sids: [...selected], mode: modeSel.value, length: +lenSel.value });
  };

  const recallSel = h('select', {}, scs.map(s => h('option', { value: s.id }, s.name)));

  root.replaceChildren(
    h('div', { class: 'stat-row' },
      tile('Today', todayN, 'hands'),
      tile('Streak', streak, streak === 1 ? 'day' : 'days'),
      tile('Hands due', due, 'reviews'),
      tile('Principles due', pDue, '')),
    due ? h('div', { class: 'card-box accent' },
      h('div', {}, h('b', {}, `${due} hands are due for review.`), h('div', { class: 'muted' }, 'Reviewing on schedule is what makes ranges stick.')),
      h('button', { class: 'btn primary', onclick: () => startDrill({ sids: allIds, mode: 'review', length: 0 }) }, 'Review now')) : null,
    pDue ? h('div', { class: 'card-box' },
      h('div', {}, h('b', {}, `${pDue} principle${pDue > 1 ? 's' : ''} to review.`)),
      h('button', { class: 'btn', onclick: () => window.app.go('principles', { practice: true }) }, 'Review')) : null,
    h('section', { class: 'card-box col' },
      h('h2', {}, 'Preflop drill'),
      chips,
      weak.length ? h('div', { class: 'row wrap' }, h('span', { class: 'muted' }, 'Weakest spots:'),
        weak.map(w => h('button', { class: 'chip warn', onclick: () => { selected = new Set([w.sid]); drawChips(); } }, `${state.scenarios[w.sid].name} ${w.acc}%`))) : null,
      h('label', { class: 'field' }, 'Mode', modeSel),
      h('label', { class: 'field' }, 'Length', lenSel),
      h('button', { class: 'btn primary big', onclick: start }, 'Start drill')),
    h('section', { class: 'card-box col' },
      h('h2', {}, 'Range recall'),
      h('p', { class: 'muted' }, 'Paint a whole range from memory, then check it. Any hands you get wrong go into your review list.'),
      h('label', { class: 'field' }, 'Spot', recallSel),
      h('button', { class: 'btn', onclick: () => startRecall(recallSel.value) }, 'Start recall')),
  );
}

function tile(label, value, sub) {
  return h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, value), h('div', { class: 'tile-l' }, label, sub ? ' ' : '', sub ? h('span', { class: 'muted' }, sub) : null));
}

// ---------- Drill ----------
function startDrill(cfg) {
  const session = new Session(cfg);
  if (cfg.mode === 'review' && !session.reviewsLeft) { toast('Nothing due right now'); return renderHome(); }
  let q = null, shownAt = 0, answered = false, advanceTimer = null;

  const head = h('div', { class: 'drill-head' });
  const body = h('div', { class: 'drill-body' });
  root.replaceChildren(head, body);

  const progress = () => {
    const done = session.results.length, ok = session.results.filter(r => r.ok).length;
    head.replaceChildren(
      h('button', { class: 'btn small', onclick: finish }, 'End'),
      h('div', { class: 'drill-prog' },
        session.length ? h('div', { class: 'bar' }, h('i', { style: { width: `${pct(session.count, session.length)}%` } })) : null,
        h('span', {}, `${done}${session.length ? ' / ' + session.length : ''}`, done ? ` · ${pct(ok, done)}% right` : '',
          session.reviewsLeft ? ` · ${session.reviewsLeft} reviews left` : '')));
  };

  const ask = () => {
    clearTimeout(advanceTimer);
    if (session.done) return finish();
    q = session.next();
    if (!q) return finish();
    answered = false;
    const sc = state.scenarios[q.sid];
    const cards = dealCards(q.hand);
    progress();
    const btns = h('div', { class: 'actions' }, sc.actions.map((a, i) =>
      h('button', { class: 'act', style: { '--c': ACTIONS[a].color }, 'data-a': a, onclick: () => answer(a) },
        h('span', {}, ACTIONS[a].label), h('kbd', {}, String(i + 1)))));
    body.replaceChildren(
      h('div', { class: 'spot' },
        h('div', { class: 'spot-name' }, sc.name, q.review ? h('span', { class: 'tag' }, 'review') : null, q.relearn ? h('span', { class: 'tag warn' }, 'again') : null),
        h('div', { class: 'spot-desc' }, describe(sc))),
      tablePic(sc),
      h('div', { class: 'hole' }, cards.map(cardEl)),
      btns,
      h('div', { class: 'feedback', id: 'fb' }));
    shownAt = performance.now();
  };

  const answer = picked => {
    if (answered) return;
    answered = true;
    const ms = Math.round(performance.now() - shownAt);
    const sc = state.scenarios[q.sid];
    const res = grade(sc, q.hand, picked, ms);
    logAnswer({ id: uid(), t: Date.now(), s: sc.id, h: q.hand, a: picked, c: res.correct.join('|'), ok: res.ok, ms });
    session.record(q, res, picked, ms);
    save({ quiet: true });
    progress();
    body.querySelectorAll('.act').forEach(b => {
      const a = b.dataset.a;
      if (res.correct.includes(a)) b.classList.add('right');
      else if (a === picked) b.classList.add('wrong');
      else b.classList.add('dim');
    });
    const fb = body.querySelector('#fb');
    const label = res.correct.map(a => ACTIONS[a].label).join(' or ');
    const it = state.items[itemKey(sc.id, q.hand)];
    fb.append(
      h('div', { class: 'verdict ' + (res.ok ? 'ok' : 'bad') },
        res.ok ? `Right: ${label}` : `${q.hand}: ${label}`,
        !res.ok ? h('div', { class: 'leak' }, LEAK_LABEL[res.leak]) : null,
        res.ok && ms > state.settings.slowMs ? h('div', { class: 'leak' }, `Right, but slow (${(ms / 1000).toFixed(1)}s). It will come back sooner.`) : null,
        res.ok && it ? h('div', { class: 'muted small' }, `Level ${it.b} · next review ${nextIn(it)}`) : null));
    const show = state.settings.showRange === 'always' || (state.settings.showRange === 'wrong' && !res.ok);
    if (show) fb.append(h('div', { class: 'mini-range' }, rangeGrid({ range: sc.range, def: sc.def, highlight: q.hand, small: true }), rangeBreakdown(sc)));
    fb.append(h('button', { class: 'btn primary', id: 'next', onclick: ask }, 'Next ', h('kbd', {}, 'Space')));
    if (res.ok && state.settings.autoAdvance && !show) advanceTimer = setTimeout(ask, 700);
  };

  setKeys(e => {
    if (e.target.matches('input, textarea, select')) return;
    if (!q) return;
    const sc = state.scenarios[q.sid];
    if (!answered) {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= sc.actions.length) { e.preventDefault(); return answer(sc.actions[n - 1]); }
      const byKey = sc.actions.find(a => ACTIONS[a].key === e.key.toLowerCase());
      if (byKey) { e.preventDefault(); return answer(byKey); }
    } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); ask(); }
  });

  const finish = () => {
    clearTimeout(advanceTimer);
    setKeys(null);
    renderSummary(session, cfg);
  };

  ask();
}

function nextIn(it) {
  const d = Math.round((it.due - Date.now()) / 86400000);
  return d <= 0 ? 'this session' : d === 1 ? 'tomorrow' : `in ${d} days`;
}

function renderSummary(session, cfg) {
  const r = session.results;
  const ok = r.filter(x => x.ok).length;
  const missed = r.filter(x => !x.ok);
  const leaks = {};
  for (const m of missed) leaks[m.leak] = (leaks[m.leak] || 0) + 1;
  const avg = r.length ? r.reduce((s, x) => s + x.ms, 0) / r.length / 1000 : 0;
  const uniqMissed = [...new Map(missed.map(m => [itemKey(m.sid, m.hand), m])).values()];
  root.replaceChildren(
    h('section', { class: 'card-box col' },
      h('h2', {}, 'Session done'),
      h('div', { class: 'stat-row' }, tile('Hands', r.length, ''), tile('Right', `${pct(ok, r.length)}%`, ''), tile('Avg time', `${avg.toFixed(1)}s`, '')),
      Object.keys(leaks).length ? h('div', { class: 'col' }, h('h3', {}, 'Mistake types'),
        Object.entries(leaks).sort((a, b) => b[1] - a[1]).map(([k, n]) => h('div', { class: 'row between' }, h('span', {}, LEAK_LABEL[k]), h('b', {}, n)))) : null,
      uniqMissed.length ? h('div', { class: 'col' }, h('h3', {}, 'Hands you missed'),
        h('div', { class: 'missed' }, uniqMissed.map(m => h('div', { class: 'missed-row' },
          h('b', {}, m.hand), h('span', { class: 'muted' }, state.scenarios[m.sid]?.name),
          h('span', {}, 'you: ', ACTIONS[m.picked].label, ' → ', m.correct.map(a => ACTIONS[a].label).join('/')))))) : h('p', {}, 'No misses. Nice.'),
      h('div', { class: 'row wrap' },
        uniqMissed.length ? h('button', { class: 'btn primary', onclick: () => startDrill({ sids: cfg.sids, mode: 'review', length: 0, focus: uniqMissed.map(m => ({ sid: m.sid, hand: m.hand })) }) }, 'Drill my misses') : null,
        h('button', { class: 'btn', onclick: () => startDrill(cfg) }, 'Another session'),
        h('button', { class: 'btn', onclick: renderHome }, 'Done'))));
}

// ---------- Range recall ----------
function startRecall(sid) {
  setKeys(null);
  const sc = state.scenarios[sid];
  if (!sc) return renderHome();
  const guess = {};
  let brush = sc.actions.find(a => a !== sc.def) || sc.actions[0];
  let checked = false;
  let grid;
  const brushes = h('div', { class: 'brushes' });
  const drawBrushes = () => brushes.replaceChildren(...sc.actions.map(a =>
    h('button', { class: 'brush' + (a === brush ? ' on' : ''), style: { '--c': ACTIONS[a].color }, onclick: () => { brush = a; drawBrushes(); } }, ACTIONS[a].label)));
  drawBrushes();
  let paintTo = null;
  grid = rangeGrid({
    range: guess, def: sc.def,
    paint: (hand, first) => {
      if (checked) return;
      if (first) paintTo = (guess[hand] || sc.def) === brush ? sc.def : brush;
      if (paintTo === sc.def) delete guess[hand]; else guess[hand] = paintTo;
    },
  });
  const result = h('div', { class: 'col' });
  const check = () => {
    if (checked) return;
    checked = true;
    let right = 0, total = 0;
    const wrong = [];
    for (const hand of ALL_HANDS) {
      const ans = answerOf(sc, hand);
      const g = guess[hand] || sc.def;
      total += combos(hand);
      if (ans.includes(g)) right += combos(hand); else wrong.push(hand);
    }
    const score = pct(right, total);
    state.recalls.push({ id: uid(), t: Date.now(), s: sid, score, wrong: wrong.length });
    // Missed hands go straight into your review list.
    for (const hand of wrong) {
      const k = itemKey(sid, hand);
      const it = state.items[k] || { b: 0, n: 0, ok: 0, st: 0 };
      state.items[k] = { ...it, b: 0, st: 0, n: Math.max(it.n, 1), due: Date.now(), last: Date.now() };
    }
    bumpDaily({ rc: 1 });
    save({ quiet: true });
    const wrongSet = new Set(wrong);
    const view = rangeGrid({ range: sc.range, def: sc.def, cellClass: hd => wrongSet.has(hd) ? 'miss' : 'dimmed' });
    result.replaceChildren(
      h('div', { class: 'verdict ' + (score >= 95 ? 'ok' : 'bad') }, `${score}% of combos right · ${wrong.length} hand${wrong.length === 1 ? '' : 's'} wrong`),
      h('p', { class: 'muted' }, 'The real range. Hands you got wrong are outlined; the rest are faded.'),
      view, rangeBreakdown(sc),
      h('div', { class: 'row wrap' },
        wrong.length ? h('button', { class: 'btn primary', onclick: () => startDrill({ sids: [sid], mode: 'review', length: 0, focus: wrong.map(hand => ({ sid, hand })) }) }, 'Drill the hands I missed') : null,
        h('button', { class: 'btn', onclick: () => startRecall(sid) }, 'Try again'),
        h('button', { class: 'btn', onclick: renderHome }, 'Done')));
    result.scrollIntoView({ behavior: 'smooth' });
  };
  root.replaceChildren(
    h('div', { class: 'drill-head' }, h('button', { class: 'btn small', onclick: renderHome }, 'Back'), h('div', { class: 'drill-prog' }, 'Range recall')),
    h('section', { class: 'card-box col' },
      h('div', { class: 'spot' }, h('div', { class: 'spot-name' }, sc.name), h('div', { class: 'spot-desc' }, describe(sc))),
      h('p', { class: 'muted small' }, `Everything starts as ${ACTIONS[sc.def].label}. Pick an action, then tap or drag across the grid. Tapping a painted hand clears it.`),
      brushes, grid,
      h('button', { class: 'btn primary big', onclick: check }, 'Check my range'),
      result));
}
