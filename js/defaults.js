// Positions, actions and the starter 8-max ranges. Everything here is editable in the app.
import { parseRange } from './hands.js';

// Preflop action order for 8-max.
export const POSITIONS = ['UTG', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

// agg = how aggressive the action is (used to label leaks: too loose / too tight / too passive / too aggressive).
export const ACTIONS = {
  fold: { label: 'Fold', color: '#5b6b82', agg: 0, key: 'f' },
  limp: { label: 'Limp', color: '#c9a227', agg: 1, key: 'l' },
  call: { label: 'Call', color: '#2f9e5b', agg: 1, key: 'c' },
  raise: { label: 'Raise', color: '#d9534f', agg: 2, key: 'r' },
  '3bet': { label: '3-bet', color: '#d9534f', agg: 2, key: 'r' },
  '4bet': { label: '4-bet', color: '#b02a5b', agg: 2, key: 'r' },
  allin: { label: 'All-in', color: '#7a1f1f', agg: 3, key: 'a' },
};

export const SCENARIO_TYPES = {
  rfi: { label: 'Open (first in)', needsVillain: false, actions: ['raise', 'fold'] },
  vs_open: { label: 'Facing an open', needsVillain: true, actions: ['3bet', 'call', 'fold'] },
  vs_3bet: { label: 'Facing a 3-bet', needsVillain: true, actions: ['4bet', 'call', 'fold'] },
  custom: { label: 'Custom spot', needsVillain: false, actions: ['raise', 'call', 'fold'] },
};

export function describe(sc) {
  if (sc.desc && sc.type === 'custom') return sc.desc;
  if (sc.type === 'rfi') return `Folds to you in the ${sc.hero}.`;
  if (sc.type === 'vs_open') return `${sc.villain} opens. Folds to you in the ${sc.hero}.`;
  if (sc.type === 'vs_3bet') return `You open from the ${sc.hero}. ${sc.villain} 3-bets.`;
  return sc.desc || sc.name;
}

export function autoName(sc) {
  if (sc.type === 'rfi') return `${sc.hero} open`;
  if (sc.type === 'vs_open') return `${sc.hero} vs ${sc.villain} open`;
  if (sc.type === 'vs_3bet') return `${sc.hero} open vs ${sc.villain} 3-bet`;
  return sc.name || 'Custom spot';
}

// layers are applied in order; later layers overwrite earlier ones.
function build(layers) {
  const range = {};
  for (const [action, text] of layers) for (const h of parseRange(text)) range[h] = action;
  return range;
}

const RFI = {
  UTG: '55+, A3s+, K8s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, AJo+, KQo',
  MP: '44+, A2s+, K7s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, 65s, ATo+, KJo+',
  LJ: '33+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, ATo+, KTo+, QJo',
  HJ: '22+, A2s+, K5s+, Q7s+, J7s+, T7s+, 97s+, 86s+, 75s+, 64s+, 54s, A9o+, KTo+, QTo+, JTo',
  CO: '22+, A2s+, K3s+, Q5s+, J7s+, T7s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A7o+, A5o, K9o+, Q9o+, J9o+, T9o',
  BTN: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 95s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K7o+, Q8o+, J8o+, T8o+, 97o+, 87o',
  SB: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o',
};

// Your 3-bet range, used in every "facing an open" spot. Everything else is a fold for now.
export const THREE_BET = 'JJ+, AQs+, AKo';

// [hero, opener, starter calling range]. The calling ranges are not trained yet: add one to a spot
// from Ranges > the spot > More > "Add starter calling range" once you have learned it.
const VS_OPEN = [
  ['BB', 'BTN',
    '22+, A2s+, K2s+, Q2s+, J4s+, T5s+, 95s+, 85s+, 74s+, 63s+, 53s+, 42s+, A2o+, K5o+, Q7o+, J7o+, T7o+, 97o+, 87o, 76o'],
  ['BB', 'CO',
    '22+, A2s+, K3s+, Q5s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A7o+, K9o+, Q9o+, J9o+, T9o, 98o'],
  ['BB', 'UTG',
    '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, ATo+, KJo+, QJo'],
  ['BB', 'SB',
    '22+, A2s+, K2s+, Q2s+, J3s+, T5s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K4o+, Q7o+, J7o+, T7o+, 97o+, 87o, 76o'],
  ['SB', 'BTN', ''],
  ['BTN', 'CO',
    '22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, ATo+, KJo+, QJo'],
  ['BTN', 'HJ',
    '22+, A8s+, K9s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, AJo+, KQo'],
  ['CO', 'HJ',
    '55+, ATs+, KTs+, QTs+, JTs, T9s, AQo'],
];

const VS_3BET = [
  ['BTN', 'BB',
    '22+, A2s+, K8s+, Q9s+, J9s+, T8s+, 98s, 87s, 76s, 65s, ATo+, KJo+',
    'QQ+, AKs, AKo, A5s-A4s'],
  ['CO', 'BTN',
    '66+, A9s+, KTs+, QTs+, JTs, T9s, AQo+',
    'QQ+, AKs, AKo, A5s'],
];

// Starter calling range for a "facing an open" spot, as a Set of hands (or null).
export function starterCalls(id) {
  const row = VS_OPEN.find(([hero, villain]) => `vo_${hero}_${villain}` === id);
  if (!row || !row[2]) return null;
  const set = parseRange(row[2]);
  for (const hd of parseRange(THREE_BET)) set.delete(hd);
  return set;
}

export function defaultScenarios() {
  const now = Date.now();
  const out = [];
  let order = 0;
  for (const pos of ['UTG', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB']) {
    out.push({ id: `rfi_${pos}`, type: 'rfi', hero: pos, villain: '', actions: ['raise', 'fold'], def: 'fold', range: build([['raise', RFI[pos]]]) });
  }
  for (const [hero, villain, call] of VS_OPEN) {
    out.push({ id: `vo_${hero}_${villain}`, type: 'vs_open', hero, villain, actions: ['3bet', 'fold'], def: 'fold', range: build([['3bet', THREE_BET]]) });
  }
  for (const [hero, villain, call, four] of VS_3BET) {
    // Not learned yet: stored, but left out of training until switched on.
    out.push({ id: `v3_${hero}_${villain}`, type: 'vs_3bet', hero, villain, actions: ['4bet', 'call', 'fold'], def: 'fold', range: build([['call', call], ['4bet', four]]), active: false });
  }
  return out.map(sc => ({ ...sc, name: autoName(sc), desc: '', builtin: true, order: order++, updatedAt: now }));
}

export const STARTER_PRINCIPLES = [
  { text: '[Raise larger] vs several limpers that [hate to fold].', cue: 'Two or more limpers who never fold. How do you size your iso-raise?', category: 'Preflop', notes: 'Add about 1bb per limper on top of your normal size, more if they are sticky.' },
];
