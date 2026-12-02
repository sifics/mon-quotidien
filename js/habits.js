// Suivi d'habitudes : une case par jour, les 7 derniers jours et la série en cours.

import { esc, startOfDay } from './util.js';
import { loadData, saveData, newId } from './store.js';
import { openForm } from './form.js';

const KEY = 'habits';
const load = () => loadData(KEY, { list: [], log: {} });
const save = v => saveData(KEY, v);

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOffset = n => { const d = startOfDay(); d.setDate(d.getDate() - n); return d; };

const isDone = (log, id, date) => (log[date] || []).includes(id);

function streak(log, id) {
  // Si aujourd'hui n'est pas encore coché, la série d'hier compte toujours.
  let n = 0;
  let i = isDone(log, id, iso(dayOffset(0))) ? 0 : 1;
  while (isDone(log, id, iso(dayOffset(i)))) { n++; i++; }
  return n;
}

export function renderHabits() {
  const { list, log } = load();
  if (!list.length) {
    return '<p class="empty">Ajoute une habitude avec le bouton +.<br><small>Ex. 🏃 Sport, 💧 Boire 1,5 L, 📖 Lire 20 min, 😴 Couché avant minuit</small></p>';
  }
  const days = Array.from({ length: 7 }, (_, i) => dayOffset(6 - i));
  const header = `
    <div class="hb-row hb-head">
      <span></span>
      ${days.map(d => `<span class="hb-day">${d.toLocaleDateString('fr-FR', { weekday: 'narrow' })}</span>`).join('')}
      <span></span>
    </div>`;
  const rows = list.map(h => {
    const s = streak(log, h.id);
    return `
      <div class="hb-row" data-hb="${esc(h.id)}">
        <button class="hb-name" data-hb-edit>${esc(h.emoji || '•')} ${esc(h.name)}</button>
        ${days.map((d, i) => {
          const date = iso(d);
          const on = isDone(log, h.id, date);
          return `<button class="hb-cell ${on ? 'on' : ''} ${i === 6 ? 'today' : ''}" data-hb-date="${date}" aria-pressed="${on}" aria-label="${esc(h.name)} ${esc(d.toLocaleDateString('fr-FR', { weekday: 'long' }))}"></button>`;
        }).join('')}
        <span class="hb-streak">${s >= 2 ? `🔥${s}` : ''}</span>
      </div>`;
  }).join('');
  const today = iso(dayOffset(0));
  const doneToday = list.filter(h => isDone(log, h.id, today)).length;
  return header + rows + `<div class="hb-foot">${doneToday}/${list.length} aujourd'hui</div>`;
}

async function edit(item) {
  const res = await openForm({
    title: item ? 'Modifier l\'habitude' : 'Nouvelle habitude',
    allowDelete: Boolean(item),
    fields: [
      { name: 'emoji', label: 'Emoji', value: item?.emoji || '', placeholder: '🏃' },
      { name: 'name', label: 'Habitude', value: item?.name, required: true, placeholder: 'Ex. Sport' },
    ],
  });
  if (!res) return false;
  const data = load();
  if (res._delete) {
    data.list = data.list.filter(h => h.id !== item.id);
    for (const k of Object.keys(data.log)) data.log[k] = data.log[k].filter(id => id !== item.id);
  } else if (item) {
    data.list = data.list.map(h => (h.id === item.id ? { ...h, ...res } : h));
  } else {
    data.list.push({ id: newId(), ...res });
  }
  save(data);
  return true;
}

function toggle(id, date) {
  const data = load();
  const day = new Set(data.log[date] || []);
  day.has(id) ? day.delete(id) : day.add(id);
  data.log[date] = [...day];
  // Ménage : on garde 400 jours d'historique.
  const cutoff = iso(dayOffset(400));
  for (const k of Object.keys(data.log)) if (k < cutoff || !data.log[k].length) delete data.log[k];
  save(data);
}

export function mountHabits(body, addBtn) {
  const rerender = () => { body.innerHTML = renderHabits(); };
  addBtn.addEventListener('click', async () => { if (await edit(null)) rerender(); });
  body.addEventListener('click', async ev => {
    const row = ev.target.closest('[data-hb]');
    if (!row) return;
    const id = row.dataset.hb;
    const cell = ev.target.closest('[data-hb-date]');
    if (cell) {
      toggle(id, cell.dataset.hbDate);
      if (navigator.vibrate) navigator.vibrate(10);
      return rerender();
    }
    if (ev.target.closest('[data-hb-edit]')) {
      if (await edit(load().list.find(h => h.id === id))) rerender();
    }
  });
  rerender();
  return rerender;
}
