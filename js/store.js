// Réglages et cache local (tout reste sur l'appareil).

const SETTINGS_KEY = 'mq.settings';
const CACHE_PREFIX = 'mq.cache.';

export const DEFAULT_SETTINGS = {
  todoistToken: '',
  googleClientId: '',
  agendaDays: 3,
  fuelType: 'sp98',
  fuelRadius: 20,
  homeAddress: '',
  workAddress: '',
  homeCoords: null,
  workCoords: null,
  tomtomKey: '',
  monthlyBudget: 0,
  hiddenBlocks: ['agenda'], // agenda désactivé tant que l'ID client Google n'est pas créé
};

/* ---------- Données saisies dans l'app (échéances, habitudes, budget, pleins) ---------- */

const DATA_PREFIX = 'mq.data.';

export function loadData(name, fallback) {
  try {
    const v = JSON.parse(safeGet(DATA_PREFIX + name) || 'null');
    return v ?? structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}
export function saveData(name, value) {
  safeSet(DATA_PREFIX + name, JSON.stringify(value));
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Sauvegarde complète (réglages + données) pour changer de téléphone ou en cas d'effacement.
export function exportAll() {
  const out = { app: 'mon-quotidien', version: 1, exportedAt: new Date().toISOString(), settings: loadSettings(), data: {} };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(DATA_PREFIX)) out.data[k.slice(DATA_PREFIX.length)] = JSON.parse(localStorage.getItem(k));
    }
  } catch { /* ignore */ }
  return out;
}
export function importAll(obj) {
  if (obj?.app !== 'mon-quotidien') throw new Error("Ce fichier n'est pas une sauvegarde Mon Quotidien.");
  saveSettings({ ...DEFAULT_SETTINGS, ...obj.settings });
  for (const [k, v] of Object.entries(obj.data || {})) saveData(k, v);
}

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* stockage indisponible */ }
}
function safeRemove(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

export function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(safeGet(SETTINGS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  safeSet(SETTINGS_KEY, JSON.stringify(settings));
}

// Dernières données reçues, pour afficher quelque chose hors connexion.
export function readCache(name) {
  try { return JSON.parse(safeGet(CACHE_PREFIX + name) || 'null'); } catch { return null; }
}
export function writeCache(name, data) {
  safeSet(CACHE_PREFIX + name, JSON.stringify({ at: Date.now(), data }));
}
export function clearCache(name) {
  safeRemove(CACHE_PREFIX + name);
}

export const storage = { get: safeGet, set: safeSet, remove: safeRemove };
