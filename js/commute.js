// Temps de trajet avec le trafic en direct (TomTom, offre gratuite)
// + recherche d'adresses (Géoplateforme IGN, gratuit, sans clé).

import { fmtTime, haversineKm } from './util.js';

const GEOCODE = 'https://data.geopf.fr/geocodage/search';
const ROUTE = 'https://api.tomtom.com/routing/1/calculateRoute';

export async function geocode(address) {
  const res = await fetch(`${GEOCODE}?${new URLSearchParams({ q: address, limit: '1' })}`);
  if (!res.ok) throw new Error('Recherche d\'adresse indisponible.');
  const j = await res.json();
  const f = j.features?.[0];
  if (!f) throw new Error(`Adresse introuvable : « ${address} »`);
  const [lon, lat] = f.geometry.coordinates;
  return { lat, lon, label: f.properties.label };
}

export async function fetchRoute(key, from, to) {
  const path = `${from.lat},${from.lon}:${to.lat},${to.lon}`;
  const params = new URLSearchParams({ key, traffic: 'true', travelMode: 'car', routeType: 'fastest' });
  const res = await fetch(`${ROUTE}/${path}/json?${params}`);
  if (res.status === 403 || res.status === 401) throw new Error('Clé TomTom refusée : vérifie-la dans les réglages.');
  if (!res.ok) throw new Error(`Calcul d'itinéraire impossible (${res.status})`);
  const s = (await res.json()).routes?.[0]?.summary;
  if (!s) throw new Error('Aucun itinéraire trouvé.');
  return {
    minutes: Math.round(s.travelTimeInSeconds / 60),
    delay: Math.round((s.trafficDelayInSeconds || 0) / 60),
    km: s.lengthInMeters / 1000,
    arrival: new Date(s.arrivalTime),
  };
}

// Destination automatique : si je suis plus près de la maison → travail, sinon → maison.
export function pickDestination(position, home, work) {
  if (!position) return 'work';
  const dHome = haversineKm(position.lat, position.lon, home.lat, home.lon);
  const dWork = haversineKm(position.lat, position.lon, work.lat, work.lon);
  return dHome <= dWork ? 'work' : 'home';
}

const fmtDuration = min => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);

export function renderCommute(route, dest, to) {
  const label = dest === 'work' ? 'Vers le travail' : 'Vers la maison';
  const level = route.delay >= 15 ? 'bad' : route.delay >= 5 ? 'mid' : 'ok';
  const traffic = route.delay > 0 ? `dont ${route.delay} min de bouchons` : 'Circulation fluide';
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lon}&travelmode=driving`;
  return `
    <div class="commute">
      <div>
        <div class="label">${label}</div>
        <div class="commute-time">${fmtDuration(route.minutes)}</div>
        <div class="commute-traffic ${level}">${traffic}</div>
      </div>
      <div class="commute-side">
        <div>Arrivée ${fmtTime(route.arrival)}</div>
        <div>${route.km.toFixed(1).replace('.', ',')} km</div>
        <a class="btn secondary small" href="${maps}" target="_blank" rel="noopener">Y aller</a>
      </div>
    </div>
    <div class="seg">
      <button class="seg-btn ${dest === 'work' ? 'on' : ''}" data-commute="work">🏢 Travail</button>
      <button class="seg-btn ${dest === 'home' ? 'on' : ''}" data-commute="home">🏠 Maison</button>
    </div>`;
}
