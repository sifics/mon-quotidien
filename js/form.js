// Fenêtre de saisie réutilisable.
// openForm({ title, fields, submitLabel, allowDelete }) → Promise<objet | { _delete: true } | null>
// field : { name, label, type: 'text'|'number'|'date'|'select'|'textarea', value, options, required, step, min, max, placeholder, inputmode }

import { esc } from './util.js';

let dialog;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'sheet';
  document.body.appendChild(dialog);
  return dialog;
}

function fieldHtml(f) {
  const common = `name="${esc(f.name)}" ${f.required ? 'required' : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}`;
  let input;
  if (f.type === 'select') {
    input = `<select ${common}>${f.options.map(o => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(f.value ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('')}</select>`;
  } else if (f.type === 'textarea') {
    input = `<textarea ${common} rows="3">${esc(f.value ?? '')}</textarea>`;
  } else {
    // Les nombres passent par un champ texte + clavier numérique : accepte « 1,85 » comme « 1.85 ».
    const isNum = f.type === 'number';
    const t = isNum ? 'text' : (f.type || 'text');
    const extra = [
      isNum ? 'pattern="[0-9]+([.,][0-9]+)?"' : '',
      f.inputmode ? `inputmode="${f.inputmode}"` : (isNum ? 'inputmode="decimal"' : ''),
    ].join(' ');
    input = `<input type="${t}" ${common} ${extra} value="${esc(f.value ?? '')}" autocomplete="off">`;
  }
  return `<label>${esc(f.label)}${input}${f.hint ? `<small class="field-hint">${esc(f.hint)}</small>` : ''}</label>`;
}

export function openForm({ title, fields, submitLabel = 'Enregistrer', allowDelete = false, deleteLabel = 'Supprimer' }) {
  const dlg = ensureDialog();
  dlg.innerHTML = `
    <form method="dialog">
      <h2>${esc(title)}</h2>
      ${fields.map(fieldHtml).join('')}
      <div class="dialog-actions">
        ${allowDelete ? `<button value="delete" formnovalidate class="ghost danger-text" style="margin-right:auto">${esc(deleteLabel)}</button>` : ''}
        <button value="cancel" formnovalidate class="ghost">Annuler</button>
        <button value="ok" class="primary">${esc(submitLabel)}</button>
      </div>
    </form>`;
  dlg.returnValue = '';
  dlg.showModal();
  // Focus sur le premier champ vide (pratique pour saisir vite).
  const firstEmpty = [...dlg.querySelectorAll('input, select, textarea')].find(el => !el.value) || dlg.querySelector('input, select, textarea');
  if (firstEmpty && !matchMedia('(pointer: coarse)').matches) firstEmpty.focus();

  return new Promise(resolve => {
    dlg.addEventListener('close', () => {
      if (dlg.returnValue === 'delete') return resolve({ _delete: true });
      if (dlg.returnValue !== 'ok') return resolve(null);
      const form = dlg.querySelector('form');
      const out = {};
      for (const f of fields) {
        const raw = form.elements[f.name].value.trim();
        out[f.name] = f.type === 'number' ? (raw === '' ? null : Number(raw.replace(',', '.'))) : raw;
      }
      resolve(out);
    }, { once: true });
  });
}

export function confirmBox(message, okLabel = 'Confirmer') {
  return openForm({ title: message, fields: [], submitLabel: okLabel }).then(v => v !== null);
}
