// Prix des carburants autour de moi.
// Source : données officielles prix-carburants.gouv.fr, via l'API ouverte de data.economie.gouv.fr
// (aucune clé nécessaire, mise à jour toutes les ~10 minutes).

import { esc, haversineKm, relativeAge } from './util.js';
import { storage } from './store.js';

const API = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records';
const POS_KEY = 'mq.lastPosition';
const STALE_DAYS = 7;

export const FUEL_LABELS = {
  sp98: 'SP98', e10: 'SP95-E10', sp95: 'SP95', gazole: 'Gazole', e85: 'E85', gplc: 'GPLc',
};

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Géolocalisation non disponible'));
    navigator.geolocation.getCurrentPosition(
      p => {
        const pos = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() };
        storage.set(POS_KEY, JSON.stringify(pos));
        resolve(pos);
      },
      err => {
        // On retombe sur la dernière position connue si possible.
        try {
          const last = JSON.parse(storage.get(POS_KEY) || 'null');
          if (last) return resolve({ ...last, fallback: true });
        } catch { /* ignore */ }
        reject(new Error(err.code === 1
          ? 'Localisation refusée.'
          : 'Position introuvable pour le moment.'));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60000 },
    );
  });
}

export async function fetchStations({ lat, lon }, fuel, radiusKm) {
  const field = `${fuel}_prix`;
  const params = new URLSearchParams({
    where: `within_distance(geom, geom'POINT(${lon} ${lat})', ${radiusKm}km) and ${field} is not null`,
    select: `id,adresse,ville,cp,geom,${field},${fuel}_maj,horaires_automate_24_24`,
    order_by: field,
    limit: '100',
  });
  const res = await fetch(`${API}?${params}`);
  if (!res.ok) throw new Error(`Service des prix indisponible (${res.status})`);
  const json = await res.json();

  const cutoff = Date.now() - STALE_DAYS * 86400000;
  return json.results.map(r => ({
    id: r.id,
    address: r.adresse,
    city: r.ville,
    lat: r.geom?.lat,
    lon: r.geom?.lon,
    price: r[field],
    updated: r[`${fuel}_maj`] ? new Date(r[`${fuel}_maj`]) : null,
    h24: r.horaires_automate_24_24 === 'Oui',
    distance: r.geom ? haversineKm(lat, lon, r.geom.lat, r.geom.lon) : null,
  })).filter(s => s.updated && s.updated.getTime() >= cutoff);
}

const euro = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function mapsLink(s) {
  return `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;
}

function title(str) {
  return String(str || '').toLowerCase().replace(/(^|[\s'-])\p{L}/gu, m => m.toUpperCase());
}

export function renderFuel(stations, fuel, radiusKm, position) {
  if (!stations.length) {
    return `<p class="empty">Aucune station ${esc(FUEL_LABELS[fuel])} avec un prix récent dans un rayon de ${radiusKm} km.</p>`;
  }
  const best = stations[0];
  const avg = stations.reduce((a, s) => a + s.price, 0) / stations.length;
  const nearest = stations.reduce((a, s) => (s.distance < a.distance ? s : a));
  const saving50 = (avg - best.price) * 50;

  const list = stations.slice(0, 5).map(s => {
    const delta = s.price - avg;
    const deltaTxt = `${delta <= 0 ? '−' : '+'}${Math.abs(delta * 100).toFixed(1)} c`;
    return `
      <a class="station" href="${mapsLink(s)}" target="_blank" rel="noopener">
        <span class="station-name">${esc(title(s.address))}</span>
        <span class="station-price">${euro(s.price)} €</span>
        <span class="station-sub">${esc(title(s.city))} · ${s.distance.toFixed(1)} km${s.h24 ? ' · 24h/24' : ''} · ${esc(relativeAge(s.updated))}</span>
        <span class="station-delta ${delta < 0 ? 'cheap' : ''}">${deltaTxt}</span>
      </a>`;
  }).join('');

  return `
    <div class="fuel-best">
      <div>
        <div class="label">Le moins cher à ${best.distance.toFixed(1)} km</div>
        <div class="price">${euro(best.price)} €</div>
      </div>
      <div class="fuel-stats">
        Moyenne : ${euro(avg)} €<br>
        Le plus proche : ${euro(nearest.price)} €<br>
        ${saving50 >= 0.5 ? `Économie sur 50 L : ${saving50.toFixed(2).replace('.', ',')} €` : `${stations.length} stations`}
      </div>
    </div>
    ${list}
    ${position.fallback === 'home'
      ? '<p class="empty">📍 Autour de la maison (localisation indisponible)</p>'
      : position.fallback ? '<p class="empty stale">Position non actualisée : dernière position connue utilisée.</p>' : ''}`;
}
