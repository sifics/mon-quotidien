// Tâches Todoist (API v1) : tâches du jour + en retard, cocher, ajouter.

import { esc, startOfDay, fmtTime } from './util.js';

const API = 'https://api.todoist.com/api/v1';

async function call(token, path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (res.status === 401 || res.status === 403) throw new Error('Jeton Todoist refusé : vérifie-le dans les réglages.');
  if (!res.ok) throw new Error(`Todoist indisponible (${res.status})`);
  return res.status === 204 ? null : res.json();
}

export async function fetchTodayTasks(token) {
  const tasks = [];
  let cursor = null;
  do {
    const params = new URLSearchParams({ query: 'today | overdue', limit: '200' });
    if (cursor) params.set('cursor', cursor);
    const page = await call(token, `/tasks/filter?${params}`);
    tasks.push(...page.results);
    cursor = page.next_cursor;
  } while (cursor && tasks.length < 600);

  // Retard d'abord, puis heure, puis priorité (4 = urgente dans l'API).
  return tasks
    .map(t => ({ ...t, _due: parseDue(t.due) }))
    .sort((a, b) =>
      (a._due?.getTime() ?? Infinity) - (b._due?.getTime() ?? Infinity)
      || b.priority - a.priority
      || (a.child_order ?? 0) - (b.child_order ?? 0));
}

export const closeTask = (token, id) => call(token, `/tasks/${id}/close`, { method: 'POST' });
export const reopenTask = (token, id) => call(token, `/tasks/${id}/reopen`, { method: 'POST' });

export const addTask = (token, content) => call(token, '/tasks', {
  method: 'POST',
  body: JSON.stringify({ content, due_string: "aujourd'hui", due_lang: 'fr' }),
});

// due.date : "AAAA-MM-JJ" (journée) ou "AAAA-MM-JJTHH:MM:SS[Z]" (avec heure).
function parseDue(due) {
  if (!due?.date) return null;
  if (due.date.length === 10) {
    const [y, m, d] = due.date.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(due.date);
}

function dueText(task) {
  const d = task._due;
  if (!d) return { text: '', late: false };
  const hasTime = task.due.date.length > 10;
  const today = startOfDay();
  if (d < today) {
    const days = Math.round((today - startOfDay(d)) / 86400000);
    return { text: days === 1 ? 'Hier' : `En retard de ${days} j`, late: true };
  }
  if (hasTime) return { text: fmtTime(d), late: d < new Date() };
  return { text: '', late: false };
}

export function renderTasks(tasks) {
  if (!tasks.length) return '<p class="empty">Rien de prévu aujourd\'hui. 🎉</p>';
  return tasks.map(t => {
    const due = dueText(t);
    const subs = [due.text, t.due?.is_recurring ? 'récurrente' : ''].filter(Boolean).join(' · ');
    return `
      <div class="task p${t.priority}" data-id="${esc(t.id)}">
        <button class="check" aria-label="Terminer : ${esc(t.content)}"></button>
        <div>
          <div class="task-title">${esc(t.content)}</div>
          ${subs ? `<div class="task-sub ${due.late ? 'late' : ''}">${esc(subs)}</div>` : ''}
        </div>
      </div>`;
  }).join('');
}
