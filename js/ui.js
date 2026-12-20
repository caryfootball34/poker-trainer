// Small DOM helpers and shared pieces: range grid, cards, table picture.
import { GRID, combos, TOTAL_COMBOS } from './hands.js';
import { ACTIONS, POSITIONS } from './defaults.js';
import { state } from './store.js';

// Let replaceChildren/append skip empty slots (null/false) and flatten lists, like h() does.
for (const name of ['replaceChildren', 'append']) {
  const orig = Element.prototype[name];
  Element.prototype[name] = function (...kids) {
    return orig.apply(this, kids.flat(Infinity).filter(k => k != null && k !== false));
  };
}

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, pv] of Object.entries(v)) {
      if (p.startsWith('--')) el.style.setProperty(p, pv); else el.style[p] = pv;
    }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

export function toast(msg, ms = 2200) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

export function cellFill(value) {
  if (!value) return ACTIONS.fold.color;
  const parts = value.split('|');
  if (parts.length === 1) return ACTIONS[parts[0]]?.color || '#444';
  const [a, b] = parts.map(p => ACTIONS[p]?.color || '#444');
  return `linear-gradient(135deg, ${a} 50%, ${b} 50%)`;
}

// The 13x13 range grid. opts: { range, def, paint(hand) on drag, highlight, cellClass(hand), cellTitle(hand) }
export function rangeGrid(opts) {
  const grid = h('div', { class: 'grid' + (opts.paint ? ' paintable' : '') + (opts.small ? ' small' : '') });
  const cells = {};
  for (const row of GRID) for (const hand of row) {
    const c = h('div', { class: 'cell', 'data-hand': hand }, h('span', {}, hand));
    cells[hand] = c;
    grid.append(c);
  }
  const refresh = () => {
    for (const [hand, c] of Object.entries(cells)) {
      const v = opts.range[hand] || opts.def || 'fold';
      c.style.background = opts.fill ? opts.fill(hand, v) : cellFill(v);
      c.className = 'cell' + (opts.highlight === hand ? ' hl' : '') + (opts.cellClass ? ' ' + (opts.cellClass(hand) || '') : '');
      if (opts.cellTitle) c.title = opts.cellTitle(hand);
    }
  };
  refresh();
  if (opts.paint) {
    let down = false;
    const handAtPoint = e => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      return el?.closest?.('.cell')?.dataset.hand;
    };
    let last = null;
    grid.addEventListener('pointerdown', e => {
      down = true; last = null;
      grid.setPointerCapture?.(e.pointerId);
      const hd = handAtPoint(e);
      if (hd) { opts.paint(hd, true); last = hd; refresh(); }
      e.preventDefault();
    });
    grid.addEventListener('pointermove', e => {
      if (!down) return;
      const hd = handAtPoint(e);
      if (hd && hd !== last) { opts.paint(hd, false); last = hd; refresh(); }
    });
    const up = () => { if (down) { down = false; opts.onPaintEnd?.(); } };
    grid.addEventListener('pointerup', up);
    grid.addEventListener('pointercancel', up);
  }
  grid.refresh = refresh;
  return grid;
}

export function rangeBreakdown(sc) {
  const counts = {};
  for (const a of sc.actions) counts[a] = 0;
  for (const row of GRID) for (const hand of row) {
    const parts = (sc.range[hand] || sc.def).split('|');
    for (const p of parts) counts[p] = (counts[p] || 0) + combos(hand) / parts.length;
  }
  return h('div', { class: 'breakdown' }, sc.actions.map(a =>
    h('span', { class: 'chip' }, h('i', { class: 'dot', style: { background: ACTIONS[a].color } }), `${ACTIONS[a].label} ${((100 * counts[a]) / TOTAL_COMBOS).toFixed(1)}%`)));
}

const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
export function cardEl(card) {
  const four = state.settings.fourColor;
  const cls = four ? `suit-${card.s}` : (card.s === 'h' || card.s === 'd' ? 'suit-h' : 'suit-s');
  const rank = card.r === 'T' ? '10' : card.r;
  return h('div', { class: `card ${cls}` }, h('div', { class: 'rank' }, rank), h('div', { class: 'suit' }, SUIT[card.s]));
}

// Seats around the table, hero at the bottom. Clockwise from BTN.
const SEAT_ORDER = ['BTN', 'SB', 'BB', 'UTG', 'MP', 'LJ', 'HJ', 'CO'];
export function tablePic(sc) {
  const W = 320, H = 170, cx = W / 2, cy = H / 2, rx = 130, ry = 62;
  const heroIdx = SEAT_ORDER.indexOf(sc.hero);
  const act = POSITIONS;
  const heroAct = act.indexOf(sc.hero);
  const villAct = act.indexOf(sc.villain);
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="table-pic" aria-hidden="true">
    <ellipse cx="${cx}" cy="${cy}" rx="${rx - 18}" ry="${ry - 12}" fill="#1d5a3c" stroke="#3b2a1a" stroke-width="7"/>`;
  SEAT_ORDER.forEach((pos, i) => {
    const k = heroIdx >= 0 ? (i - heroIdx + 8) % 8 : i;
    const ang = Math.PI / 2 + (k * 2 * Math.PI) / 8;
    const x = cx + rx * Math.cos(ang), y = cy + ry * Math.sin(ang) * 1.05;
    const pa = act.indexOf(pos);
    let label = '', cls = 'seat';
    if (pos === sc.hero) cls += ' hero';
    else if (pos === sc.villain) { cls += ' villain'; label = sc.type === 'vs_3bet' ? '3-bet' : 'Raise'; }
    else if (sc.type === 'rfi' && pa < heroAct) cls += ' folded';
    else if (sc.type === 'vs_open' && pa < heroAct && pa !== villAct) cls += ' folded';
    else if (sc.type === 'vs_3bet' && pa !== villAct && pa !== heroAct) cls += ' folded';
    if (!label && pos === 'SB' && !cls.includes('folded') && pos !== sc.hero) label = '0.5';
    if (!label && pos === 'BB' && pos !== sc.hero) label = '1';
    if (sc.type === 'vs_3bet' && pos === sc.hero) label = 'Open';
    svg += `<g class="${cls}"><rect x="${x - 22}" y="${y - 11}" width="44" height="22" rx="11"/><text x="${x}" y="${y + 4}">${pos}</text>`;
    if (label) {
      const lx = cx + (x - cx) * 0.62, ly = cy + (y - cy) * 0.55;
      svg += `<text class="bet" x="${lx}" y="${ly + 4}">${label}</text>`;
    }
    if (pos === 'BTN') {
      const bx = cx + (x - cx) * 0.62 + 26, by = cy + (y - cy) * 0.55;
      svg += `<circle cx="${bx}" cy="${by}" r="7" fill="#fff"/><text x="${bx}" y="${by + 3}" class="dbtn">D</text>`;
    }
    svg += '</g>';
  });
  svg += '</svg>';
  const wrap = h('div', { class: 'table-wrap' });
  wrap.innerHTML = svg;
  return wrap;
}

export function modal(title, body, actions = []) {
  const close = () => back.remove();
  const back = h('div', { class: 'modal-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'modal' },
      h('div', { class: 'modal-head' }, h('h3', {}, title), h('button', { class: 'icon-btn', onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'modal-body' }, body),
      actions.length ? h('div', { class: 'modal-foot' }, actions.map(a => h('button', { class: a.class || 'btn', onclick: () => { if (a.onClick?.() !== false) close(); } }, a.label))) : null));
  document.body.append(back);
  return close;
}

export function sparkSvg(points, { w = 600, h: H = 170, max = 100 } = {}) {
  // points: [{label, value (0-100 or null), n}]
  if (!points.length) return '';
  const pad = 30, iw = w - pad - 6, ih = H - 26;
  const step = iw / Math.max(1, points.length - 1);
  const maxN = Math.max(1, ...points.map(p => p.n || 0));
  let bars = '', line = '', dots = '';
  points.forEach((p, i) => {
    const x = pad + i * step;
    const bh = ((p.n || 0) / maxN) * (ih * 0.35);
    bars += `<rect x="${x - Math.max(2, step * 0.3)}" y="${8 + ih - bh}" width="${Math.max(4, step * 0.6)}" height="${bh}" class="vol"/>`;
    if (p.value != null) {
      const y = 8 + ih - (p.value / max) * ih;
      line += (line ? 'L' : 'M') + `${x},${y}`;
      dots += `<circle cx="${x}" cy="${y}" r="2.5" class="pt"><title>${p.label}: ${p.value}% of ${p.n}</title></circle>`;
    }
  });
  const grid = [0, 50, 100].map(v => {
    const y = 8 + ih - (v / max) * ih;
    return `<line x1="${pad}" x2="${w - 4}" y1="${y}" y2="${y}" class="gl"/><text x="2" y="${y + 3}" class="ax">${v}</text>`;
  }).join('');
  const first = points[0].label.slice(5), lastL = points[points.length - 1].label.slice(5);
  return `<svg viewBox="0 0 ${w} ${H}" class="spark">${grid}${bars}<path d="${line}" class="ln"/>${dots}
    <text x="${pad}" y="${H - 3}" class="ax">${first}</text><text x="${w - 4}" y="${H - 3}" class="ax" text-anchor="end">${lastL}</text></svg>`;
}
