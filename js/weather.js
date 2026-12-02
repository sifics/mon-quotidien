// Météo là où tu es (Open-Meteo, gratuit, sans clé) + nom de la commune (Géoplateforme IGN).

import { esc } from './util.js';

const API = 'https://api.open-meteo.com/v1/forecast';
const REVERSE = 'https://data.geopf.fr/geocodage/reverse';

// Codes météo WMO → libellé + emoji (jour / nuit).
const CODES = {
  0: ['Ciel dégagé', '☀️', '🌙'],
  1: ['Plutôt dégagé', '🌤️', '🌙'],
  2: ['Partiellement nuageux', '⛅', '☁️'],
  3: ['Couvert', '☁️', '☁️'],
  45: ['Brouillard', '🌫️', '🌫️'],
  48: ['Brouillard givrant', '🌫️', '🌫️'],
  51: ['Bruine légère', '🌦️', '🌧️'],
  53: ['Bruine', '🌦️', '🌧️'],
  55: ['Bruine forte', '🌧️', '🌧️'],
  56: ['Bruine verglaçante', '🌧️', '🌧️'],
  57: ['Bruine verglaçante', '🌧️', '🌧️'],
  61: ['Pluie faible', '🌦️', '🌧️'],
  63: ['Pluie', '🌧️', '🌧️'],
  65: ['Forte pluie', '🌧️', '🌧️'],
  66: ['Pluie verglaçante', '🌧️', '🌧️'],
  67: ['Pluie verglaçante', '🌧️', '🌧️'],
  71: ['Neige faible', '🌨️', '🌨️'],
  73: ['Neige', '🌨️', '🌨️'],
  75: ['Forte neige', '❄️', '❄️'],
  77: ['Grains de neige', '🌨️', '🌨️'],
  80: ['Averses', '🌦️', '🌧️'],
  81: ['Averses', '🌧️', '🌧️'],
  82: ['Fortes averses', '⛈️', '⛈️'],
  85: ['Averses de neige', '🌨️', '🌨️'],
  86: ['Averses de neige', '🌨️', '🌨️'],
  95: ['Orage', '⛈️', '⛈️'],
  96: ['Orage avec grêle', '⛈️', '⛈️'],
  99: ['Orage avec grêle', '⛈️', '⛈️'],
};
const describe = (code, isDay = 1) => {
  const c = CODES[code] || ['—', '🌡️', '🌡️'];
  return { label: c[0], icon: isDay ? c[1] : c[2] };
};

export async function fetchWeather({ lat, lon }) {
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '2',
  });
  const [res, place] = await Promise.all([
    fetch(`${API}?${params}`),
    fetchPlace(lat, lon),
  ]);
  if (!res.ok) throw new Error(`Météo indisponible (${res.status})`);
  const w = await res.json();
  return { ...w, place };
}

async function fetchPlace(lat, lon) {
  try {
    const res = await fetch(`${REVERSE}?lat=${lat}&lon=${lon}&limit=1&index=address`);
    if (!res.ok) return '';
    const j = await res.json();
    return j.features?.[0]?.properties?.city || '';
  } catch { return ''; }
}

const hhmm = iso => iso.slice(11, 16).replace(':', 'h');

export function renderWeather(w) {
  const c = w.current;
  const now = describe(c.weather_code, c.is_day);
  const d = w.daily;

  // 12 prochaines heures, à partir de l'heure courante (heure locale du lieu).
  const startIdx = Math.max(0, w.hourly.time.findIndex(t => t >= c.time.slice(0, 13)));
  const hours = w.hourly.time.slice(startIdx, startIdx + 12).map((t, i) => {
    const j = startIdx + i;
    const h = describe(w.hourly.weather_code[j], w.hourly.is_day[j]);
    const rain = w.hourly.precipitation_probability[j];
    return `
      <div class="hour">
        <span class="hour-t">${i === 0 ? 'Maint.' : t.slice(11, 13) + 'h'}</span>
        <span class="hour-i" title="${esc(h.label)}">${h.icon}</span>
        <span class="hour-temp">${Math.round(w.hourly.temperature_2m[j])}°</span>
        <span class="hour-rain ${rain >= 50 ? 'wet' : ''}">${rain >= 10 ? `${rain}%` : ''}</span>
      </div>`;
  }).join('');

  // Petit conseil du jour.
  const tips = [];
  if (d.precipitation_probability_max[0] >= 50) tips.push('☂️ Prends un parapluie');
  if (d.temperature_2m_min[0] <= 1) tips.push('🧊 Risque de gel : attention au pare-brise');
  if (c.wind_speed_10m >= 50) tips.push('💨 Vent fort');
  if (d.temperature_2m_max[0] >= 30) tips.push('🥵 Forte chaleur : hydrate-toi');

  return `
    <div class="wx-now">
      <div class="wx-icon">${now.icon}</div>
      <div class="wx-main">
        <div class="wx-temp">${Math.round(c.temperature_2m)}°</div>
        <div class="wx-label">${esc(now.label)}${w.place ? ` · ${esc(w.place)}` : ''}</div>
      </div>
      <div class="wx-side">
        <div>↑ ${Math.round(d.temperature_2m_max[0])}° ↓ ${Math.round(d.temperature_2m_min[0])}°</div>
        <div>Ressenti ${Math.round(c.apparent_temperature)}°</div>
        <div>Vent ${Math.round(c.wind_speed_10m)} km/h</div>
      </div>
    </div>
    <div class="hours">${hours}</div>
    <div class="wx-foot">
      <span>🌅 ${hhmm(d.sunrise[0])} · 🌇 ${hhmm(d.sunset[0])}</span>
      <span>Demain ${describe(d.weather_code[1], 1).icon} ${Math.round(d.temperature_2m_min[1])}° / ${Math.round(d.temperature_2m_max[1])}°</span>
    </div>
    ${tips.length ? `<div class="wx-tips">${tips.map(esc).join(' · ')}</div>` : ''}`;
}
