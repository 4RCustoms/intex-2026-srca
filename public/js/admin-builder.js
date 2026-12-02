// The page builder. Plain browser JavaScript, no build step.
//
// How it fits together:
// - `blocks` is the page: an array of { id, type, data }, the same shape the
//   server saves (services/cms/blocks.js).
// - The middle of the screen is an <iframe> showing the real page, drawn by
//   the server with the public templates (the "canvas"). After every change
//   the blocks are posted to the canvas address and the picture is swapped
//   in, so what staff see is exactly what visitors will get.
// - Elements are dragged from the left panel onto the canvas, or clicked.
//   Selecting an element on the canvas opens its settings in the left panel.
// - Save and Publish post everything to the same save address the classic
//   editor uses; the server checks it all again.
(function () {
  'use strict';

  const data = JSON.parse(document.getElementById('pb-data').textContent);
  const types = data.blockTypes;
  const readOnly = data.readOnly;
  const $ = (id) => document.getElementById(id);

  let blocks = data.blocks.filter((b) => types[b.type]);
  let selectedId = null;
  let dirty = false;
  let leaving = false;
  let saving = false;
  let blockErrors = {}; // block id -> [messages], from the last failed save

  // ---------- Small helpers ----------

  // el('button', { type: 'button', class: 'x' }, 'Text', childNode)
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (value === false || value == null) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else node.setAttribute(key, value === true ? '' : value);
    });
    children.forEach((child) => {
      if (child != null) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'b' + Math.random().toString(36).slice(2, 12));
  const indexOfId = (id) => blocks.findIndex((b) => b.id === id);
  const blockById = (id) => blocks[indexOfId(id)] || null;

  // Reads a short message aloud to screen-reader users (the hidden aria-live line), e.g. 'Block moved'.
  function announce(message) {
    const live = $('pb-live');
    live.textContent = '';
    setTimeout(() => { live.textContent = message; }, 30);
  }

  let toastTimer = null;
  // A brief visible message in the corner, for people who can see the screen.
  function toast(message, isError) {
    const box = $('pb-toast');
    box.textContent = message;
    box.className = 'pb-toast' + (isError ? ' pb-toast--error' : '');
    box.setAttribute('role', isError ? 'alert' : 'status');
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, isError ? 9000 : 4000);
  }

  // Same rule as the server's slugify, so the address shown matches what is saved.
  function slugify(text) {
    return String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/g, '');
  }

  // Line icons for the element tiles (24x24, drawn with strokes).
  const ICONS = {
    hero: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 14h7M7 17h4"/><circle cx="16.5" cy="9" r="1.5"/>',
    heading: '<path d="M6 5v14M18 5v14M6 12h12"/>',
    text: '<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-7 8"/>',
    gallery: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    button: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>',
    quote: '<path d="M5 17c2-1 3-3 3-5H5V7h5v5c0 3-2 5-5 5zM14 17c2-1 3-3 3-5h-3V7h5v5c0 3-2 5-5 5z"/>',
    columns: '<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>',
    faq: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17v.5"/>',
    results: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    businesses: '<path d="M4 20V9l4-4 4 4v11M12 20v-8h8v8M3 20h18M7 12v2M7 16v1M16 15v2"/>',
    map: '<path d="M12 21s6-5.3 6-10a6 6 0 10-12 0c0 4.7 6 10 6 10z"/><circle cx="12" cy="11" r="2"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.9l7.6-3.8M8.2 13.1l7.6 3.8"/>',
    inquiry: '<path d="M4 6h16v10H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
    latest_posts: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  };
  const icon = (type) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[type] || ICONS.text}</svg>`;

  // Which tiles go under which heading in the Elements panel.
  const GROUPS = [
    ['Basic', ['heading', 'text', 'image', 'button', 'video', 'gallery', 'quote', 'columns', 'faq', 'hero']],
    ['SR&C sections', ['results', 'businesses', 'latest_posts', 'inquiry', 'map', 'share']],
  ];

  // Starter content, so a new element looks like something the moment it lands.
  const STARTERS = {
    heading: { text: 'Add your heading here' },
    text: { html: '<p>Add your text here. Select this element to change it.</p>' },
    button: { label: 'Button text', url: '/get-involved' },
    quote: { text: 'Add the quote here.' },
    columns: { left_html: '<p>Text for the left column.</p>', right_html: '<p>Text for the right column.</p>' },
    hero: { heading: 'Add your headline here' },
    faq: { items: [{ question: 'Add a question', answer: 'Add the answer.' }] },
  };

  // A new, empty block of one type, with each field set to its default from BLOCK_TYPES
  // (services/cms/blocks.js, sent to the page as data), so the server and the builder agree.
  function newBlock(typeKey) {
    const block = { id: uid(), type: typeKey, data: {} };
    Object.entries(types[typeKey].fields).forEach(([key, def]) => {
      if (def.kind === 'media_list' || def.kind === 'items') block.data[key] = [];
      else if (def.kind === 'number') block.data[key] = def.default !== undefined ? def.default : '';
      else block.data[key] = def.default !== undefined ? String(def.default) : '';
    });
    Object.assign(block.data, JSON.parse(JSON.stringify(STARTERS[typeKey] || {})));
    return block;
  }

  // ---------- Undo and redo ----------

  let history = [JSON.stringify(blocks)];
  let historyAt = 0;
  let historyTimer = null;

  // Undo history: a snapshot of the blocks after each change, up to 60, kept in memory only.
  function pushHistory() {
    clearTimeout(historyTimer);
    const snapshot = JSON.stringify(blocks);
    if (snapshot === history[historyAt]) return;
    history = history.slice(0, historyAt + 1);
    history.push(snapshot);
    if (history.length > 60) history.shift();
    historyAt = history.length - 1;
    paintUndo();
  }

  // Turns the Undo and Redo buttons on or off to match the history.
  function paintUndo() {
    if (readOnly) return;
    $('pb-undo').disabled = historyAt === 0;
    $('pb-redo').disabled = historyAt >= history.length - 1;
  }

  // Undo (step -1) or Redo (step +1): restores a snapshot and redraws the canvas.
  function travel(step) {
    clearTimeout(historyTimer);
    pushHistory();
    const to = historyAt + step;
    if (to < 0 || to >= history.length) return;
    historyAt = to;
    blocks = JSON.parse(history[historyAt]);
    if (selectedId && !blockById(selectedId)) selectedId = null;
    setDirty();
    paintUndo();
    paintLayers();
    showPanel();
    refreshCanvas(true);
    announce(step < 0 ? 'Undone.' : 'Redone.');
  }

  // ---------- Changes ----------

  function setDirty() {
    dirty = true;
    $('pb-saved').textContent = 'Unsaved changes';
  }

  // A change to what is on the page. `structural` (add, move, delete) is
  // recorded for undo at once; typing is recorded after a short pause.
  function changed(structural) {
    setDirty();
    if (structural) { pushHistory(); paintLayers(); refreshCanvas(true); } else {
      clearTimeout(historyTimer);
      historyTimer = setTimeout(pushHistory, 700);
      refreshCanvas(false);
    }
  }

  // ---------- The canvas (the real page in a frame) ----------

  const frame = $('pb-canvas');
  let doc = null; // the frame's document, once it has loaded
  let refreshTimer = null;
  let refreshSeq = 0;
  let previewMode = false;

  const pageTitle = () => $('f-title').value;

  // What the canvas needs to draw the page: the blocks, the title and the featured photo.
  function canvasPayload() {
    const payload = { blocks, title: pageTitle() };
    const featured = document.querySelector('input[name="featured_media_id"]');
    if (featured) payload.featured_media_id = featured.value;
    return payload;
  }

  // Redraws the canvas after a short pause (350 ms), so typing doesn't send a request per key.
  function refreshCanvas(now) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(doRefresh, now ? 0 : 350);
  }

  // Posts the blocks to .../canvas; the server draws them with the real public templates
  // and this swaps the new HTML into the iframe. Nothing is saved by this. The CSRF token
  // goes in a header because the body is JSON. refreshSeq drops answers that arrive late.
  async function doRefresh() {
    if (!doc) return;
    const seq = ++refreshSeq;
    try {
      const res = await fetch(data.canvasUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrf || '' },
        body: JSON.stringify(canvasPayload()),
      });
      if (!res.ok || res.redirected) throw new Error('canvas');
      const html = await res.text();
      if (seq !== refreshSeq) return; // a newer change is already on its way
      const next = new DOMParser().parseFromString(html, 'text/html');
      const main = doc.querySelector('main');
      const nextMain = next.querySelector('main');
      if (!main || !nextMain) throw new Error('canvas');
      const scroll = doc.scrollingElement.scrollTop;
      main.innerHTML = nextMain.innerHTML;
      // The page header changes when the first element is a photo banner.
      doc.body.classList.toggle('has-hero', next.body.classList.contains('has-hero'));
      doc.scrollingElement.scrollTop = scroll;
      decorate();
    } catch (error) {
      if (seq === refreshSeq) toast('The page picture could not be updated. Your changes are still here; check your connection.', true);
    }
  }

  const blockNodes = () => (doc ? [...doc.querySelectorAll('.pb-block')] : []);

  // Brings an element into view by scrolling the page inside the frame only.
  // (scrollIntoView would also nudge the builder window itself.)
  function reveal(id) {
    const node = id && nodeFor(id);
    if (!node) return;
    const view = doc.defaultView.innerHeight;
    const box = node.getBoundingClientRect();
    if (box.top >= 60 && box.bottom <= view - 20) return;
    const top = doc.scrollingElement.scrollTop + box.top - Math.max(60, (view - box.height) / 2);
    doc.scrollingElement.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }
  const nodeFor = (id) => (doc ? doc.querySelector(`.pb-block[data-pb-id="${CSS.escape(id)}"]`) : null);

  // Marks the selected element on the canvas and gives it its small toolbar.
  function decorate() {
    if (!doc) return;
    doc.body.classList.toggle('pb-preview', previewMode);
    doc.querySelectorAll('.pb-tools').forEach((n) => n.remove());
    blockNodes().forEach((node) => {
      const id = node.dataset.pbId;
      node.classList.toggle('is-selected', id === selectedId);
      node.classList.toggle('has-error', Boolean(blockErrors[id]));
    });
    const node = selectedId && nodeFor(selectedId);
    if (!node || readOnly || previewMode) return;
    const index = indexOfId(selectedId);
    const tools = doc.createElement('div');
    // Above the element so it never covers the content; inside when the
    // element is at the very top of the page, where there is no room above.
    const nearTop = node.getBoundingClientRect().top + doc.scrollingElement.scrollTop < 60;
    tools.className = 'pb-tools' + (nearTop ? ' pb-tools--inside' : '');
    const label = doc.createElement('span');
    label.className = 'pb-tools__label';
    label.textContent = node.dataset.pbLabel;
    label.draggable = true;
    label.title = 'Drag to move';
    label.addEventListener('dragstart', (e) => startDrag(e, { kind: 'move', id: selectedId }));
    label.addEventListener('dragend', endDrag);
    tools.appendChild(label);
    const button = (text, title, fn, disabled) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.disabled = Boolean(disabled);
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      tools.appendChild(b);
    };
    button('↑', 'Move up', () => moveBlock(selectedId, -1), index === 0);
    button('↓', 'Move down', () => moveBlock(selectedId, 1), index === blocks.length - 1);
    button('⧉', 'Duplicate', () => duplicateBlock(selectedId));
    button('✕', 'Delete', () => deleteBlock(selectedId));
    node.appendChild(tools);
  }

  // ---------- Drag and drop ----------

  let drag = null; // { kind: 'new', type } or { kind: 'move', id }
  let dropIndex = null;
  let dropLine = null;

  // Drag and drop: `what` is a new element from the palette or an existing block being moved.
  function startDrag(e, what) {
    drag = what;
    e.dataTransfer.effectAllowed = 'copyMove';
    // Firefox only starts a drag when some data is set.
    e.dataTransfer.setData('text/plain', what.type || what.id);
    document.body.classList.add('pb-dragging');
    if (doc) doc.body.classList.add('pb-dragging');
  }

  // Clears the drag state and the drop line, however the drag ended.
  function endDrag() {
    drag = null;
    dropIndex = null;
    document.body.classList.remove('pb-dragging');
    if (doc) doc.body.classList.remove('pb-dragging');
    if (dropLine) dropLine.remove();
    dropLine = null;
  }

  // Where a drop at this height would land: before the first element whose
  // middle is below the pointer, or at the end.
  function indexAt(clientY) {
    const nodes = blockNodes();
    for (let i = 0; i < nodes.length; i += 1) {
      const box = nodes[i].getBoundingClientRect();
      if (clientY < box.top + box.height / 2) return i;
    }
    return nodes.length;
  }

  // Draws the line on the canvas that shows where the element will land.
  function showDropLine(index) {
    const nodes = blockNodes();
    if (!dropLine) {
      dropLine = doc.createElement('div');
      dropLine.className = 'pb-drop-line';
      doc.body.appendChild(dropLine);
    }
    const scrollTop = doc.scrollingElement.scrollTop;
    let y;
    if (!nodes.length) {
      const end = doc.querySelector('[data-pb-end]');
      y = (end ? end.getBoundingClientRect().top : 120) + scrollTop;
    } else if (index >= nodes.length) y = nodes[nodes.length - 1].getBoundingClientRect().bottom + scrollTop;
    else y = nodes[index].getBoundingClientRect().top + scrollTop;
    dropLine.style.top = `${Math.round(y) - 2}px`;
  }

  // While dragging over the canvas, works out the drop position from the pointer.
  function onCanvasDragOver(e) {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = drag.kind === 'new' ? 'copy' : 'move';
    dropIndex = indexAt(e.clientY);
    showDropLine(dropIndex);
    // Scroll the page when the pointer nears the top or bottom of the frame.
    const h = doc.defaultView.innerHeight;
    if (e.clientY < 70) doc.scrollingElement.scrollTop -= 18;
    else if (e.clientY > h - 70) doc.scrollingElement.scrollTop += 18;
  }

  // Drop: insert the new element, or move the dragged block, at the shown position.
  function onCanvasDrop(e) {
    if (!drag) return;
    e.preventDefault();
    const at = dropIndex == null ? blocks.length : dropIndex;
    const what = drag;
    endDrag();
    if (what.kind === 'new') insertBlock(what.type, at);
    else {
      const from = indexOfId(what.id);
      if (from === -1) return;
      const to = at > from ? at - 1 : at;
      if (to === from) return;
      const [moved] = blocks.splice(from, 1);
      blocks.splice(to, 0, moved);
      changed(true);
      announce(`${types[moved.type].label} moved to position ${to + 1} of ${blocks.length}.`);
    }
  }

  // ---------- Element actions ----------

  function insertBlock(typeKey, at) {
    if (readOnly || !types[typeKey]) return;
    const block = newBlock(typeKey);
    const index = Math.max(0, Math.min(at == null ? blocks.length : at, blocks.length));
    blocks.splice(index, 0, block);
    selectedId = block.id;
    changed(true);
    showPanel(true);
    announce(`${types[typeKey].label} added at position ${index + 1} of ${blocks.length}.`);
    setTimeout(() => reveal(block.id), 450);
  }

  // Keyboard alternative to dragging: move a block up or down one place (WCAG 2.2 asks for
  // a way to do every drag without dragging).
  function moveBlock(id, step) {
    const from = indexOfId(id);
    const to = from + step;
    if (from === -1 || to < 0 || to >= blocks.length) return;
    const [moved] = blocks.splice(from, 1);
    blocks.splice(to, 0, moved);
    changed(true);
    announce(`Moved to position ${to + 1} of ${blocks.length}.`);
  }

  function duplicateBlock(id) {
    const from = indexOfId(id);
    if (from === -1) return;
    const copy = JSON.parse(JSON.stringify(blocks[from]));
    copy.id = uid();
    blocks.splice(from + 1, 0, copy);
    selectedId = copy.id;
    changed(true);
    showPanel();
    announce(`${types[copy.type].label} duplicated.`);
  }

  function deleteBlock(id) {
    const from = indexOfId(id);
    if (from === -1) return;
    const label = types[blocks[from].type].label;
    blocks.splice(from, 1);
    delete blockErrors[id];
    if (selectedId === id) selectedId = null;
    changed(true);
    showPanel();
    toast(`${label} deleted. Press Undo to bring it back.`);
    announce(`${label} deleted.`);
  }

  // Selects a block: outlines it on the canvas, highlights it in Layers and opens its
  // settings in the left panel.
  function select(id, focusPanel) {
    selectedId = id;
    decorate();
    paintLayers();
    showPanel(focusPanel);
  }

  // ---------- Left panel ----------

  const panelMain = $('pb-panel-main');
  const panelBlock = $('pb-panel-block');

  // Shows the selected element's settings, or the tabs when nothing is selected.
  function showPanel(focus) {
    const block = selectedId && blockById(selectedId);
    panelMain.hidden = Boolean(block);
    panelBlock.hidden = !block;
    if (!block) return;
    const type = types[block.type];
    $('pb-block-title').textContent = type.label;
    $('pb-block-hint').textContent = type.hint;
    const errors = $('pb-block-errors');
    errors.textContent = '';
    (blockErrors[block.id] || []).forEach((m) => errors.appendChild(el('li', { text: m })));
    const fields = $('pb-block-fields');
    fields.textContent = '';
    const keys = Object.keys(type.fields);
    if (!keys.length) fields.appendChild(el('p', { class: 'pb-help', text: 'Nothing to fill in. This section keeps itself up to date.' }));
    keys.forEach((key) => fields.appendChild(field(type.fields[key], block.data, key, 'b-' + block.id)));
    const actions = $('pb-block-actions');
    actions.textContent = '';
    if (!readOnly) {
      const dup = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text: 'Duplicate' });
      const del = el('button', { type: 'button', class: 'pb-btn pb-btn--small pb-btn--danger', text: 'Delete' });
      dup.addEventListener('click', () => duplicateBlock(block.id));
      del.addEventListener('click', () => deleteBlock(block.id));
      actions.append(dup, del);
    }
    if (focus) {
      const first = fields.querySelector('input:not([type=hidden]), textarea, select, [contenteditable=true]');
      if (first && !readOnly) first.focus(); else $('pb-block-title').focus();
    }
  }

  $('pb-block-back').addEventListener('click', () => { select(null); $('tab-elements').focus(); });

  // Tabs
  const tabs = [...document.querySelectorAll('.pb-tabs [role=tab]')];
  // Switches the left panel between Elements, Layers and Page (a proper ARIA tab list).
  function openTab(tab) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => openTab(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      openTab(next);
      next.focus();
    });
  });

  // Elements palette
  function paintPalette() {
    const root = $('pb-palette');
    if (!root) return;
    GROUPS.forEach(([name, keys]) => {
      const grid = el('div', { class: 'pb-tiles' });
      keys.filter((k) => types[k]).forEach((key) => {
        const tile = el('button', { type: 'button', class: 'pb-tile', draggable: 'true', 'data-type': key, title: types[key].hint, 'data-search': (types[key].label + ' ' + types[key].hint).toLowerCase() },
          el('span', { class: 'pb-tile__icon', html: icon(key) }),
          el('span', { class: 'pb-tile__name', text: types[key].label }));
        tile.addEventListener('dragstart', (e) => startDrag(e, { kind: 'new', type: key }));
        tile.addEventListener('dragend', endDrag);
        // A click adds it under the selected element (or at the end), for
        // keyboards, touch screens and anyone who prefers not to drag.
        tile.addEventListener('click', () => {
          const at = selectedId ? indexOfId(selectedId) + 1 : blocks.length;
          insertBlock(key, at);
        });
        grid.appendChild(tile);
      });
      root.appendChild(el('section', { class: 'pb-group' }, el('h3', { class: 'pb-h3', text: name }), grid));
    });
    $('pb-search').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      root.querySelectorAll('.pb-tile').forEach((t) => { t.hidden = Boolean(q) && !t.dataset.search.includes(q); });
      root.querySelectorAll('.pb-group').forEach((g) => { g.hidden = !g.querySelector('.pb-tile:not([hidden])'); });
    });
  }

  // Layers: the page as a list, for selecting and moving without dragging.
  function summaryOf(block) {
    const d = block.data;
    const text = d.text || d.heading || d.label || d.caption || (d.html || d.left_html || '').replace(/<[^>]+>/g, ' ') || (d.items && d.items[0] && d.items[0].question) || '';
    return String(text).replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  // The Layers list: every block in order, so blocks can be found, selected and moved
  // without the mouse.
  function paintLayers() {
    const list = $('pb-layers');
    list.textContent = '';
    if (!blocks.length) list.appendChild(el('li', { class: 'pb-help', text: 'Nothing on the page yet.' }));
    blocks.forEach((block, i) => {
      const type = types[block.type];
      const pick = el('button', { type: 'button', class: 'pb-layer__pick', 'aria-current': block.id === selectedId ? 'true' : false },
        el('span', { class: 'pb-layer__icon', html: icon(block.type) }),
        el('span', {}, el('strong', { text: type.label }), el('small', { text: summaryOf(block) })));
      pick.addEventListener('click', () => {
        select(block.id, true);
        reveal(block.id);
      });
      const li = el('li', { class: 'pb-layer' + (blockErrors[block.id] ? ' has-error' : '') }, pick);
      if (!readOnly) {
        const up = el('button', { type: 'button', class: 'pb-icon pb-icon--small', 'aria-label': `Move ${type.label} ${i + 1} up`, title: 'Move up', text: '↑' });
        const down = el('button', { type: 'button', class: 'pb-icon pb-icon--small', 'aria-label': `Move ${type.label} ${i + 1} down`, title: 'Move down', text: '↓' });
        up.disabled = i === 0;
        down.disabled = i === blocks.length - 1;
        up.addEventListener('click', () => { moveBlock(block.id, -1); focusLayer(block.id, 'up'); });
        down.addEventListener('click', () => { moveBlock(block.id, 1); focusLayer(block.id, 'down'); });
        li.append(up, down);
      }
      li.dataset.id = block.id;
      list.appendChild(li);
    });
  }

  // Keeps keyboard focus on the moved block's row after it moves in the Layers list.
  function focusLayer(id, dir) {
    const li = $('pb-layers').querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!li) return;
    const buttons = li.querySelectorAll('.pb-icon');
    const want = dir === 'up' ? buttons[0] : buttons[1];
    (want && !want.disabled ? want : li.querySelector('.pb-layer__pick')).focus();
  }

  // ---------- Photos ----------

  // The photo list comes from the media library. Fetched once, when first needed.
  const media = { state: 'idle', list: [], byId: {}, waiting: [] };

  function loadMedia() {
    if (media.state === 'loading' || media.state === 'ok') return;
    media.state = 'loading';
    fetch('/admin/media/picker.json', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then((res) => { if (!res.ok || res.redirected) throw new Error('unavailable'); return res.json(); })
      .then((items) => {
        if (!Array.isArray(items)) throw new Error('unavailable');
        media.list = items;
        items.forEach((item) => { media.byId[item.media_id] = item; });
        media.state = 'ok';
      })
      .catch(() => { media.state = 'failed'; })
      .then(() => { const waiting = media.waiting; media.waiting = []; waiting.forEach((fn) => fn()); });
  }

  function withMedia(fn) {
    if (media.state === 'ok' || media.state === 'failed') return fn();
    media.waiting.push(fn);
    loadMedia();
  }

  const picker = $('picker');
  let pickerOpener = null;

  // accept is 'image' (default) or 'video'. Only items switched on in the media
  // library, with consent if they show people, are offered.
  function openPicker(onPick, opener, accept) {
    const wanted = accept === 'video' ? 'video' : 'image';
    const word = wanted === 'video' ? 'video' : 'photo';
    if (typeof picker.showModal !== 'function') return;
    pickerOpener = opener;
    const grid = $('picker-grid');
    const msg = $('picker-msg');
    grid.textContent = '';
    msg.textContent = 'Loading...';
    if (media.state === 'failed') media.state = 'idle'; // try again each time
    picker.showModal();
    withMedia(() => {
      if (media.state === 'failed') { msg.textContent = "The media library isn't available right now."; return; }
      const ofKind = media.list.filter((item) => (item.kind || 'image') === wanted);
      const offered = ofKind.filter((item) => item.available !== false);
      const held = ofKind.length - offered.length;
      const heldNote = held ? ` ${held} more ${held === 1 ? 'is' : 'are'} switched off or waiting for consent in the media library.` : '';
      if (!offered.length) { msg.textContent = `No ${word}s are ready to use yet. Add or switch some on in the media library, then come back.${heldNote}`; return; }
      msg.textContent = `Choose one ${word}.${heldNote}`;
      offered.forEach((item) => {
        const button = el('button', { type: 'button', class: 'pb-picker__item' },
          item.thumb ? el('img', { src: item.thumb, alt: '', width: 120, height: 90, loading: 'lazy' }) : el('span', { class: 'pb-thumb-missing', text: '▶ Video' }),
          el('span', { text: item.alt || 'Item ' + item.media_id }));
        button.addEventListener('click', () => { picker.close(); onPick(item.media_id); });
        grid.appendChild(button);
      });
    });
  }
  $('picker-close').addEventListener('click', () => picker.close());
  picker.addEventListener('close', () => { if (pickerOpener) pickerOpener.focus(); });

  function thumbFor(id) {
    const item = media.byId[id];
    if (item && item.thumb) return el('img', { src: item.thumb, alt: item.alt || '', width: 64, height: 48, loading: 'lazy' });
    if (item) return el('span', { class: 'pb-thumb-missing', text: '▶ ' + (item.alt || 'Video') });
    return el('span', { class: 'pb-thumb-missing', text: '#' + id });
  }

  // One photo: thumbnail, Choose, Remove. `name` makes it a field of the Page form.
  function mediaChooser(value, name, onChange, label, accept) {
    const word = accept === 'video' ? 'video' : 'photo';
    const root = el('div', { class: 'pb-media' });
    const input = name ? el('input', { type: 'hidden', name, value: value || '' }) : null;
    let current = value || '';
    function paint() {
      root.textContent = '';
      if (input) root.appendChild(input);
      const slot = el('span', { class: 'pb-media__thumb' });
      root.appendChild(slot);
      if (current) {
        slot.appendChild(thumbFor(current));
        withMedia(() => { if (media.state === 'ok') { slot.textContent = ''; slot.appendChild(thumbFor(current)); } });
      }
      if (readOnly) return;
      const choose = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text: (current ? 'Change ' : 'Choose ') + word, 'aria-label': (current ? 'Change ' : 'Choose ') + word + ': ' + label });
      choose.addEventListener('click', () => openPicker((id) => { current = id; if (input) input.value = id; onChange(id); paint(); }, choose, accept));
      root.appendChild(choose);
      if (current) {
        const clear = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text: 'Remove', 'aria-label': 'Remove ' + word + ': ' + label });
        clear.addEventListener('click', () => { current = ''; if (input) input.value = ''; onChange(''); paint(); });
        root.appendChild(clear);
      }
    }
    paint();
    return root;
  }

  // Several photos (the gallery).
  function mediaList(ids, max, onChange, label) {
    const root = el('div', { class: 'pb-media-list' });
    function paint() {
      root.textContent = '';
      const row = el('ul', { class: 'pb-chips' });
      ids.forEach((id, index) => {
        const remove = el('button', { type: 'button', class: 'pb-chip__x', text: '✕', 'aria-label': `Remove photo ${index + 1} of ${ids.length}` });
        remove.addEventListener('click', () => { ids.splice(index, 1); onChange(ids); paint(); });
        row.appendChild(el('li', { class: 'pb-chip' }, thumbFor(id), readOnly ? null : remove));
      });
      root.appendChild(ids.length ? row : el('p', { class: 'pb-help', text: 'No photos chosen yet.' }));
      if (readOnly) return;
      const add = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text: '+ Add photo', 'aria-label': 'Add a photo to ' + label });
      add.disabled = ids.length >= max;
      add.addEventListener('click', () => openPicker((id) => { if (!ids.includes(id) && ids.length < max) ids.push(id); onChange(ids); paint(); }, add));
      root.appendChild(add);
    }
    paint();
    if (ids.length) withMedia(() => { if (media.state === 'ok') paint(); });
    return root;
  }

  // ---------- Rich text ----------

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* the server turns <div> into <p> */ }

  // Tidies rich text before it is stored. The server cleans it again with sanitize-html.
  function cleanRich(html, node) {
    if (!node.textContent.trim() && !node.querySelector('li')) return '';
    return /^\s*<(p|ul|ol|h3)[\s>]/i.test(html) ? html : '<p>' + html + '</p>';
  }

  function richText(labelId, value, onChange) {
    const wrap = el('div', { class: 'pb-rich' });
    const editor = el('div', { class: 'pb-rich__area', contenteditable: readOnly ? 'false' : 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelId, tabindex: '0' });
    editor.innerHTML = value || '';
    let saved = null; // the selection, kept while a toolbar button has focus
    const update = () => onChange(cleanRich(editor.innerHTML, editor));
    if (!readOnly) {
      const bar = el('div', { class: 'pb-rich__bar', role: 'toolbar', 'aria-label': 'Text formatting' });
      [['B', 'Bold', 'bold'], ['I', 'Italic', 'italic'], ['Link', 'Link', 'link'], ['• List', 'Bulleted list', 'insertUnorderedList'], ['1. List', 'Numbered list', 'insertOrderedList']].forEach(([text, name, command]) => {
        const b = el('button', { type: 'button', text, 'aria-label': name, title: name });
        b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
        b.addEventListener('click', () => {
          editor.focus();
          if (saved) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(saved); }
          if (command === 'link') {
            let url = window.prompt('Link address. Start with https:// for another site, or / for a page on this site.');
            if (url === null) return;
            url = url.trim();
            if (!url) document.execCommand('unlink');
            else if (/^(https?:\/\/\S+|mailto:\S+|tel:[+\d\s()-]+|\/(?!\/)\S*)$/i.test(url)) document.execCommand('createLink', false, url);
            else { toast('That link cannot be used. Start it with https://, mailto:, tel: or /.', true); return; }
          } else document.execCommand(command);
          update();
        });
        bar.appendChild(b);
      });
      wrap.appendChild(bar);
      editor.addEventListener('blur', () => {
        const sel = window.getSelection();
        if (sel.rangeCount && editor.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange();
      });
      // Pasted text arrives plain: no fonts or colours from Word or a website.
      editor.addEventListener('paste', (e) => {
        e.preventDefault();
        document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
      });
    }
    editor.addEventListener('input', update);
    wrap.appendChild(editor);
    return wrap;
  }

  // ---------- Fields ----------

  // One labelled field of an element. `obj[key]` holds the value.
  function field(def, obj, key, base) {
    const id = base + '-' + key;
    const wrap = el('div', { class: 'pb-field' });
    const labelText = def.label + (def.required ? ' (required)' : '');
    const onChange = (v) => { obj[key] = v; changed(false); };

    if (def.kind === 'richtext') {
      wrap.append(el('span', { class: 'pb-label', id: id + '-label', text: labelText }), richText(id + '-label', obj[key], onChange));
    } else if (def.kind === 'media') {
      wrap.append(el('span', { class: 'pb-label', text: labelText }), mediaChooser(obj[key], null, (v) => { obj[key] = v; changed(true); }, def.label, def.accept));
    } else if (def.kind === 'media_list') {
      if (!Array.isArray(obj[key])) obj[key] = [];
      wrap.append(el('span', { class: 'pb-label', text: labelText }), mediaList(obj[key], def.max || 12, () => changed(true), def.label));
    } else if (def.kind === 'items') {
      wrap.append(el('span', { class: 'pb-label', text: labelText }), itemsEditor(def, obj, key, id));
    } else {
      wrap.appendChild(el('label', { for: id, text: labelText }));
      let input;
      if (def.kind === 'textarea') input = el('textarea', { id, rows: 4, maxlength: def.max || false });
      else if (def.kind === 'select') {
        input = el('select', { id });
        Object.entries(def.options).forEach(([value, text]) => input.appendChild(el('option', { value, text })));
      } else if (def.kind === 'number') input = el('input', { id, type: 'number', min: def.min, max: def.max, step: 1 });
      else input = el('input', { id, type: 'text', maxlength: def.max || false, inputmode: def.kind === 'url' ? 'url' : false, autocomplete: 'off', placeholder: def.kind === 'url' ? (def.videoOnly ? 'https://www.youtube.com/watch?v=...' : 'https://... or /page') : false });
      input.value = obj[key] == null ? '' : obj[key];
      input.disabled = readOnly;
      input.addEventListener('input', () => onChange(input.value));
      input.addEventListener('change', () => onChange(input.value));
      wrap.appendChild(input);
      if (def.kind === 'url') wrap.appendChild(el('p', { class: 'pb-help', text: def.videoOnly ? 'Copy the address from the YouTube or Vimeo page.' : 'A full address starting with https://, or / for a page on this site.' }));
    }
    return wrap;
  }

  // A repeating list of small forms (questions and answers).
  function itemsEditor(def, obj, key, base) {
    const root = el('div', { class: 'pb-items' });
    if (!Array.isArray(obj[key])) obj[key] = [];
    const items = obj[key];
    const max = def.max || 20;
    function paint(focusLast) {
      root.textContent = '';
      items.forEach((item, index) => {
        const card = el('div', { class: 'pb-item' }, el('p', { class: 'pb-item__title', text: 'Item ' + (index + 1) }));
        Object.keys(def.fields).forEach((k) => card.appendChild(field(def.fields[k], item, k, base + '-' + index)));
        if (!readOnly) {
          const row = el('div', { class: 'pb-item__actions' });
          const mk = (text, label, fn, disabled) => {
            const b = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text, 'aria-label': label });
            b.disabled = Boolean(disabled);
            b.addEventListener('click', fn);
            row.appendChild(b);
          };
          const swap = (to) => { const [it] = items.splice(index, 1); items.splice(to, 0, it); changed(true); paint(); };
          mk('↑', `Move item ${index + 1} up`, () => swap(index - 1), index === 0);
          mk('↓', `Move item ${index + 1} down`, () => swap(index + 1), index === items.length - 1);
          mk('Remove', `Remove item ${index + 1}`, () => { items.splice(index, 1); changed(true); paint(); });
          card.appendChild(row);
        }
        root.appendChild(card);
      });
      if (!readOnly) {
        const add = el('button', { type: 'button', class: 'pb-btn pb-btn--small', text: '+ Add another', 'aria-label': 'Add another to ' + def.label });
        add.disabled = items.length >= max;
        add.addEventListener('click', () => {
          const blank = {};
          Object.keys(def.fields).forEach((k) => { blank[k] = ''; });
          items.push(blank);
          changed(true);
          paint(true);
        });
        root.appendChild(add);
      }
      if (focusLast) {
        const inputs = root.querySelectorAll('.pb-item:last-of-type input, .pb-item:last-of-type textarea');
        if (inputs[0]) inputs[0].focus();
      }
    }
    paint();
    return root;
  }

  // ---------- Page settings (title, address, search) ----------

  const pageForm = $('pb-page-form');
  const titleInput = $('f-title');
  const slugField = $('f-slug');
  const seoTitle = $('f-seo-title');
  const metaField = $('f-meta');
  let slugFollowsTitle = !data.hadPublished && slugField.value === slugify(titleInput.value);

  // Live character counts under the SEO fields (e.g. 70 for the title).
  function updateCounts() {
    document.querySelectorAll('[data-count-for]').forEach((p) => {
      const n = $(p.getAttribute('data-count-for')).value.length;
      const limit = Number(p.getAttribute('data-limit'));
      p.textContent = `${n} of ${limit} characters` + (n > limit ? '. Google may cut the end off.' : '');
      p.classList.toggle('pb-count--over', n > limit);
    });
  }

  // Redraws the Google-result preview from the title, address and description fields.
  function updateGoogle() {
    $('g-title').textContent = seoTitle.value.trim() || `${titleInput.value.trim()} | ${data.siteName}`;
    $('g-url').textContent = window.location.host + data.livePrefix + slugField.value;
    $('g-desc').textContent = metaField.value.trim() || 'No description yet. Google will pick some text from the page.';
  }

  titleInput.addEventListener('input', () => {
    if (slugFollowsTitle) slugField.value = slugify(titleInput.value);
    $('pb-name').textContent = titleInput.value || 'Untitled';
    updateGoogle();
    refreshCanvas(false); // the title is the page's main heading
  });
  slugField.addEventListener('input', () => { slugFollowsTitle = false; updateGoogle(); });
  [seoTitle, metaField].forEach((n) => n.addEventListener('input', () => { updateCounts(); updateGoogle(); }));
  pageForm.addEventListener('input', setDirty);
  pageForm.addEventListener('change', setDirty);
  pageForm.addEventListener('submit', (e) => { e.preventDefault(); save('draft'); });

  document.querySelectorAll('[data-media-mount]').forEach((mount) => {
    const name = mount.getAttribute('data-media-mount');
    const value = mount.getAttribute('data-value');
    mount.appendChild(mediaChooser(value ? Number(value) : '', name, () => { setDirty(); if (name === 'featured_media_id') refreshCanvas(true); }, mount.getAttribute('data-label')));
  });

  // ---------- Saving and publishing ----------

  function payloadFor(action) {
    const payload = {};
    new FormData(pageForm).forEach((value, key) => {
      if (key === 'category_ids') (payload.category_ids = payload.category_ids || []).push(value);
      else payload[key] = value;
    });
    // Menu tick boxes go as true or false, so "not ticked" is never mistaken
    // for "not sent" (the classic editor does not send them at all).
    pageForm.querySelectorAll('[data-flag]').forEach((box) => { payload[box.dataset.flag] = box.checked; });
    payload.blocks = blocks;
    payload.action = action;
    return payload;
  }

  // Removes the error messages from the last failed save.
  function clearErrors() {
    blockErrors = {};
    $('pb-errors').hidden = true;
    $('pb-errors').textContent = '';
    pageForm.querySelectorAll('[data-error-for]').forEach((p) => { p.hidden = true; p.textContent = ''; });
    pageForm.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid'));
  }

  // Shows what stopped a save: a list at the top of the page area, a red
  // outline on each element with a problem, and the message in its settings.
  function showErrors(errors) {
    clearErrors();
    const box = $('pb-errors');
    const list = el('ul');
    errors.forEach((err) => {
      const block = err.block ? blocks[err.block - 1] : null;
      let jump = null;
      if (block) {
        (blockErrors[block.id] = blockErrors[block.id] || []).push(err.message);
        jump = () => { select(block.id, true); reveal(block.id); };
      } else if (err.field) {
        const slot = pageForm.querySelector(`[data-error-for="${err.field}"]`);
        const input = pageForm.querySelector(`[name="${err.field}"]`);
        if (slot) { slot.hidden = false; slot.textContent = err.message; }
        if (input) { input.setAttribute('aria-invalid', 'true'); jump = () => { select(null); openTab($('tab-page')); input.focus(); }; }
      }
      const text = (block ? `${types[block.type].label} (element ${err.block}): ` : '') + err.message;
      if (jump) {
        const b = el('button', { type: 'button', class: 'pb-linkish', text });
        b.addEventListener('click', jump);
        list.appendChild(el('li', {}, b));
      } else list.appendChild(el('li', { text }));
    });
    box.append(el('p', { text: `Not saved. ${errors.length} ${errors.length === 1 ? 'thing needs' : 'things need'} fixing:` }), list);
    box.hidden = false;
    box.focus();
    decorate();
    paintLayers();
    showPanel();
  }

  // Disables Save and Publish while a save is on its way, so it can't be sent twice.
  function setBusy(busy) {
    ['pb-save', 'pb-publish'].forEach((id) => { if ($(id)) $(id).disabled = busy; });
  }

  // Save (draft) or Publish: posts the whole page as JSON to .../save (routes/admin/cms.js).
  // The server checks every block again; if it refuses, its messages are shown on the
  // blocks they belong to. Publishing also saves a numbered version.
  async function save(action) {
    if (saving || readOnly) return false;
    saving = true;
    setBusy(true);
    $('pb-saved').textContent = action === 'publish' ? 'Publishing…' : 'Saving…';
    let ok = false;
    try {
      const res = await fetch(data.saveUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': data.csrf || '' },
        body: JSON.stringify(payloadFor(action)),
      });
      if (res.redirected || !/json/.test(res.headers.get('Content-Type') || '')) throw new Error('signed-out');
      const body = await res.json();
      if (!body.ok) {
        showErrors(body.errors || [{ message: 'Something went wrong.' }]);
        $('pb-saved').textContent = 'Not saved';
      } else {
        clearErrors();
        decorate();
        paintLayers();
        dirty = false;
        ok = true;
        if (body.redirect) { // published: reload to show the new status and version
          leaving = true;
          window.location.href = body.redirect;
          return true;
        }
        if (body.entry) {
          slugField.value = body.entry.slug;
          $('pb-changes').hidden = !body.entry.unpublished_changes;
        }
        $('pb-saved').textContent = 'Saved ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        updateGoogle();
      }
    } catch (err) {
      $('pb-saved').textContent = 'Not saved';
      toast(err.message === 'signed-out'
        ? 'Your sign-in may have ended, so nothing was saved. Sign in again in a new tab, then press Save. Your work is still here.'
        : 'The server could not be reached, so nothing was saved. Your work is still here. Check your connection and press Save again.', true);
    }
    saving = false;
    setBusy(false);
    return ok;
  }

  // ---------- Top bar ----------

  function setPreview(on) {
    previewMode = on;
    document.body.classList.toggle('pb--preview', on);
    $('pb-mode-design').setAttribute('aria-pressed', String(!on));
    $('pb-mode-preview').setAttribute('aria-pressed', String(on));
    decorate();
  }
  $('pb-mode-design').addEventListener('click', () => setPreview(false));
  $('pb-mode-preview').addEventListener('click', () => setPreview(true));

  document.querySelectorAll('[data-device]').forEach((button) => {
    button.addEventListener('click', () => {
      $('pb-frame').dataset.device = button.dataset.device;
      document.querySelectorAll('[data-device]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    });
  });

  if (!readOnly) {
    $('pb-save').addEventListener('click', () => save('draft'));
    $('pb-publish').addEventListener('click', () => save('publish'));
    $('pb-undo').addEventListener('click', () => travel(-1));
    $('pb-redo').addEventListener('click', () => travel(1));
  }

  const moreBtn = $('pb-more-btn');
  const moreMenu = $('pb-more-menu');
  const toggleMore = (open) => { moreMenu.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); };
  moreBtn.addEventListener('click', () => toggleMore(moreMenu.hidden));
  document.addEventListener('click', (e) => { if (!e.target.closest('.pb-more')) toggleMore(false); });

  $('pb-open-preview').addEventListener('click', async () => {
    toggleMore(false);
    const tab = window.open('about:blank', '_blank');
    if (!dirty || readOnly || (await save('draft'))) { if (tab) tab.location.href = data.previewUrl; } else if (tab) tab.close();
  });

  document.querySelectorAll('form[data-confirm]').forEach((f) => {
    f.addEventListener('submit', (e) => {
      if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault(); else leaving = true;
    });
  });

  // Keyboard shortcuts: Ctrl/Cmd+S saves, Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z redoes.
  // Ignored while typing in a field, so normal text editing isn't hijacked.
  function onKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    const typing = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable=true]');
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save('draft'); return; }
    if (readOnly) return;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (e.key === 'Escape' && !picker.open) { if (!moreMenu.hidden) toggleMore(false); else if (selectedId) select(null); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !typing && e.target.closest && !e.target.closest('button, a')) { e.preventDefault(); deleteBlock(selectedId); }
  }
  document.addEventListener('keydown', onKey);

  window.addEventListener('beforeunload', (e) => {
    if (dirty && !leaving) { e.preventDefault(); e.returnValue = ''; }
  });

  // ---------- Start-up ----------

  // Wires the frame's page once it has loaded: clicks select, drags drop.
  function wireCanvas() {
    doc = frame.contentDocument;
    if (!doc || !doc.querySelector('main')) return;
    doc.addEventListener('click', (e) => {
      e.preventDefault(); // links and buttons on the page do nothing while building
      if (previewMode) return;
      const node = e.target.closest('.pb-block');
      if (e.target.closest('.pb-tools')) return;
      select(node ? node.dataset.pbId : null, false);
    }, true);
    doc.addEventListener('submit', (e) => e.preventDefault(), true);
    doc.addEventListener('dragover', onCanvasDragOver);
    doc.addEventListener('drop', onCanvasDrop);
    doc.addEventListener('keydown', onKey);
    decorate();
    // Anything changed before the frame finished loading is drawn now.
    if (dirty) refreshCanvas(true);
  }
  frame.addEventListener('load', wireCanvas);
  if (frame.contentDocument && frame.contentDocument.readyState === 'complete') wireCanvas();

  paintPalette();
  paintLayers();
  paintUndo();
  updateCounts();
  updateGoogle();
  if (data.notice) toast(data.notice);
}());
