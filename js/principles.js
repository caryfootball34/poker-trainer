// Principles tab: write down rules you're learning and review them on a spaced schedule.
import { state, save, principleList, uid, bumpDaily } from './store.js';
import { ratePrinciple, principlesDue } from './srs.js';
import { h, esc, toast, modal } from './ui.js';

let root;
let filter = { q: '', cat: '' };

export function mountPrinciples(el, opts = {}) {
  root = el;
  if (opts.practice) return practice();
  renderList();
}

const cloze = (text, hide) => esc(text).replace(/\[([^\]]+)\]/g, (_, w) => hide ? `<span class="blank">${'_'.repeat(Math.max(4, w.length))}</span>` : `<mark>${w}</mark>`);
const plain = text => text.replace(/\[([^\]]+)\]/g, '$1');

function categories() {
  return [...new Set(principleList().map(p => p.category).filter(Boolean))].sort();
}

function renderList() {
  const due = principlesDue().length;
  const list = h('div', { class: 'col' });
  const draw = () => {
    const q = filter.q.toLowerCase();
    const items = principleList().filter(p =>
      (!filter.cat || p.category === filter.cat) &&
      (!q || [p.text, p.cue, p.notes, p.category].join(' ').toLowerCase().includes(q)));
    list.replaceChildren(...(items.length ? items.map(p => h('button', { class: 'principle', onclick: () => edit(p) },
      h('div', { class: 'p-text', html: cloze(p.text, false) }),
      h('div', { class: 'row between small muted' },
        h('span', {}, p.category || 'No category'),
        h('span', {}, p.srs ? (p.srs.due <= Date.now() ? 'due now' : `next in ${Math.ceil((p.srs.due - Date.now()) / 86400000)}d`) : 'new')))) :
      [h('p', { class: 'muted' }, 'No principles here yet.')]));
  };
  const cats = categories();
  root.replaceChildren(
    h('div', { class: 'row between' }, h('h2', {}, 'Principles'), h('button', { class: 'btn primary', onclick: () => edit(null) }, '+ Add')),
    h('div', { class: 'card-box' },
      h('div', {}, h('b', {}, due ? `${due} due for review` : 'Nothing due'), h('div', { class: 'muted small' }, 'You recall each one before seeing it, then rate how well you knew it.')),
      h('button', { class: 'btn' + (due ? ' primary' : ''), onclick: () => practice(!due) }, due ? 'Review' : 'Review all')),
    h('div', { class: 'row wrap' },
      h('input', { type: 'search', placeholder: 'Search', value: filter.q, oninput: e => { filter.q = e.target.value; draw(); }, style: { flex: 1 } }),
      h('select', { onchange: e => { filter.cat = e.target.value; draw(); } },
        h('option', { value: '' }, 'All categories'), cats.map(c => h('option', { value: c, selected: filter.cat === c }, c)))),
    list);
  draw();
}

function edit(p) {
  const isNew = !p;
  const d = p ? { ...p } : { text: '', cue: '', category: '', notes: '' };
  const text = h('textarea', { rows: 3, placeholder: '[Raise larger] vs several limpers that [hate to fold].' }, d.text);
  const cue = h('textarea', { rows: 2, placeholder: 'Optional question, e.g. "Two sticky limpers. How big is your iso-raise?"' }, d.cue || '');
  const cat = h('input', { value: d.category || '', list: 'cat-list', placeholder: 'e.g. Preflop, Exploits, Mindset' });
  const notes = h('textarea', { rows: 3, placeholder: 'Why it works, an example hand, exceptions' }, d.notes || '');
  const body = h('div', { class: 'col' },
    h('label', { class: 'field' }, 'Principle', text),
    h('p', { class: 'muted small' }, 'Put [brackets] around the key words. When you review, they are hidden and you have to recall them.'),
    h('label', { class: 'field' }, 'Question to prompt you (optional)', cue),
    h('label', { class: 'field' }, 'Category', cat, h('datalist', { id: 'cat-list' }, categories().map(c => h('option', { value: c })))),
    h('label', { class: 'field' }, 'Notes', notes));
  const actions = [];
  if (!isNew) actions.push({ label: 'Delete', class: 'btn danger', onClick: () => {
    if (!confirm('Delete this principle?')) return false;
    state.principles[p.id] = { ...p, deleted: true, updatedAt: Date.now() };
    save(); renderList();
  } });
  actions.push({ label: 'Save', class: 'btn primary', onClick: () => {
    if (!text.value.trim()) { toast('Write the principle first'); return false; }
    const now = Date.now();
    const id = p?.id || uid();
    state.principles[id] = { ...(p || { createdAt: now, srs: null }), id, text: text.value.trim(), cue: cue.value.trim(), category: cat.value.trim(), notes: notes.value.trim(), updatedAt: now };
    save(); renderList(); toast('Saved');
  } });
  modal(isNew ? 'New principle' : 'Edit principle', body, actions);
  setTimeout(() => text.focus(), 50);
}

function practice(all = false) {
  let queue = (all ? principleList() : principlesDue()).sort(() => Math.random() - 0.5);
  if (!queue.length) { toast('Nothing to review'); return renderList(); }
  let done = 0;
  const total = queue.length;
  const show = () => {
    const p = queue.shift();
    if (!p) {
      root.replaceChildren(h('section', { class: 'card-box col' }, h('h2', {}, 'Review done'), h('p', {}, `You reviewed ${done} principle${done === 1 ? '' : 's'}.`),
        h('button', { class: 'btn primary', onclick: renderList }, 'Back to principles')));
      return;
    }
    const hasCloze = /\[[^\]]+\]/.test(p.text);
    const front = p.cue
      ? h('div', { class: 'flash-q' }, p.cue)
      : hasCloze ? h('div', { class: 'flash-q', html: cloze(p.text, true) })
        : h('div', { class: 'col' }, h('div', { class: 'muted small' }, 'Say how you would apply this in a real hand, then reveal your notes.'), h('div', { class: 'flash-q' }, plain(p.text)));
    const back = h('div', { class: 'flash-a col', style: { display: 'none' } },
      h('div', { class: 'p-text', html: cloze(p.text, false) }),
      p.notes ? h('div', { class: 'muted' }, p.notes) : null,
      h('div', { class: 'rate' }, [['again', 'Again', '<10m'], ['hard', 'Hard', ''], ['good', 'Good', ''], ['easy', 'Easy', '']].map(([k, l, s]) =>
        h('button', { class: `btn rate-${k}`, onclick: () => {
          ratePrinciple(state.principles[p.id], k);
          bumpDaily({ pr: 1 });
          if (k === 'again') queue.push(state.principles[p.id]);
          else done++;
          save({ quiet: true });
          show();
        } }, l, s ? h('small', {}, s) : null))));
    const reveal = h('button', { class: 'btn primary big', onclick: () => { back.style.display = ''; reveal.remove(); } }, 'Show answer');
    root.replaceChildren(
      h('div', { class: 'drill-head' }, h('button', { class: 'btn small', onclick: renderList }, 'End'), h('div', { class: 'drill-prog' }, `${done} / ${total}`)),
      h('section', { class: 'card-box col flash' }, h('div', { class: 'muted small' }, p.category || 'Principle'), front, reveal, back));
  };
  show();
}
