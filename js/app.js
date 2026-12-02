import { loadSettings, saveSettings, readCache, writeCache, clearCache, exportAll, importAll } from './store.js';
import { esc, skeleton, relativeAge } from './util.js';
import { FUEL_LABELS, getPosition, fetchStations, renderFuel } from './fuel.js';
import { fetchTodayTasks, closeTask, addTask, renderTasks } from './todoist.js';
import { connect, disconnect, fetchEvents, renderEvents, NeedsAuthError } from './gcal.js';
import { fetchWeather, renderWeather } from './weather.js';
import { geocode, fetchRoute, pickDestination, renderCommute } from './commute.js';
import { mountDeadlines } from './deadlines.js';
import { mountHabits } from './habits.js';
import { mountBudget } from './budget.js';
import { mountFillups } from './fillups.js';

const $ = sel => document.querySelector(sel);
let settings = loadSettings();

const BLOCKS = [
  ['weather', 'Météo'],
  ['commute', 'Trajet'],
  ['agenda', 'Agenda'],
  ['tasks', 'Tâches du jour'],
  ['deadlines', 'Échéances'],
  ['habits', 'Habitudes'],
  ['fuel', 'Carburant'],
  ['fillups', 'Mes pleins'],
  ['budget', 'Budget'],
];
const isShown = id => !settings.hiddenBlocks.includes(id);

/* ---------- Outils d'affichage ---------- */

function renderHeader() {
  const now = new Date();
  $('#today-date').textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = now.getHours();
  $('#greeting').textContent = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

function toast(msg) {
  if (!msg) return;
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 3000);
}

function setupBlock(text, buttonLabel, action) {
  return `<div class="setup"><p>${text}</p><button class="btn" data-action="${action}">${esc(buttonLabel)}</button></div>`;
}

function errorBlock(msg, cached, renderCached) {
  const offline = cached ? `${renderCached(cached.data)}<p class="empty stale">Données ${esc(relativeAge(new Date(cached.at)))} (hors ligne)</p>` : '';
  return `<p class="error">${esc(msg)}</p>${offline}`;
}

// Affiche la copie locale (ou un squelette) en attendant les données fraîches.
function placeholder(body, html) {
  if (!body.innerHTML.trim() || body.querySelector('.setup')) body.innerHTML = html;
}

function applyVisibility() {
  for (const [id] of BLOCKS) {
    const el = document.querySelector(`[data-block="${id}"]`);
    if (el) el.hidden = !isShown(id);
  }
}

/* ---------- Position (une seule demande par actualisation) ---------- */

// Sans GPS (refusé ou indisponible), on se place à l'adresse de la maison des réglages.
let positionPromise = null;
const position = () => (positionPromise ??= getPosition().catch(err => {
  if (settings.homeCoords) return { lat: settings.homeCoords.lat, lon: settings.homeCoords.lon, fallback: 'home' };
  throw new Error(`${err.message} Ou indique ton adresse maison dans les réglages.`);
}));

/* ---------- Météo ---------- */

async function loadWeather() {
  const body = $('#weather-body');
  const cached = readCache('weather');
  placeholder(body, cached ? renderWeather(cached.data) : skeleton(2));
  try {
    const w = await fetchWeather(await position());
    writeCache('weather', w);
    body.innerHTML = renderWeather(w);
    $('#weather-meta').textContent = 'Open-Meteo';
  } catch (e) {
    body.innerHTML = errorBlock(e.message, cached, renderWeather);
  }
}

/* ---------- Trajet ---------- */

let commuteChoice = null; // destination choisie à la main (sinon automatique)

async function loadCommute() {
  const body = $('#commute-body');
  if (!settings.homeCoords || !settings.workCoords) {
    body.innerHTML = setupBlock('Indique tes adresses maison et travail dans les réglages.', 'Ouvrir les réglages', 'settings');
    return;
  }
  if (!settings.tomtomKey) {
    body.innerHTML = setupBlock('Ajoute une clé TomTom gratuite dans les réglages pour le trafic en direct (voir le guide).', 'Ouvrir les réglages', 'settings');
    return;
  }
  const cached = readCache('commute');
  placeholder(body, skeleton(2));

  let pos = null;
  try {
    pos = await position();
    if (pos.fallback === 'home') pos = null; // position supposée : trajet maison ↔ travail
  } catch { /* sans GPS : trajet maison ↔ travail */ }
  const dest = commuteChoice || pickDestination(pos, settings.homeCoords, settings.workCoords);
  const to = dest === 'work' ? settings.workCoords : settings.homeCoords;
  const from = pos || (dest === 'work' ? settings.homeCoords : settings.workCoords);

  try {
    const route = await fetchRoute(settings.tomtomKey, from, to);
    writeCache('commute', { route, dest, to });
    body.innerHTML = renderCommute(route, dest, to);
    $('#commute-meta').textContent = pos ? 'depuis ici' : (dest === 'work' ? 'depuis la maison' : 'depuis le travail');
  } catch (e) {
    body.innerHTML = errorBlock(e.message, cached, d => renderCommute({ ...d.route, arrival: new Date(d.route.arrival) }, d.dest, d.to));
  }
}

/* ---------- Agenda ---------- */

async function loadAgenda({ interactive = false } = {}) {
  const body = $('#agenda-body');
  const days = Number(settings.agendaDays) || 3;
  $('#agenda-meta').textContent = days === 1 ? "Aujourd'hui" : `${days} jours`;

  if (!settings.googleClientId) {
    body.innerHTML = setupBlock('Ajoute ton ID client Google dans les réglages pour afficher ton agenda.', 'Ouvrir les réglages', 'settings');
    return;
  }

  const cached = readCache('agenda');
  placeholder(body, cached ? renderEvents(reviveEvents(cached.data), days) : skeleton(3));

  try {
    if (interactive) await connect(settings.googleClientId);
    const events = await fetchEvents(days);
    writeCache('agenda', events);
    body.innerHTML = renderEvents(events, days);
  } catch (e) {
    if (e instanceof NeedsAuthError) {
      body.innerHTML = setupBlock(
        cached ? 'Session Google expirée. Reconnecte-toi pour actualiser.' : 'Connecte ton compte Google (lecture seule).',
        'Se connecter à Google', 'google-connect',
      ) + (cached ? renderEvents(reviveEvents(cached.data), days) : '');
    } else {
      body.innerHTML = errorBlock(e.message, cached, d => renderEvents(reviveEvents(d), days));
    }
  }
}

const reviveEvents = list => list.map(e => ({ ...e, start: new Date(e.start), end: new Date(e.end) }));

/* ---------- Tâches ---------- */

async function loadTasks() {
  const body = $('#tasks-body');
  const form = $('#task-form');
  if (!settings.todoistToken) {
    form.hidden = true;
    $('#tasks-meta').textContent = '';
    body.innerHTML = setupBlock('Colle ton jeton API Todoist dans les réglages pour voir tes tâches.', 'Ouvrir les réglages', 'settings');
    return;
  }
  form.hidden = false;

  const cached = readCache('tasks');
  placeholder(body, cached ? renderTasks(cached.data) : skeleton(3));

  try {
    const tasks = await fetchTodayTasks(settings.todoistToken);
    writeCache('tasks', tasks);
    body.innerHTML = renderTasks(tasks);
    updateTaskCount(tasks.length);
  } catch (e) {
    body.innerHTML = errorBlock(e.message, cached, renderTasks);
  }
}

function updateTaskCount(n) {
  $('#tasks-meta').textContent = n ? `${n} restante${n > 1 ? 's' : ''}` : '';
}

async function onTaskCheck(btn) {
  const row = btn.closest('.task');
  const id = row.dataset.id;
  const title = row.querySelector('.task-title').textContent;
  row.classList.add('done');
  try {
    await closeTask(settings.todoistToken, id);
    setTimeout(() => {
      row.remove();
      const left = document.querySelectorAll('#tasks-body .task').length;
      updateTaskCount(left);
      if (!left) $('#tasks-body').innerHTML = renderTasks([]);
    }, 500);
    toast(`« ${title} » terminée`);
    const cached = readCache('tasks');
    if (cached) writeCache('tasks', cached.data.filter(t => t.id !== id));
  } catch (e) {
    row.classList.remove('done');
    toast(e.message);
  }
}

async function onTaskAdd(ev) {
  ev.preventDefault();
  const input = $('#task-input');
  const content = input.value.trim();
  if (!content) return;
  input.disabled = true;
  try {
    await addTask(settings.todoistToken, content);
    input.value = '';
    await loadTasks();
  } catch (e) {
    toast(e.message);
  } finally {
    input.disabled = false;
  }
}

/* ---------- Carburant ---------- */

async function loadFuel() {
  const body = $('#fuel-body');
  const fuel = settings.fuelType;
  const radius = Number(settings.fuelRadius) || 20;
  $('#fuel-title').textContent = `Carburant · ${FUEL_LABELS[fuel] || fuel}`;
  $('#fuel-meta').textContent = `${radius} km`;

  const cached = readCache('fuel');
  const usable = cached && cached.data.fuel === fuel && cached.data.radius === radius;
  placeholder(body, usable ? renderCachedFuel(cached.data) : skeleton(3));

  try {
    const pos = await position();
    const stations = await fetchStations(pos, fuel, radius);
    writeCache('fuel', { fuel, radius, position: pos, stations });
    body.innerHTML = renderFuel(stations, fuel, radius, pos);
  } catch (e) {
    body.innerHTML = errorBlock(e.message, usable ? cached : null, renderCachedFuel);
  }
}

function renderCachedFuel(d) {
  const stations = d.stations.map(s => ({ ...s, updated: new Date(s.updated) }));
  return renderFuel(stations, d.fuel, d.radius, d.position);
}

/* ---------- Blocs saisis à la main ---------- */

const local = {};

function mountLocalBlocks() {
  local.deadlines = mountDeadlines($('#deadlines-body'), $('#deadlines-add'), toast);
  local.habits = mountHabits($('#habits-body'), $('#habits-add'));
  local.budget = mountBudget($('#budget-body'), $('#budget-add'),
    () => Number(settings.monthlyBudget) || 0,
    v => { settings = { ...settings, monthlyBudget: v }; saveSettings(settings); });
  local.fillups = mountFillups($('#fillups-body'), $('#fillups-add'),
    () => FUEL_LABELS[settings.fuelType] || '',
    () => local.budget()); // un plein ajoute une dépense « Carburant »
}

/* ---------- Réglages ---------- */

function openSettings() {
  const form = $('#settings-form');
  for (const [k, v] of Object.entries(settings)) {
    const el = form.elements[k];
    if (el && !(el instanceof RadioNodeList)) el.value = v ?? '';
  }
  form.elements.monthlyBudget.value = settings.monthlyBudget || '';
  $('#block-toggles').innerHTML = BLOCKS.map(([id, label]) => `
    <label class="toggle"><input type="checkbox" name="block-${id}" ${isShown(id) ? 'checked' : ''}> ${esc(label)}</label>`).join('');
  // Les réglages Google n'apparaissent que si le bloc Agenda est coché.
  const agendaBox = form.elements['block-agenda'];
  const syncGoogle = () => { $('#google-fieldset').hidden = !agendaBox.checked; };
  agendaBox.addEventListener('change', syncGoogle);
  syncGoogle();
  const dlg = $('#settings');
  dlg.returnValue = ''; // sinon « Échap » réutiliserait le dernier « Enregistrer »
  dlg.showModal();
}

async function onSettingsClose() {
  const dlg = $('#settings');
  if (dlg.returnValue !== 'save') return;
  const f = $('#settings-form').elements;
  const prev = settings;
  settings = {
    ...settings,
    todoistToken: f.todoistToken.value.trim(),
    googleClientId: f.googleClientId.value.trim(),
    agendaDays: Math.min(14, Math.max(1, Number(f.agendaDays.value) || 3)),
    fuelType: f.fuelType.value,
    fuelRadius: Math.min(50, Math.max(1, Number(f.fuelRadius.value) || 20)),
    homeAddress: f.homeAddress.value.trim(),
    workAddress: f.workAddress.value.trim(),
    tomtomKey: f.tomtomKey.value.trim(),
    monthlyBudget: Math.max(0, Number(f.monthlyBudget.value.replace(',', '.')) || 0),
    hiddenBlocks: BLOCKS.map(([id]) => id).filter(id => !f[`block-${id}`].checked),
  };

  // Les adresses sont converties en coordonnées GPS une seule fois.
  for (const which of ['home', 'work']) {
    const addr = settings[`${which}Address`];
    if (addr !== prev[`${which}Address`] || (addr && !settings[`${which}Coords`])) {
      settings[`${which}Coords`] = null;
      if (addr) {
        try { settings[`${which}Coords`] = await geocode(addr); } catch (e) { toast(e.message); }
      }
    }
  }

  saveSettings(settings);
  toast('Réglages enregistrés');

  if (prev.todoistToken !== settings.todoistToken) { clearCache('tasks'); $('#tasks-body').innerHTML = ''; }
  if (prev.googleClientId !== settings.googleClientId) { disconnect(); clearCache('agenda'); $('#agenda-body').innerHTML = ''; }
  if (prev.homeCoords !== settings.homeCoords || prev.workCoords !== settings.workCoords || prev.tomtomKey !== settings.tomtomKey) {
    clearCache('commute'); $('#commute-body').innerHTML = '';
  }
  applyVisibility();
  refreshAll();
}

/* ---------- Sauvegarde ---------- */

function exportBackup() {
  const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mon-quotidien-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Sauvegarde exportée (contient tes jetons : garde-la pour toi)');
}

async function importBackup(file) {
  try {
    importAll(JSON.parse(await file.text()));
    toast('Sauvegarde importée');
    setTimeout(() => location.reload(), 800);
  } catch (e) {
    toast(e.message.includes('Mon Quotidien') ? e.message : 'Fichier illisible.');
  }
}

/* ---------- Actualisation ---------- */

let refreshing = false;
async function refreshAll() {
  if (refreshing) return;
  refreshing = true;
  positionPromise = null;
  $('#refresh-btn').classList.add('spinning');
  renderHeader();
  for (const rerender of Object.values(local)) rerender(); // les dates ont pu changer

  const loaders = { weather: loadWeather, commute: loadCommute, agenda: loadAgenda, tasks: loadTasks, fuel: loadFuel };
  await Promise.allSettled(Object.entries(loaders).filter(([id]) => isShown(id)).map(([, fn]) => fn()));

  $('#refresh-btn').classList.remove('spinning');
  refreshing = false;
  lastRefresh = Date.now();
}

/* ---------- Événements ---------- */

document.addEventListener('click', ev => {
  const actionBtn = ev.target.closest('[data-action]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'settings') openSettings();
    if (action === 'google-connect') loadAgenda({ interactive: true });
    return;
  }
  const commuteBtn = ev.target.closest('[data-commute]');
  if (commuteBtn) {
    commuteChoice = commuteBtn.dataset.commute;
    loadCommute();
    return;
  }
  const check = ev.target.closest('.check');
  if (check) onTaskCheck(check);
});

$('#settings-btn').addEventListener('click', openSettings);
$('#refresh-btn').addEventListener('click', refreshAll);
$('#settings').addEventListener('close', onSettingsClose);
$('#task-form').addEventListener('submit', onTaskAdd);
$('#google-disconnect').addEventListener('click', () => {
  disconnect();
  clearCache('agenda');
  $('#agenda-body').innerHTML = '';
  toast('Compte Google déconnecté');
  loadAgenda();
});
$('#export-btn').addEventListener('click', exportBackup);
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', ev => {
  const file = ev.target.files[0];
  if (file) { $('#settings').close(); importBackup(file); }
  ev.target.value = '';
});

// Actualise en revenant sur l'app (si plus de 5 min depuis la dernière fois).
let lastRefresh = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastRefresh > 5 * 60000) refreshAll();
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

applyVisibility();
mountLocalBlocks();
refreshAll();
