// Spaced repetition: which hand to ask next, and when to see a principle again.
import { state } from './store.js';
import { ALL_HANDS, neighbours, combos } from './hands.js';
import { ACTIONS } from './defaults.js';

const DAY = 86400000;
// Level -> days until the hand comes back. Level 0 = still learning (comes back in this session).
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60];
export const MAX_LEVEL = INTERVALS.length - 1;

export const itemKey = (sid, hand) => `${sid}|${hand}`;

export function answerOf(sc, hand) {
  return (sc.range[hand] || sc.def || 'fold').split('|');
}

export function isBorder(sc, hand) {
  const mine = sc.range[hand] || sc.def;
  if (mine.includes('|')) return true;
  return neighbours(hand).some(n => (sc.range[n] || sc.def) !== mine);
}

export function grade(sc, hand, picked, ms) {
  const correct = answerOf(sc, hand);
  const ok = correct.includes(picked);
  const k = itemKey(sc.id, hand);
  const it = state.items[k] || { b: 0, n: 0, ok: 0, st: 0, due: 0, last: 0 };
  it.n++;
  it.last = Date.now();
  if (ok) {
    it.ok++;
    it.st++;
    const slow = ms > state.settings.slowMs;
    it.b = slow ? Math.max(it.b, 1) : Math.min(it.b + 1, MAX_LEVEL);
  } else {
    it.st = 0;
    it.b = 0;
  }
  it.due = it.last + INTERVALS[it.b] * DAY;
  state.items[k] = it;
  return { ok, correct, leak: ok ? null : leakOf(picked, correct) };
}

// Names the mistake: did you play too many hands, too few, too passively or too aggressively?
export function leakOf(picked, correct) {
  const c = correct[0];
  if (c === 'fold') return 'loose';
  if (picked === 'fold') return 'tight';
  return ACTIONS[picked].agg > ACTIONS[c].agg ? 'aggressive' : 'passive';
}
export const LEAK_LABEL = {
  loose: 'Too loose (played a fold)',
  tight: 'Too tight (folded a playable hand)',
  aggressive: 'Too aggressive (raised a call)',
  passive: 'Too passive (called a raise)',
};

export function dueItems(sids, now = Date.now()) {
  const allowed = new Set(sids);
  const out = [];
  for (const [k, it] of Object.entries(state.items)) {
    const [sid, hand] = k.split('|');
    if (!allowed.has(sid) || !state.scenarios[sid] || state.scenarios[sid].deleted) continue;
    if (it.n > 0 && it.due <= now) out.push({ sid, hand, it });
  }
  return out.sort((a, b) => a.it.b - b.it.b || a.it.due - b.it.due);
}

function weighted(list) {
  const total = list.reduce((s, x) => s + x.w, 0);
  let r = Math.random() * total;
  for (const x of list) { if ((r -= x.w) <= 0) return x; }
  return list[list.length - 1];
}

// A drill session. mode: smart | borderline | random | review
export class Session {
  constructor({ sids, mode = 'smart', length = 25, focus = null }) {
    this.sids = sids.filter(id => state.scenarios[id] && !state.scenarios[id].deleted);
    this.mode = mode;
    this.length = length;
    this.focus = focus; // list of {sid, hand} to work through first
    this.count = 0;
    this.results = [];
    this.relearn = []; // missed hands: { sid, hand, at } -> ask again a few hands later
    this.recent = [];
    this.reviewQueue = mode === 'review' || mode === 'smart' ? dueItems(this.sids) : [];
    if (focus) this.reviewQueue = focus.slice();
  }
  get done() { return this.length > 0 && this.count >= this.length; }
  get reviewsLeft() { return this.reviewQueue.length; }

  next() {
    const pick = this.pick();
    if (pick) {
      this.recent.push(itemKey(pick.sid, pick.hand));
      if (this.recent.length > 12) this.recent.shift();
    }
    return pick;
  }

  pick() {
    // 1. Hands you just missed come back after 3-5 other hands.
    const ready = this.relearn.findIndex(r => this.count >= r.at);
    if (ready >= 0) return this.relearn.splice(ready, 1)[0];
    // 2. Hands due for review.
    const takeReview = this.mode === 'review' || this.focus ? true : Math.random() < 0.6;
    while (takeReview && this.reviewQueue.length) {
      const r = this.reviewQueue.shift();
      if (!this.recent.includes(itemKey(r.sid, r.hand))) return { sid: r.sid, hand: r.hand, review: true };
    }
    if (this.mode === 'review' || this.focus) {
      if (this.relearn.length) return this.relearn.shift();
      return null; // nothing left to review
    }
    // 3. New practice, weighted toward the hands that are easy to get wrong.
    if (!this.sids.length) return null;
    const sid = this.pickScenario();
    const sc = state.scenarios[sid];
    const cands = [];
    for (const hand of ALL_HANDS) {
      const k = itemKey(sid, hand);
      if (this.recent.includes(k)) continue;
      const it = state.items[k];
      let w;
      if (this.mode === 'random') w = combos(hand);
      else {
        const border = isBorder(sc, hand);
        if (this.mode === 'borderline' && !border) continue;
        w = border ? 6 : 1;
        if (!it) w *= 1.5;
        else if (it.b >= 3) w *= 0.25;
        else if (it.n && it.ok / it.n < 0.7) w *= 2;
      }
      cands.push({ sid, hand, w });
    }
    return cands.length ? weighted(cands) : null;
  }

  // Scenarios you're weaker in come up more often.
  pickScenario() {
    if (this.sids.length === 1) return this.sids[0];
    const list = this.sids.map(sid => {
      const recent = state.log.filter(e => e.s === sid).slice(-60);
      const acc = recent.length >= 10 ? recent.filter(e => e.ok).length / recent.length : 0.8;
      return { sid, w: 0.4 + (1 - acc) * 3 };
    });
    return weighted(list).sid;
  }

  record(q, res, picked, ms) {
    this.count++;
    this.results.push({ ...q, picked, ok: res.ok, correct: res.correct, leak: res.leak, ms });
    if (!res.ok) this.relearn.push({ sid: q.sid, hand: q.hand, at: this.count + 3 + Math.floor(Math.random() * 3), relearn: true });
  }
}

// Principles: a simple SM-2 style schedule rated Again / Hard / Good / Easy.
export function ratePrinciple(p, rating) {
  const s = p.srs || { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0 };
  const now = Date.now();
  if (rating === 'again') {
    s.lapses++; s.reps = 0; s.interval = 0; s.ease = Math.max(1.3, s.ease - 0.2);
    s.due = now + 10 * 60000;
  } else {
    if (rating === 'hard') { s.interval = Math.max(1, s.interval * 1.2); s.ease = Math.max(1.3, s.ease - 0.15); }
    else if (rating === 'good') s.interval = s.reps === 0 ? 1 : s.reps === 1 ? 3 : s.interval * s.ease;
    else { s.interval = s.reps === 0 ? 3 : Math.max(4, s.interval * s.ease * 1.3); s.ease += 0.15; }
    s.reps++;
    s.due = now + s.interval * DAY;
  }
  s.last = now;
  p.srs = s;
  p.updatedAt = now;
}

export function principlesDue(now = Date.now()) {
  return Object.values(state.principles).filter(p => !p.deleted && (!p.srs || p.srs.due <= now));
}
