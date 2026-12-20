// Ranges tab: list of spots and the range editor.
import { state, save, scenarioList, uid, isTraining } from './store.js';
import { ACTIONS, POSITIONS, SCENARIO_TYPES, describe, autoName, defaultScenarios, starterCalls } from './defaults.js';
import { parseRange, formatRange, ALL_HANDS } from './hands.js';
import { itemKey } from './srs.js';
import { h, rangeGrid, rangeBreakdown, toast, modal } from './ui.js';

let root;
export function mountRanges(el, opts = {}) {
  root = el;
  if (opts.edit) return renderEditor(opts.edit);
  renderList();
}

function renderList() {
  const scs = scenarioList();
  const on = scs.filter(isTraining), off = scs.filter(sc => !isTraining(sc));
  const row = sc => h('button', { class: 'list-row', onclick: () => renderEditor(sc.id) },
    h('div', { class: 'col tight' }, h('b', {}, sc.name), h('span', { class: 'muted small' }, describe(sc))),
    h('span', { class: 'chev' }, '›'));
  root.replaceChildren(
    h('div', { class: 'row between' }, h('h2', {}, 'Your ranges'), h('button', { class: 'btn primary', onclick: newScenario }, '+ New spot')),
    h('p', { class: 'muted' }, 'Tap a spot to edit its range. The drills always quiz you on what is saved here.'),
    ...Object.entries(SCENARIO_TYPES).map(([type, info]) => {
      const group = on.filter(s => s.type === type);
      if (!group.length) return null;
      return h('section', { class: 'card-box col' }, h('h3', {}, info.label), h('div', { class: 'list' }, group.map(row)));
    }),
    off.length ? h('section', { class: 'card-box col off-group' },
      h('h3', {}, 'Not training yet'),
      h('p', { class: 'muted small' }, 'These spots are stored but left out of drills, reviews and stats. When you have learned one, open it and switch on "Include in training".'),
      h('div', { class: 'list' }, off.map(row))) : null);
}

function newScenario() {
  const now = Date.now();
  const sc = { id: 'u_' + uid(), type: 'rfi', hero: 'CO', villain: '', actions: ['raise', 'fold'], def: 'fold', range: {}, desc: '', builtin: false, order: now, updatedAt: now };
  sc.name = autoName(sc);
  renderEditor(sc.id, sc);
}

function renderEditor(id, draftNew) {
  const orig = draftNew || state.scenarios[id];
  if (!orig) return renderList();
  const sc = JSON.parse(JSON.stringify(orig));
  let dirty = !!draftNew;
  let brush = sc.actions.find(a => a !== sc.def) || sc.actions[0];
  let mixWith = null;

  const nameIn = h('input', { value: sc.name, oninput: e => { sc.name = e.target.value; sc.customName = true; dirty = true; } });
  const typeSel = h('select', {}, Object.entries(SCENARIO_TYPES).map(([k, v]) => h('option', { value: k, selected: sc.type === k }, v.label)));
  const heroSel = posSelect(sc.hero);
  const villSel = posSelect(sc.villain, true);
  const descIn = h('input', { value: sc.desc || '', placeholder: 'e.g. 2 limpers, you are on the BTN', oninput: e => { sc.desc = e.target.value; dirty = true; } });
  const villField = h('label', { class: 'field' }, 'Villain', villSel);
  const descField = h('label', { class: 'field' }, 'Situation', descIn);
  const actionsBox = h('div', { class: 'chips' });
  const defSel = h('select', {});
  const brushes = h('div', { class: 'brushes' });
  const breakdown = h('div');
  const textArea = h('div', { class: 'col' });
  let grid;

  const syncForm = () => {
    const t = SCENARIO_TYPES[sc.type];
    villField.style.display = t.needsVillain || sc.type === 'custom' ? '' : 'none';
    descField.style.display = sc.type === 'custom' ? '' : 'none';
    if (!sc.customName) { sc.name = autoName(sc); nameIn.value = sc.name; }
    actionsBox.replaceChildren(...Object.keys(ACTIONS).map(a => h('button', {
      class: 'chip toggle' + (sc.actions.includes(a) ? ' on' : ''),
      onclick: () => {
        if (sc.actions.includes(a)) {
          if (sc.actions.length <= 2) return toast('A spot needs at least two actions');
          sc.actions = sc.actions.filter(x => x !== a);
          for (const [hd, v] of Object.entries(sc.range)) {
            const parts = v.split('|').filter(p => p !== a);
            if (!parts.length || parts.join('|') === sc.def) delete sc.range[hd]; else sc.range[hd] = parts.join('|');
          }
          if (sc.def === a) sc.def = sc.actions.includes('fold') ? 'fold' : sc.actions[sc.actions.length - 1];
        } else sc.actions = Object.keys(ACTIONS).filter(x => x === a || sc.actions.includes(x));
        dirty = true; syncForm(); grid.refresh();
      },
    }, ACTIONS[a].label)));
    defSel.replaceChildren(...sc.actions.map(a => h('option', { value: a, selected: sc.def === a }, ACTIONS[a].label)));
    if (!sc.actions.includes(brush)) brush = sc.actions[0];
    if (mixWith && !sc.actions.includes(mixWith)) mixWith = null;
    drawBrushes();
    drawStats();
  };

  const drawBrushes = () => {
    brushes.replaceChildren(
      ...sc.actions.map(a => h('button', { class: 'brush' + (a === brush ? ' on' : ''), style: { '--c': ACTIONS[a].color }, onclick: () => { brush = a; if (mixWith === a) mixWith = null; drawBrushes(); } }, ACTIONS[a].label)),
      h('label', { class: 'mix' }, 'Mixed with ',
        h('select', { onchange: e => { mixWith = e.target.value || null; drawBrushes(); } },
          h('option', { value: '' }, '—'),
          sc.actions.filter(a => a !== brush).map(a => h('option', { value: a, selected: mixWith === a }, ACTIONS[a].label)))));
  };

  const drawStats = () => {
    breakdown.replaceChildren(rangeBreakdown(sc));
    textArea.replaceChildren(...sc.actions.filter(a => a !== sc.def).map(a => {
      const hands = ALL_HANDS.filter(hd => (sc.range[hd] || sc.def) === a);
      const ta = h('textarea', { rows: 2, spellcheck: 'false' }, formatRange(hands));
      return h('div', { class: 'col tight' },
        h('div', { class: 'row between' }, h('b', {}, ACTIONS[a].label + ' range (text)'),
          h('button', { class: 'link', onclick: () => {
            try {
              const set = parseRange(ta.value);
              for (const hd of ALL_HANDS) if ((sc.range[hd] || sc.def) === a && !set.has(hd)) delete sc.range[hd];
              for (const hd of set) sc.range[hd] = a;
              dirty = true; grid.refresh(); drawStats(); toast('Range updated');
            } catch (err) { toast(err.message, 3500); }
          } }, 'Apply text')),
        ta);
    }));
  };

  let paintTo = null;

  typeSel.onchange = () => {
    sc.type = typeSel.value;
    sc.actions = [...SCENARIO_TYPES[sc.type].actions];
    sc.range = {}; sc.def = 'fold';
    if (!SCENARIO_TYPES[sc.type].needsVillain && sc.type !== 'custom') sc.villain = '';
    dirty = true; syncForm(); rebuildGrid();
  };
  heroSel.onchange = () => { sc.hero = heroSel.value; dirty = true; syncForm(); };
  villSel.onchange = () => { sc.villain = villSel.value; dirty = true; syncForm(); };
  defSel.onchange = () => {
    const old = sc.def; sc.def = defSel.value;
    // Hands that were blank (old default) keep their old action.
    for (const hd of ALL_HANDS) {
      if (!sc.range[hd]) sc.range[hd] = old;
      if (sc.range[hd] === sc.def) delete sc.range[hd];
    }
    dirty = true; rebuildGrid(); drawStats();
  };

  const gridSlot = h('div');
  function rebuildGrid() {
    const paint = (hand, first) => {
      const target = mixWith ? [brush, mixWith].sort((x, y) => sc.actions.indexOf(x) - sc.actions.indexOf(y)).join('|') : brush;
      if (first) paintTo = (sc.range[hand] || sc.def) === target ? sc.def : target;
      if (paintTo === sc.def) delete sc.range[hand]; else sc.range[hand] = paintTo;
      dirty = true;
    };
    grid = rangeGrid({ range: sc.range, def: sc.def, paint, onPaintEnd: drawStats });
    gridSlot.replaceChildren(grid);
  }
  rebuildGrid();

  const saveIt = () => {
    if (sc.type !== 'rfi' && sc.type !== 'custom' && !sc.villain) return toast('Pick the villain position');
    if (sc.hero === sc.villain) return toast('Hero and villain must be different seats');
    // Hands whose answer changed start fresh in spaced repetition.
    const before = state.scenarios[sc.id];
    if (before) {
      let reset = 0;
      for (const hd of ALL_HANDS) {
        if ((before.range[hd] || before.def) !== (sc.range[hd] || sc.def)) {
          if (state.items[itemKey(sc.id, hd)]) { delete state.items[itemKey(sc.id, hd)]; reset++; }
        }
      }
      if (reset) toast(`Saved. ${reset} changed hand${reset > 1 ? 's' : ''} will be re-learned.`);
      else toast('Saved');
    } else toast('Saved');
    sc.updatedAt = Date.now();
    state.scenarios[sc.id] = sc;
    dirty = false;
    save();
    renderList();
  };

  const back = () => {
    if (dirty && !confirm('Leave without saving your changes?')) return;
    renderList();
  };

  const more = () => modal('More', h('div', { class: 'col' },
    h('button', { class: 'btn', onclick: () => { const copy = { ...JSON.parse(JSON.stringify(sc)), id: 'u_' + uid(), builtin: false, name: sc.name + ' (copy)', customName: true, order: Date.now(), updatedAt: Date.now() }; document.querySelector('.modal-back')?.remove(); renderEditor(copy.id, copy); } }, 'Duplicate this spot'),
    sc.builtin ? h('button', { class: 'btn', onclick: () => {
      const d = defaultScenarios().find(x => x.id === sc.id);
      if (d) { sc.range = d.range; sc.def = d.def; sc.actions = d.actions; dirty = true; document.querySelector('.modal-back')?.remove(); syncForm(); rebuildGrid(); drawStats(); toast('Starter range loaded. Save to keep it.'); }
    } }, 'Reset to starter range') : null,
    sc.type === 'vs_open' && starterCalls(sc.id) ? h('button', { class: 'btn', onclick: () => {
      if (!sc.actions.includes('call')) sc.actions = ['3bet', 'call', 'fold'].filter(a => a === 'call' || sc.actions.includes(a));
      for (const hd of starterCalls(sc.id)) if (!sc.range[hd]) sc.range[hd] = 'call';
      dirty = true; document.querySelector('.modal-back')?.remove(); syncForm(); rebuildGrid(); drawStats(); toast('Starter calling range added. Save to keep it.');
    } }, 'Add starter calling range') : null,
    h('button', { class: 'btn', onclick: () => { sc.range = {}; dirty = true; document.querySelector('.modal-back')?.remove(); rebuildGrid(); drawStats(); } }, 'Clear the grid'),
    state.scenarios[sc.id] ? h('button', { class: 'btn danger', onclick: () => {
      if (!confirm(`Delete "${sc.name}"? Its practice history stays in your stats.`)) return;
      state.scenarios[sc.id] = { ...state.scenarios[sc.id], deleted: true, updatedAt: Date.now() };
      save(); document.querySelector('.modal-back')?.remove(); renderList();
    } }, 'Delete spot') : null));

  root.replaceChildren(
    h('div', { class: 'drill-head' }, h('button', { class: 'btn small', onclick: back }, 'Back'), h('div', { class: 'drill-prog' }, draftNew ? 'New spot' : 'Edit range'), h('button', { class: 'btn small', onclick: more }, 'More'), h('button', { class: 'btn small primary', onclick: saveIt }, 'Save')),
    h('section', { class: 'card-box col' },
      h('label', { class: 'field' }, 'Name', nameIn),
      h('div', { class: 'row wrap fields' }, h('label', { class: 'field' }, 'Type', typeSel), h('label', { class: 'field' }, 'Hero', heroSel), villField),
      descField,
      h('div', { class: 'col tight' }, h('span', { class: 'lbl' }, 'Actions'), actionsBox),
      h('label', { class: 'field' }, 'Blank hands mean', defSel),
      h('label', { class: 'switch-row' },
        h('div', {}, h('div', {}, 'Include in training'), h('div', { class: 'muted small' }, 'Off = kept here, but left out of drills, reviews and stats.')),
        h('input', { type: 'checkbox', checked: sc.active !== false, onchange: e => { sc.active = e.target.checked; dirty = true; } }))),
    h('section', { class: 'card-box col' },
      h('p', { class: 'muted small' }, 'Pick an action, then tap or drag across hands. Tap a hand already in that action to clear it. "Mixed with" paints hands where either action is right.'),
      brushes, gridSlot, breakdown),
    h('section', { class: 'card-box col' }, h('h3', {}, 'Edit as text'), h('p', { class: 'muted small' }, 'Format: 22+, A2s+, KTo+, A5s-A3s, 76s'), textArea),
    h('button', { class: 'btn primary big', onclick: saveIt }, 'Save range'));
  syncForm();
}

function posSelect(val, allowNone) {
  return h('select', {}, allowNone ? h('option', { value: '' }, '—') : null, POSITIONS.map(p => h('option', { value: p, selected: p === val }, p)));
}
