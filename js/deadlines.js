// Échéances et rappels : contrôle technique, assurance, impôts, anniversaires…
// Stockés sur le téléphone. Une échéance peut se répéter (tous les N mois).

import { esc, startOfDay } from './util.js';
import { loadData, saveData, newId } from './store.js';
import { openForm } from './form.js';

const KEY = 'deadlines';
const SHOW = 5;
let expanded = false;

const EXAMPLES = 'Contrôle technique, assurance auto, vidange, impôts, anniversaire de…';

const REPEATS = [
  ['0', 'Une seule fois'],
  ['1', 'Tous les mois'],
  ['3', 'Tous les 3 mois'],
  ['6', 'Tous les 6 mois'],
  ['12', 'Tous les ans'],
  ['24', 'Tous les 2 ans'],
];

const load = () => loadData(KEY, []);
const save = list => saveData(KEY, list);

const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const toIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function addMonths(iso, n) {
  const d = parseDate(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return toIso(d);
}

const daysUntil = iso => Math.round((parseDate(iso) - startOfDay()) / 86400000);

function whenText(days) {
  if (days < -1) return `en retard de ${-days} j`;
  if (days === -1) return 'hier';
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'demain';
  if (days < 60) return `dans ${days} j`;
  const months = Math.round(days / 30.4);
  return `dans ${months} mois`;
}

export function renderDeadlines() {
  const list = load().sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) {
    return `<p class="empty">Ajoute tes échéances avec le bouton +.<br><small>${esc(EXAMPLES)}</small></p>`;
  }
  const visible = expanded ? list : list.slice(0, SHOW);
  const rows = visible.map(it => {
    const days = daysUntil(it.date);
    const level = days < 0 ? 'late' : days <= 7 ? 'soon' : days <= 30 ? 'near' : '';
    const dateTxt = parseDate(it.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined });
    return `
      <div class="dl ${level}" data-dl="${esc(it.id)}">
        <button class="dl-main" data-dl-edit>
          <span class="dl-title">${esc(it.title)}</span>
          <span class="dl-sub">${esc(dateTxt)}${it.repeat > 0 ? ' · 🔁' : ''}</span>
        </button>
        <span class="dl-when">${esc(whenText(days))}</span>
        ${days <= 30 ? `<button class="chip" data-dl-done>${it.repeat > 0 ? 'Fait ✓' : 'OK ✓'}</button>` : ''}
      </div>`;
  }).join('');
  const more = list.length > SHOW
    ? `<button class="link-btn" data-dl-more>${expanded ? 'Voir moins' : `Voir tout (${list.length})`}</button>`
    : '';
  return rows + more;
}

async function edit(item) {
  const res = await openForm({
    title: item ? 'Modifier l\'échéance' : 'Nouvelle échéance',
    allowDelete: Boolean(item),
    fields: [
      { name: 'title', label: 'Quoi ?', value: item?.title, required: true, placeholder: 'Ex. Contrôle technique' },
      { name: 'date', label: 'Date', type: 'date', value: item?.date || toIso(new Date()), required: true },
      { name: 'repeat', label: 'Répétition', type: 'select', value: String(item?.repeat ?? 0), options: REPEATS },
    ],
  });
  if (!res) return false;
  let list = load();
  if (res._delete) {
    list = list.filter(x => x.id !== item.id);
  } else if (item) {
    list = list.map(x => (x.id === item.id ? { ...x, ...res, repeat: Number(res.repeat) } : x));
  } else {
    list.push({ id: newId(), ...res, repeat: Number(res.repeat) });
  }
  save(list);
  return true;
}

// « Fait » : une échéance répétée passe à la prochaine date, sinon elle disparaît.
function markDone(id) {
  const list = load();
  const it = list.find(x => x.id === id);
  if (!it) return '';
  if (it.repeat > 0) {
    let next = it.date;
    do { next = addMonths(next, it.repeat); } while (daysUntil(next) < 0);
    it.date = next;
    save(list);
    return `Prochaine fois : ${parseDate(next).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  }
  save(list.filter(x => x.id !== id));
  return `« ${it.title} » retirée`;
}

export function mountDeadlines(body, addBtn, toast) {
  const rerender = () => { body.innerHTML = renderDeadlines(); };
  addBtn.addEventListener('click', async () => { if (await edit(null)) rerender(); });
  body.addEventListener('click', async ev => {
    if (ev.target.closest('[data-dl-more]')) { expanded = !expanded; return rerender(); }
    const row = ev.target.closest('[data-dl]');
    if (!row) return;
    const id = row.dataset.dl;
    if (ev.target.closest('[data-dl-done]')) { toast(markDone(id)); return rerender(); }
    if (ev.target.closest('[data-dl-edit]')) {
      if (await edit(load().find(x => x.id === id))) rerender();
    }
  });
  rerender();
  return rerender;
}

// Pour le résumé en haut : échéances dans les 7 jours ou en retard.
export function urgentDeadlines() {
  return load().filter(x => daysUntil(x.date) <= 7).length;
}
