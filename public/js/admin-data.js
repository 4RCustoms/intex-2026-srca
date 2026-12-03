// Click-to-edit for the Data Tables grid. Without this file the grid is still a
// readable table, and adding and deleting records still work; only editing a
// cell in place needs it.
(() => {
  const grid = document.querySelector('[data-grid]');
  if (!grid) return;
  const status = document.getElementById('grid-status');
  const links = JSON.parse(document.getElementById('data-links').textContent || '{}');
  let selected = null;
  let editing = null;

  // Shows a message in the status line above the grid. The line has role=status, so
  // screen readers announce 'Saving…', 'Saved' and errors without moving focus.
  function say(message, isError) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle('dt-notice--error', Boolean(isError));
  }

  // Marks one cell as selected and focuses it, so the arrow keys and Enter work from there.
  function select(td) {
    if (selected) selected.classList.remove('is-selected');
    selected = td;
    if (td) { td.classList.add('is-selected'); td.focus(); }
  }

  // The control that replaces a cell while it is edited, matched to its kind.
  function control(td) {
    const kind = td.dataset.kind;
    const nullable = td.dataset.nullable === 'true';
    const value = td.dataset.value || '';
    let el;
    if (kind === 'select' || kind === 'link') {
      el = document.createElement('select');
      const choices = kind === 'select' ? JSON.parse(td.dataset.choices).map((c) => [c, c.replace(/_/g, ' ')]) : links[td.dataset.column] || [];
      if (nullable) choices.unshift(['', 'None']);
      for (const [v, text] of choices) {
        const option = new Option(text, v);
        option.selected = String(v) === value;
        el.add(option);
      }
    } else if (kind === 'longtext') {
      el = document.createElement('textarea');
      el.rows = 4;
      el.value = value;
    } else {
      el = document.createElement('input');
      el.type = kind === 'date' ? 'date' : 'text';
      if (kind === 'int') el.inputMode = 'numeric';
      if (kind === 'decimal') el.inputMode = 'decimal';
      el.value = value;
    }
    el.className = 'dt-edit';
    el.setAttribute('aria-label', td.dataset.column.replace(/_/g, ' '));
    return el;
  }

  // Swaps a cell's text for an input, keeping the original HTML so Esc can put it back.
  function edit(td) {
    const el = control(td);
    editing = { td, el, original: td.innerHTML };
    td.classList.add('is-editing');
    td.replaceChildren(el);
    el.focus();
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') cancel();
      // Enter saves, except in a multi-line box where Enter adds a line and Ctrl+Enter saves.
      else if (e.key === 'Enter' && (el.tagName !== 'TEXTAREA' || e.ctrlKey)) { e.preventDefault(); commit(); }
    });
    el.addEventListener('blur', commit);
    if (el.tagName === 'SELECT') el.addEventListener('change', commit);
  }

  // Esc: leave the cell as it was, without sending anything.
  function cancel() {
    if (!editing) return;
    const { td, original } = editing;
    editing = null;
    td.classList.remove('is-editing');
    td.innerHTML = original;
    select(td);
  }

  // Enter or leaving the cell: send the new value to POST /admin/data/cell
  // (routes/admin/data.js). The server checks the role, the column and the value,
  // saves it and logs old -> new in data_changes; this script only shows the result.
  async function commit() {
    if (!editing) return;
    const { td, el, original } = editing;
    editing = null; // clear first, so the click that caused a blur is not swallowed
    td.classList.remove('is-editing');
    if (el.value === (td.dataset.value || '')) { td.innerHTML = original; select(td); return; }
    td.innerHTML = original;
    const saved = await save(td, el.value);
    if (!saved) td.innerHTML = original;
    select(td);
  }

  // Sends one change. Returns true when the server accepted it and the cell now shows the answer.
  async function save(td, value) {
    say('Saving…');
    try {
      const res = await fetch('/admin/data/cell', {
        method: 'POST',
        // Why: The server refuses staff changes without the page's CSRF token (services/csrf.js).
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-Token': grid.dataset.csrf },
        body: new URLSearchParams({ table: grid.dataset.table, key: td.closest('tr').dataset.key, column: td.dataset.column, value }),
      });
      // A refusal for the wrong role is a plain page, not JSON.
      if (res.status === 403) throw new Error('Your role cannot change this.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'The change could not be saved.');
      td.innerHTML = data.html;
      td.dataset.value = data.value === null ? '' : String(data.value);
      say('Saved.');
      return true;
    } catch (err) {
      say(err.message || 'The change could not be saved. Check your connection and try again.', true);
      return false;
    }
  }

  // First click selects a cell, a second click on the same cell edits it.
  grid.addEventListener('click', (e) => {
    const td = e.target.closest('td.dt-editable');
    if (!td || editing || e.target.matches('[data-toggle]')) return;
    if (selected === td) edit(td); else select(td);
  });
  grid.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !editing && e.target.matches('td.dt-editable')) { e.preventDefault(); edit(e.target); }
  });
  // A checkbox saves the moment it is ticked.
  grid.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-toggle]')) return;
    const td = e.target.closest('td');
    const box = e.target;
    const saved = await save(td, box.checked ? 'true' : 'false');
    if (!saved) box.checked = !box.checked;
  });

  // The Fields menu hides columns. The choice is remembered in this browser only.
  const storeKey = `dt-hidden-${grid.dataset.table}`;
  const boxes = [...document.querySelectorAll('[data-field]')];
  function applyHidden(hidden) {
    for (const cell of grid.querySelectorAll('[data-col-index]')) cell.hidden = hidden.includes(cell.dataset.colIndex);
    for (const box of boxes) box.checked = !hidden.includes(box.dataset.field);
  }
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(storeKey) || '[]'); } catch { /* private window: start with every column shown */ }
  applyHidden(saved);
  for (const box of boxes) {
    box.addEventListener('change', () => {
      const hidden = boxes.filter((b) => !b.checked).map((b) => b.dataset.field);
      applyHidden(hidden);
      try { localStorage.setItem(storeKey, JSON.stringify(hidden)); } catch { /* not remembered; still applied */ }
    });
  }
})();
