// Hand classes, the 13x13 grid, and range-text parsing/formatting.
export const RANKS = 'AKQJT98765432'.split('');
const RI = Object.fromEntries(RANKS.map((r, i) => [r, i]));

// Grid cell (row, col): row==col pair, row<col suited, row>col offsuit.
export function handAt(row, col) {
  if (row === col) return RANKS[row] + RANKS[col];
  if (row < col) return RANKS[row] + RANKS[col] + 's';
  return RANKS[col] + RANKS[row] + 'o';
}

export const GRID = RANKS.map((_, r) => RANKS.map((_, c) => handAt(r, c)));
export const ALL_HANDS = GRID.flat();

export function cellOf(hand) {
  const a = RI[hand[0]], b = RI[hand[1]];
  if (hand.length === 2) return [a, a];
  return hand[2] === 's' ? [a, b] : [b, a];
}

export function combos(hand) {
  if (hand.length === 2) return 6;
  return hand[2] === 's' ? 4 : 12;
}
export const TOTAL_COMBOS = 1326;

// Neighbours in the grid (4-way). Used to find "borderline" hands.
export function neighbours(hand) {
  const [r, c] = cellOf(hand);
  const out = [];
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < 13 && nc >= 0 && nc < 13) out.push(GRID[nr][nc]);
  }
  return out;
}

function pairsBetween(hi, lo) { // hi, lo rank chars, hi stronger
  const out = [];
  for (let i = RI[hi]; i <= RI[lo]; i++) out.push(RANKS[i] + RANKS[i]);
  return out;
}
function kickersBetween(high, kHi, kLo, suf) {
  const out = [];
  for (let i = RI[kHi]; i <= RI[kLo]; i++) {
    if (i <= RI[high]) continue;
    for (const s of suf) out.push(high + RANKS[i] + s);
  }
  return out;
}

// Parses text such as "22+, A2s+, KTo+, A5s-A3s, 76s, QJ" into a Set of hands.
// Throws an Error naming the bad token.
export function parseRange(text) {
  const set = new Set();
  const tokens = String(text).toUpperCase().replace(/[;\n]/g, ',').split(',').map(t => t.trim()).filter(Boolean);
  for (const raw of tokens) {
    const tok = raw.replace(/S/g, 's').replace(/O/g, 'o');
    let m;
    if ((m = tok.match(/^([AKQJT2-9])\1\+$/))) { pairsBetween('A', m[1]).forEach(h => set.add(h)); continue; }
    if ((m = tok.match(/^([AKQJT2-9])\1-([AKQJT2-9])\2$/))) {
      const [a, b] = RI[m[1]] <= RI[m[2]] ? [m[1], m[2]] : [m[2], m[1]];
      pairsBetween(a, b).forEach(h => set.add(h)); continue;
    }
    if ((m = tok.match(/^([AKQJT2-9])\1$/))) { set.add(m[1] + m[1]); continue; }
    if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)\+$/))) {
      const [hi, lo] = order(m[1], m[2], raw);
      const top = RANKS[RI[hi] + 1];
      kickersBetween(hi, top, lo, m[3] ? [m[3]] : ['s', 'o']).forEach(h => set.add(h)); continue;
    }
    if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)-([AKQJT2-9])([AKQJT2-9])([so]?)$/))) {
      if (m[1] !== m[4]) throw new Error(`Range "${raw}" must keep the same top card`);
      const [k1, k2] = RI[m[2]] <= RI[m[5]] ? [m[2], m[5]] : [m[5], m[2]];
      kickersBetween(m[1], k1, k2, m[3] ? [m[3]] : ['s', 'o']).forEach(h => set.add(h)); continue;
    }
    if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)$/))) {
      const [hi, lo] = order(m[1], m[2], raw);
      for (const s of m[3] ? [m[3]] : ['s', 'o']) set.add(hi + lo + s);
      continue;
    }
    throw new Error(`Couldn't read "${raw}"`);
  }
  return set;
}
function order(a, b, raw) {
  if (a === b) throw new Error(`Couldn't read "${raw}"`);
  return RI[a] < RI[b] ? [a, b] : [b, a];
}

// Formats a set of hands back into compact range text.
export function formatRange(hands) {
  const set = hands instanceof Set ? hands : new Set(hands);
  const parts = [];
  // pairs
  let run = [];
  const flushPairs = () => {
    if (!run.length) return;
    const hi = run[0], lo = run[run.length - 1];
    if (hi === 0 && run.length > 1) parts.push(RANKS[lo] + RANKS[lo] + '+');
    else if (run.length === 1) parts.push(RANKS[hi] + RANKS[hi]);
    else parts.push(`${RANKS[hi]}${RANKS[hi]}-${RANKS[lo]}${RANKS[lo]}`);
    run = [];
  };
  for (let i = 0; i < 13; i++) {
    if (set.has(RANKS[i] + RANKS[i])) run.push(i); else flushPairs();
  }
  flushPairs();
  for (const suf of ['s', 'o']) {
    for (let h = 0; h < 12; h++) {
      let r = [];
      const flush = () => {
        if (!r.length) return;
        const H = RANKS[h], a = r[0], b = r[r.length - 1];
        if (a === h + 1 && r.length > 1) parts.push(`${H}${RANKS[b]}${suf}+`);
        else if (r.length === 1) parts.push(`${H}${RANKS[a]}${suf}`);
        else parts.push(`${H}${RANKS[a]}${suf}-${H}${RANKS[b]}${suf}`);
        r = [];
      };
      for (let k = h + 1; k < 13; k++) {
        if (set.has(RANKS[h] + RANKS[k] + suf)) r.push(k); else flush();
      }
      flush();
    }
  }
  return parts.join(', ');
}

// Concrete cards for a hand class, with random suits that fit it.
const SUITS = ['s', 'h', 'd', 'c'];
export function dealCards(hand) {
  const pick = () => SUITS[Math.floor(Math.random() * 4)];
  const s1 = pick();
  let s2 = s1;
  if (hand.length === 2 || hand[2] === 'o') while (s2 === s1) s2 = pick();
  return [{ r: hand[0], s: s1 }, { r: hand[1], s: s2 }];
}
