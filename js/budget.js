// Budget du mois : dépenses saisies à la main, reste à dépenser, répartition par catégorie.

import { esc } from './util.js';
import { loadData, saveData, newId } from './store.js';
import { openForm } from './form.js';

const KEY = 'expenses';
export const CATEGORIES = [
  ['courses', '🛒 Courses'],
  ['carburant', '⛽ Carburant'],
  ['maison', '🏠 Maison'],
  ['transport', '🚗 Voiture / transport'],
  ['sante', '💊 Santé'],
  ['loisirs', '🎉 Loisirs / sorties'],
  ['shopping', '🛍️ Shopping'],
  ['abonnements', '📱 Abonnements'],
  ['autre', '📦 Autre'],
];
const catLabel = id => (CATEGORIES.find(c => c[0] === id) || CATEGORIES.at(-1))[1];

const load = () => loadData(KEY, []);
const save = v => saveData(KEY, v);

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const eur = (v, dec = 2) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })} €`;

// Utilisé par le suivi des pleins.
export function upsertLinkedExpense(linkId, { date, amount, label, category }) {
  const list = load();
  const existing = list.find(e => e.linkId === linkId);
  if (existing) Object.assign(existing, { date, amount, label, category });
  else list.push({ id: newId(), linkId, date, amount, label, category });
  save(list);
}
export function removeLinkedExpense(linkId) {
  save(load().filter(e => e.linkId !== linkId));
}

export function renderBudget(monthlyBudget) {
  const now = new Date();
  const month = monthKey(now);
  const items = load().filter(e => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const spent = items.reduce((a, e) => a + e.amount, 0);
  const monthName = now.toLocaleDateString('fr-FR', { month: 'long' });

  let summary;
  if (monthlyBudget > 0) {
    const left = monthlyBudget - spent;
    const pct = Math.min(100, (spent / monthlyBudget) * 100);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = daysInMonth - now.getDate() + 1;
    // Où devrait-on en être à cette date ?
    const expectedPct = (now.getDate() / daysInMonth) * 100;
    const level = left < 0 ? 'bad' : pct > expectedPct + 10 ? 'mid' : 'ok';
    summary = `
      <div class="bud-top">
        <div>
          <div class="label">Reste en ${esc(monthName)}</div>
          <div class="bud-left ${level}">${eur(left, 0)}</div>
        </div>
        <div class="bud-side">
          ${eur(spent, 0)} / ${eur(monthlyBudget, 0)}<br>
          ${left > 0 ? `soit ${eur(left / daysLeft, 0)} par jour` : 'Budget dépassé'}
        </div>
      </div>
      <div class="bar"><span class="bar-fill ${level}" style="width:${pct}%"></span><span class="bar-mark" style="left:${expectedPct}%"></span></div>`;
  } else {
    summary = `
      <div class="bud-top">
        <div>
          <div class="label">Dépensé en ${esc(monthName)}</div>
          <div class="bud-left">${eur(spent, 0)}</div>
        </div>
        <div class="bud-side"><button class="link-btn" data-bud-set>Fixer un budget</button></div>
      </div>`;
  }

  if (!items.length) return summary + '<p class="empty">Aucune dépense ce mois-ci. Ajoute-en avec le bouton +.</p>';

  const byCat = {};
  for (const e of items) byCat[e.category] = (byCat[e.category] || 0) + e.amount;
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const max = cats[0][1];
  const catsHtml = cats.map(([c, v]) => `
    <div class="cat">
      <span class="cat-name">${esc(catLabel(c))}</span>
      <span class="cat-bar"><span style="width:${(v / max) * 100}%"></span></span>
      <span class="cat-val">${eur(v, 0)}</span>
    </div>`).join('');

  const recent = items.slice(0, 5).map(e => `
    <button class="exp" data-exp="${esc(e.id)}">
      <span>${esc(catLabel(e.category).split(' ')[0])} ${esc(e.label || catLabel(e.category).split(' ').slice(1).join(' '))}</span>
      <span class="exp-amt">${eur(e.amount)}</span>
      <span class="exp-date">${new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}${e.linkId ? ' · plein' : ''}</span>
    </button>`).join('');

  return `${summary}<div class="cats">${catsHtml}</div><div class="day-label">Dernières dépenses</div>${recent}`;
}

async function edit(item) {
  const res = await openForm({
    title: item ? 'Modifier la dépense' : 'Nouvelle dépense',
    allowDelete: Boolean(item),
    fields: [
      { name: 'amount', label: 'Montant (€)', type: 'number', value: item?.amount ?? '', required: true, placeholder: '0,00' },
      { name: 'category', label: 'Catégorie', type: 'select', value: item?.category || 'courses', options: CATEGORIES },
      { name: 'label', label: 'Détail (facultatif)', value: item?.label || '', placeholder: 'Ex. Carrefour' },
      { name: 'date', label: 'Date', type: 'date', value: item?.date || todayIso(), required: true },
    ],
  });
  if (!res) return false;
  let list = load();
  if (res._delete) list = list.filter(e => e.id !== item.id);
  else {
    if (!(res.amount > 0)) return false;
    if (item) list = list.map(e => (e.id === item.id ? { ...e, ...res } : e));
    else list.push({ id: newId(), ...res });
  }
  save(list);
  return true;
}

export function mountBudget(body, addBtn, getBudget, setBudget) {
  const rerender = () => { body.innerHTML = renderBudget(getBudget()); };
  addBtn.addEventListener('click', async () => { if (await edit(null)) rerender(); });
  body.addEventListener('click', async ev => {
    if (ev.target.closest('[data-bud-set]')) {
      const res = await openForm({
        title: 'Budget mensuel',
        fields: [{ name: 'budget', label: 'Montant par mois (€)', type: 'number', value: getBudget() || '', required: true }],
      });
      if (res?.budget >= 0) { setBudget(res.budget); rerender(); }
      return;
    }
    const exp = ev.target.closest('[data-exp]');
    if (exp) {
      const item = load().find(e => e.id === exp.dataset.exp);
      if (item?.linkId) return; // les pleins se modifient depuis le bloc « Pleins »
      if (await edit(item)) rerender();
    }
  });
  rerender();
  return rerender;
}
