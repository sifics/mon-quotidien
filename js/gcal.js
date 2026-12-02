// Google Agenda : connexion OAuth côté navigateur (Google Identity Services)
// et lecture seule des événements de tous les agendas affichés dans Google Agenda.

import { esc, fmtTime, sameDay, startOfDay, dayLabel } from './util.js';
import { storage } from './store.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const TOKEN_KEY = 'mq.googleToken';
const API = 'https://www.googleapis.com/calendar/v3';

let gisPromise = null;

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { gisPromise = null; reject(new Error('Impossible de charger la connexion Google.')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}

function readToken() {
  try {
    const t = JSON.parse(storage.get(TOKEN_KEY) || 'null');
    return t && t.expiresAt > Date.now() + 60000 ? t.accessToken : null;
  } catch { return null; }
}

export function hasEverConnected() {
  return storage.get(TOKEN_KEY) !== null;
}

export function disconnect() {
  const raw = storage.get(TOKEN_KEY);
  storage.remove(TOKEN_KEY);
  try {
    const t = JSON.parse(raw || 'null');
    if (t?.accessToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t.accessToken);
  } catch { /* ignore */ }
}

// Doit être appelé depuis un clic (Google ouvre une fenêtre de connexion).
export async function connect(clientId) {
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: resp => {
        if (resp.error) return reject(new Error(`Connexion Google refusée (${resp.error})`));
        storage.set(TOKEN_KEY, JSON.stringify({
          accessToken: resp.access_token,
          expiresAt: Date.now() + Number(resp.expires_in) * 1000,
        }));
        resolve(resp.access_token);
      },
      error_callback: err => reject(new Error(err?.type === 'popup_closed'
        ? 'Fenêtre de connexion fermée.'
        : 'Connexion Google impossible.')),
    });
    client.requestAccessToken({ prompt: hasEverConnected() ? '' : 'consent' });
  });
}

export class NeedsAuthError extends Error {}

async function api(token, path) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    storage.remove(TOKEN_KEY);
    throw new NeedsAuthError('Session Google expirée.');
  }
  if (!res.ok) throw new Error(`Google Agenda indisponible (${res.status})`);
  return res.json();
}

export async function fetchEvents(days) {
  const token = readToken();
  if (!token) throw new NeedsAuthError('Connexion Google nécessaire.');

  const { items: calendars = [] } = await api(token, '/users/me/calendarList?minAccessRole=reader');
  const shown = calendars.filter(c => c.selected);

  const timeMin = startOfDay();
  const timeMax = new Date(timeMin);
  timeMax.setDate(timeMax.getDate() + days);

  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });

  const perCal = await Promise.all(shown.map(async cal => {
    try {
      const { items = [] } = await api(token, `/calendars/${encodeURIComponent(cal.id)}/events?${params}`);
      return items
        .filter(e => e.status !== 'cancelled')
        .filter(e => !(e.attendees || []).some(a => a.self && a.responseStatus === 'declined'))
        .map(e => toEvent(e, cal));
    } catch (e) {
      if (e instanceof NeedsAuthError) throw e;
      return []; // un agenda en erreur ne bloque pas les autres
    }
  }));

  return perCal.flat().sort((a, b) => (a.start - b.start) || (b.allDay - a.allDay));
}

function toEvent(e, cal) {
  const allDay = Boolean(e.start.date);
  const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  return {
    id: e.id,
    title: e.summary || '(Sans titre)',
    location: e.location || '',
    link: e.htmlLink,
    allDay,
    start: allDay ? parseDay(e.start.date) : new Date(e.start.dateTime),
    end: allDay ? parseDay(e.end.date) : new Date(e.end.dateTime),
    color: cal.backgroundColor || null,
    calendar: cal.summaryOverride || cal.summary,
  };
}

export function renderEvents(events, days) {
  const now = new Date();
  const groups = [];
  for (let i = 0; i < days; i++) {
    const day = startOfDay();
    day.setDate(day.getDate() + i);
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    // Un événement apparaît chaque jour qu'il couvre.
    const items = events.filter(e => e.start < next && e.end > day);
    groups.push({ day, items });
  }

  return groups.map(({ day, items }) => {
    const body = items.length
      ? items.map(e => {
        const isNow = !e.allDay && e.start <= now && e.end > now;
        const past = !e.allDay && e.end <= now;
        let time = 'Journée';
        if (!e.allDay) {
          time = sameDay(e.start, day) ? fmtTime(e.start) : 'Suite';
        }
        const sub = [
          !e.allDay && sameDay(e.end, day) ? `jusqu'à ${fmtTime(e.end)}` : '',
          e.location,
        ].filter(Boolean).join(' · ');
        return `
          <a class="event ${isNow ? 'now' : ''} ${past ? 'past' : ''}" href="${esc(e.link)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">
            <div class="event-time">${isNow ? 'En cours' : time}</div>
            <div class="event-bar" ${e.color ? `style="--ev-color:${esc(e.color)}"` : ''}>
              <div class="event-title">${esc(e.title)}</div>
              ${sub ? `<div class="event-sub">${esc(sub)}</div>` : ''}
            </div>
          </a>`;
      }).join('')
      : '<p class="empty" style="padding-top:2px">Rien de prévu.</p>';
    return `<div class="day-label">${esc(dayLabel(day))}</div>${body}`;
  }).join('');
}
