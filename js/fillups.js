// Suivi des pleins : consommation, prix moyen, coût du mois.
// On suppose que chaque saisie est un plein complet (réservoir rempli) : c'est ce qui rend la consommation exacte.

import { esc } from './util.js';
import { loadData, saveData, newId } from './store.js';
import { openForm } from './form.js';
import { upsertLinkedExpense, removeLinkedExpense, eur } from './budget.js';

const KEY = 'fillups';
const load = () => loadData(KEY, []).sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
const save = v => saveData(KEY, v);
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = (v, dec = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });

// Consommation de chaque plein = litres mis / km parcourus depuis le plein précédent.
function withStats(list) {
  return list.map((f, i) => {
    const prev = list[i - 1];
    const dist = prev && f.km > prev.km ? f.km - prev.km : null;
    return { ...f, dist, conso: dist ? (f.liters / dist) * 100 : null, ppl: f.total / f.liters };
  });
}

export function renderFillups(fuelLabel) {
  const list = withStats(load());
  if (!list.length) {
    return `<p class="empty">Note chaque plein (kilométrage, litres, prix) pour connaître ta consommation et ce que te coûte ta voiture.</p>`;
  }
  const last = list.at(-1);
  const withConso = list.filter(f => f.conso);
  const totalDist = withConso.reduce((a, f) => a + f.dist, 0);
  const avgConso = totalDist ? withConso.reduce((a, f) => a + f.liters, 0) / totalDist * 100 : null;
  const costPerKm = totalDist ? withConso.reduce((a, f) => a + f.total, 0) / totalDist : null;

  const month = todayIso().slice(0, 7);
  const monthCost = list.filter(f => f.date.startsWith(month)).reduce((a, f) => a + f.total, 0);

  // Moyenne sur les 12 derniers mois pour estimer le coût mensuel.
  const yearAgo = new Date(); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const lastYear = list.filter(f => new Date(f.date) >= yearAgo);
  const spanMonths = lastYear.length >= 2
    ? (new Date(lastYear.at(-1).date) - new Date(lastYear[0].date)) / (30.4 * 86400000)
    : 0;
  const perMonth = spanMonths >= 1 ?lastYear.slice(1).reduce((a, f) => a + f.total, 0) / spanMonths : null;

  const stats = `
    <div class="stats">
      <div class="stat"><span class="stat-v">${avgConso ? num(avgConso) : '—'}</span><span class="stat-l">L/100 km</span></div>
      <div class="stat"><span class="stat-v">${costPerKm ? num(costPerKm * 100, 1) : '—'}</span><span class="stat-l">€ / 100 km</span></div>
      <div class="stat"><span class="stat-v">${eur(monthCost, 0)}</span><span class="stat-l">ce mois</span></div>
      <div class="stat"><span class="stat-v">${perMonth ? eur(perMonth, 0) : '—'}</span><span class="stat-l">par mois (moy.)</span></div>
    </div>`;

  const rows = list.slice(-4).reverse().map(f => `
    <button class="exp" data-fill="${esc(f.id)}">
      <span>${new Date(f.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${num(f.liters, 1)} L à ${num(f.ppl, 3)} €</span>
      <span class="exp-amt">${eur(f.total)}</span>
      <span class="exp-date">${f.km.toLocaleString('fr-FR')} km${f.conso ? ` · ${num(f.conso)} L/100 · ${f.dist.toLocaleString('fr-FR')} km parcourus` : ''}</span>
    </button>`).join('');

  const hint = list.length === 1 ? '<p class="empty"><small>La consommation s\'affichera dès le 2ᵉ plein.</small></p>' : '';
  return `${stats}<div class="day-label">Derniers pleins${fuelLabel ? ` (${esc(fuelLabel)})` : ''}</div>${rows}${hint}`;
}

async function edit(item, fuelLabel) {
  const list = load();
  const lastKm = list.at(-1)?.km;
  const res = await openForm({
    title: item ? 'Modifier le plein' : 'Nouveau plein',
    allowDelete: Boolean(item),
    fields: [
      { name: 'date', label: 'Date', type: 'date', value: item?.date || todayIso(), required: true },
      { name: 'km', label: 'Kilométrage au compteur', type: 'number', value: item?.km ?? '', required: true, placeholder: lastKm ? `Dernier : ${lastKm}` : 'Ex. 84250', inputmode: 'numeric' },
      { name: 'liters', label: 'Litres', type: 'number', value: item?.liters ?? '', required: true, placeholder: 'Ex. 42,5' },
      { name: 'total', label: 'Montant payé (€)', type: 'number', value: item?.total ?? '', required: true, placeholder: 'Ex. 83,20' },
    ],
  });
  if (!res) return false;
  let next = list;
  if (res._delete) {
    next = list.filter(f => f.id !== item.id);
    removeLinkedExpense(item.id);
  } else {
    if (!(res.liters > 0 && res.total > 0 && res.km >= 0)) return false;
    const id = item?.id || newId();
    const entry = { id, date: res.date, km: res.km, liters: res.liters, total: res.total };
    next = item ? list.map(f => (f.id === id ? entry : f)) : [...list, entry];
    upsertLinkedExpense(id, { date: res.date, amount: res.total, label: `Plein ${fuelLabel || ''}`.trim(), category: 'carburant' });
  }
  save(next);
  return true;
}

export function mountFillups(body, addBtn, getFuelLabel, onChange) {
  const rerender = () => { body.innerHTML = renderFillups(getFuelLabel()); };
  addBtn.addEventListener('click', async () => { if (await edit(null, getFuelLabel())) { rerender(); onChange(); } });
  body.addEventListener('click', async ev => {
    const row = ev.target.closest('[data-fill]');
    if (!row) return;
    const item = load().find(f => f.id === row.dataset.fill);
    if (await edit(item, getFuelLabel())) { rerender(); onChange(); }
  });
  rerender();
  return rerender;
}
