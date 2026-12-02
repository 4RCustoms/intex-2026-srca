// The page and blog editor. Plain browser JavaScript, no build step.
//
// The blocks live in one array (`blocks`). Typing changes that array and a
// hidden input; adding, deleting and moving blocks changes the page without a
// reload. Save draft and Publish send everything to the server as JSON (a
// long page is bigger than the site's 20 KB form limit), and the server
// checks it again with validateBlocks. Errors come back and are shown beside
// the block they belong to.
(function () {
  'use strict';

  var dataEl = document.getElementById('editor-data');
  if (!dataEl) return;
  var data = JSON.parse(dataEl.textContent);
  var types = data.blockTypes;
  var readOnly = data.readOnly;
  var blocks = data.blocks.slice();
  var dirty = false;
  var leaving = false; // true while a confirmed form is sending the visitor away

  var form = document.getElementById('editor-form');
  var list = document.getElementById('block-list');
  var hidden = document.getElementById('blocks-json');
  var notice = document.getElementById('ed-notice');
  var summary = document.getElementById('ed-summary');
  var live = document.getElementById('ed-live');
  var emptyState = document.getElementById('ed-empty');

  // ---- small helpers ------------------------------------------------------

  // Builds an element: el('button', { type: 'button', class: 'x' }, 'Text', childNode)
  function el(tag, attrs) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      var value = attrs[key];
      if (value === false || value == null) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value === true ? '' : value);
    });
    for (var i = 2; i < arguments.length; i += 1) {
      var child = arguments[i];
      if (child == null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  // Reads a message aloud to screen-reader users through the hidden aria-live line.
  function announce(message) {
    live.textContent = '';
    // A short pause makes screen readers say the same sentence twice in a row.
    setTimeout(function () { live.textContent = message; }, 30);
  }

  // Shows 'Saved', 'Published' or a problem in the one notice area at the top.
  function flash(message, isError) {
    notice.hidden = false;
    notice.textContent = message;
    notice.className = isError ? 'ed-error' : 'ed-notice';
    notice.setAttribute('role', isError ? 'alert' : 'status');
  }

  // A unique id for a new block, so the server and revisions can track it.
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'b' + Math.random().toString(36).slice(2, 12);
  }

  // Same rule as the server's slugify, so the address preview matches what is saved.
  function slugify(text) {
    return String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/g, '');
  }

  // Keeps the hidden blocks_json input in step with `blocks`, so the form always holds the page.
  function syncHidden() {
    hidden.value = JSON.stringify(blocks);
  }

  // Remembers there are unsaved changes, so leaving the page asks first.
  function markDirty() {
    dirty = true;
    syncHidden();
  }

  // ---- photos -------------------------------------------------------------

  // The photo list comes from the media library (another part of the site).
  // It is fetched once, only when a photo is shown or chosen.
  var media = { state: 'idle', list: [], byId: {}, waiting: [] };

  function loadMedia() {
    if (media.state === 'loading' || media.state === 'ok') return;
    media.state = 'loading';
    fetch('/admin/media/picker.json', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok || res.redirected) throw new Error('unavailable');
        return res.json();
      })
      .then(function (items) {
        if (!Array.isArray(items)) throw new Error('unavailable');
        media.list = items;
        items.forEach(function (item) { media.byId[item.media_id] = item; });
        media.state = 'ok';
      })
      .catch(function () { media.state = 'failed'; })
      .then(function () {
        var callbacks = media.waiting;
        media.waiting = [];
        callbacks.forEach(function (fn) { fn(); });
      });
  }

  // Runs `fn` now if the list is known, otherwise after it loads.
  function withMedia(fn) {
    if (media.state === 'ok' || media.state === 'failed') return fn();
    media.waiting.push(fn);
    loadMedia();
  }

  var picker = document.getElementById('picker');
  var pickerGrid = document.getElementById('picker-grid');
  var pickerMsg = document.getElementById('picker-msg');
  var pickerOpener = null;

  // accept is 'image' (default) or 'video'. Only items switched on in the media
  // library, with consent if they show people, are offered.
  function openPicker(onPick, opener, accept) {
    var wanted = accept === 'video' ? 'video' : 'image';
    var word = wanted === 'video' ? 'video' : 'photo';
    if (!picker || typeof picker.showModal !== 'function') return;
    pickerOpener = opener;
    pickerGrid.textContent = '';
    pickerMsg.textContent = 'Loading...';
    // A failed load is tried again each time the picker opens (the library may be back).
    if (media.state === 'failed') media.state = 'idle';
    picker.showModal();
    withMedia(function () {
      if (media.state === 'failed') {
        pickerMsg.textContent = "The media library isn't available yet";
        return;
      }
      var ofKind = media.list.filter(function (item) { return (item.kind || 'image') === wanted; });
      var offered = ofKind.filter(function (item) { return item.available !== false; });
      var held = ofKind.length - offered.length;
      var heldNote = held ? ' ' + held + ' more ' + (held === 1 ? 'is' : 'are') + ' switched off or waiting for consent in the media library.' : '';
      if (!offered.length) {
        pickerMsg.textContent = '';
        pickerMsg.appendChild(document.createTextNode('No ' + word + 's are ready to use yet.' + heldNote + ' '));
        pickerMsg.appendChild(el('a', { href: '/admin/media', text: 'Open the media library.' }));
        return;
      }
      pickerMsg.textContent = 'Choose one ' + word + '.' + heldNote;
      offered.forEach(function (item) {
        var button = el('button', { type: 'button', class: 'ed-picker__item' },
          item.thumb ? el('img', { src: item.thumb, alt: '', width: 120, height: 90, loading: 'lazy' }) : el('span', { class: 'ed-thumb-missing', text: '▶ Video' }),
          el('span', { class: 'ed-picker__alt', text: item.alt || 'Item ' + item.media_id }));
        button.addEventListener('click', function () {
          picker.close();
          onPick(item.media_id);
        });
        pickerGrid.appendChild(button);
      });
    });
  }

  if (picker) {
    document.getElementById('picker-close').addEventListener('click', function () { picker.close(); });
    picker.addEventListener('close', function () { if (pickerOpener) pickerOpener.focus(); });
  }

  // A thumbnail, or a plain "Photo 12" when the library cannot be reached.
  function thumbFor(id) {
    var item = media.byId[id];
    if (item && item.thumb) return el('img', { src: item.thumb, alt: item.alt || '', width: 64, height: 48, loading: 'lazy' });
    if (item) return el('span', { class: 'ed-thumb-missing', text: '▶ ' + (item.alt || 'Video') });
    return el('span', { class: 'ed-thumb-missing', text: '#' + id });
  }

  // One photo field: thumbnail, "Choose photo", "Remove". `name` makes it a form field.
  function mediaChooser(value, name, onChange, label, accept) {
    var word = accept === 'video' ? 'video' : 'photo';
    var root = el('div', { class: 'ed-media' });
    var input = name ? el('input', { type: 'hidden', name: name, value: value || '' }) : null;
    var current = value || '';
    function paint() {
      root.textContent = '';
      if (input) root.appendChild(input);
      var thumbSlot = el('span', { class: 'ed-media__thumb' });
      root.appendChild(thumbSlot);
      if (current) {
        thumbSlot.appendChild(thumbFor(current));
        // Swap in the real thumbnail once the library list has loaded.
        withMedia(function () {
          if (media.state !== 'ok') return;
          thumbSlot.textContent = '';
          thumbSlot.appendChild(thumbFor(current));
        });
      }
      root.appendChild(el('span', { class: 'ed-media__text', text: current ? (word === 'video' ? 'Video chosen' : 'Photo chosen') : 'No ' + word + ' chosen' }));
      if (!readOnly) {
        var choose = el('button', { type: 'button', class: 'ed-btn', text: (current ? 'Change ' : 'Choose ') + word, 'aria-label': (current ? 'Change ' : 'Choose ') + word + ': ' + label });
        choose.addEventListener('click', function () {
          openPicker(function (id) {
            current = id;
            if (input) input.value = id;
            onChange(id);
            markDirty();
            paint();
          }, choose, accept);
        });
        root.appendChild(choose);
        if (current) {
          var clear = el('button', { type: 'button', class: 'ed-btn', text: 'Remove photo', 'aria-label': 'Remove photo: ' + label });
          clear.addEventListener('click', function () {
            current = '';
            if (input) input.value = '';
            onChange('');
            markDirty();
            paint();
          });
          root.appendChild(clear);
        }
      }
    }
    paint();
    return root;
  }

  // Several photos (the gallery block).
  function mediaList(ids, max, onChange, label) {
    var root = el('div', { class: 'ed-media-list' });
    function paint(focusIndex) {
      root.textContent = '';
      var row = el('ul', { class: 'ed-chips' });
      ids.forEach(function (id, index) {
        var remove = el('button', { type: 'button', class: 'ed-btn', text: 'Remove', 'aria-label': 'Remove photo ' + (index + 1) + ' of ' + ids.length });
        remove.disabled = readOnly;
        remove.addEventListener('click', function () {
          ids.splice(index, 1);
          onChange(ids);
          markDirty();
          paint(Math.min(index, ids.length - 1));
        });
        row.appendChild(el('li', { class: 'ed-chip' }, thumbFor(id), readOnly ? null : remove));
      });
      root.appendChild(ids.length ? row : el('p', { class: 'ed-muted', text: 'No photos chosen yet.' }));
      if (!readOnly) {
        var add = el('button', { type: 'button', class: 'ed-btn', text: '+ Add photo', 'aria-label': 'Add a photo to ' + label });
        add.disabled = ids.length >= max;
        add.addEventListener('click', function () {
          openPicker(function (id) {
            if (ids.indexOf(id) === -1 && ids.length < max) ids.push(id);
            onChange(ids);
            markDirty();
            paint();
          }, add);
        });
        root.appendChild(add);
        if (ids.length >= max) root.appendChild(el('p', { class: 'admin-help', text: 'That is the most photos this block can show (' + max + ').' }));
      }
      if (focusIndex >= 0) {
        var buttons = root.querySelectorAll('.ed-chip .ed-btn');
        if (buttons[focusIndex]) buttons[focusIndex].focus();
      }
    }
    paint(-1);
    if (ids.length) withMedia(function () { if (media.state === 'ok') paint(-1); });
    return root;
  }

  // ---- rich text ----------------------------------------------------------

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers: the server turns <div> into <p> */ }

  // Whatever the browser made, give the server paragraphs to work with.
  function cleanRich(html, node) {
    if (!node.textContent.trim() && !node.querySelector('li')) return '';
    return /^\s*<(p|ul|ol|h3)[\s>]/i.test(html) ? html : '<p>' + html + '</p>';
  }

  function richText(labelId, value, onChange) {
    var wrap = el('div', { class: 'ed-rich' });
    var editor = el('div', { class: 'ed-rich__area', contenteditable: readOnly ? 'false' : 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelId, tabindex: '0' });
    editor.innerHTML = value || '';
    var saved = null; // the selection, kept while a toolbar button has focus

    if (!readOnly) {
      var bar = el('div', { class: 'ed-rich__bar', role: 'toolbar', 'aria-label': 'Text formatting' });
      var buttons = [
        ['Bold', 'bold'], ['Italic', 'italic'], ['Link', 'link'], ['Bulleted list', 'insertUnorderedList'], ['Numbered list', 'insertOrderedList'],
      ];
      buttons.forEach(function (def) {
        var b = el('button', { type: 'button', class: 'ed-btn ed-btn--tool', text: def[0] });
        // Keep the selection in the text when a mouse presses the button.
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () {
          editor.focus();
          if (saved) {
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(saved);
          }
          if (def[1] === 'link') {
            var url = window.prompt('Link address. Start with https:// for another site, or / for a page on this site.');
            if (url === null) return;
            url = url.trim();
            if (!url) document.execCommand('unlink');
            else if (/^(https?:\/\/\S+|mailto:\S+|tel:[+\d\s()-]+|\/(?!\/)\S*)$/i.test(url)) document.execCommand('createLink', false, url);
            else { flash('That link cannot be used. Start it with https://, mailto:, tel: or /.', true); return; }
          } else {
            document.execCommand(def[1]);
          }
          update();
        });
        bar.appendChild(b);
      });
      wrap.appendChild(bar);
      editor.addEventListener('blur', function () {
        var sel = window.getSelection();
        if (sel.rangeCount && editor.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange();
      });
      // Pasted text arrives as plain text: no fonts, colours or page layout from Word or a website.
      editor.addEventListener('paste', function (e) {
        e.preventDefault();
        document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
      });
    }
    function update() {
      onChange(cleanRich(editor.innerHTML, editor));
      markDirty();
    }
    editor.addEventListener('input', update);
    wrap.appendChild(editor);
    return wrap;
  }

  // ---- fields -------------------------------------------------------------

  // Builds one labelled field. `obj[key]` holds the value; `base` makes ids unique.
  function field(def, obj, key, base) {
    var id = base + '-' + key;
    var wrap = el('div', { class: 'ed-field' });
    var labelText = def.label + (def.required ? ' (required)' : '');
    var onChange = function (v) { obj[key] = v; };

    if (def.kind === 'richtext') {
      wrap.appendChild(el('span', { class: 'ed-label', id: id + '-label', text: labelText }));
      wrap.appendChild(richText(id + '-label', obj[key], onChange));
    } else if (def.kind === 'media') {
      wrap.appendChild(el('span', { class: 'ed-label', text: labelText }));
      wrap.appendChild(mediaChooser(obj[key], null, onChange, def.label, def.accept));
    } else if (def.kind === 'media_list') {
      wrap.appendChild(el('span', { class: 'ed-label', text: labelText }));
      if (!Array.isArray(obj[key])) obj[key] = [];
      wrap.appendChild(mediaList(obj[key], def.max || 12, onChange, def.label));
    } else if (def.kind === 'items') {
      wrap.appendChild(el('span', { class: 'ed-label', text: labelText }));
      wrap.appendChild(itemsEditor(def, obj, key, id));
    } else {
      wrap.appendChild(el('label', { for: id, text: labelText }));
      var input;
      if (def.kind === 'textarea') {
        input = el('textarea', { id: id, rows: 3, maxlength: def.max || false });
      } else if (def.kind === 'select') {
        input = el('select', { id: id });
        Object.keys(def.options).forEach(function (value) {
          input.appendChild(el('option', { value: value, text: def.options[value] }));
        });
      } else if (def.kind === 'number') {
        input = el('input', { id: id, type: 'number', min: def.min, max: def.max, step: 1 });
      } else {
        input = el('input', { id: id, type: 'text', maxlength: def.max || false, inputmode: def.kind === 'url' ? 'url' : false, autocomplete: def.kind === 'url' ? 'off' : false, placeholder: def.kind === 'url' ? (def.videoOnly ? 'https://www.youtube.com/watch?v=...' : 'https://... or /page-on-this-site') : false });
      }
      input.value = obj[key] == null ? '' : obj[key];
      input.disabled = readOnly;
      input.addEventListener('input', function () { onChange(input.value); markDirty(); });
      input.addEventListener('change', function () { onChange(input.value); markDirty(); });
      wrap.appendChild(input);
      if (def.kind === 'url' && !def.videoOnly) wrap.appendChild(el('p', { class: 'admin-help', text: 'A full address starting with https://, or / for a page on this site.' }));
      if (def.kind === 'url' && def.videoOnly) wrap.appendChild(el('p', { class: 'admin-help', text: 'Copy the address from the YouTube or Vimeo page.' }));
    }
    return wrap;
  }

  // A repeating list, such as the questions of a Questions and answers block.
  function itemsEditor(def, obj, key, base) {
    var root = el('div', { class: 'ed-items' });
    if (!Array.isArray(obj[key])) obj[key] = [];
    var items = obj[key];
    var max = def.max || 20;
    function blank() {
      var item = {};
      Object.keys(def.fields).forEach(function (k) { item[k] = ''; });
      return item;
    }
    function paint(focus) {
      root.textContent = '';
      items.forEach(function (item, index) {
        var card = el('div', { class: 'ed-item' });
        card.appendChild(el('p', { class: 'ed-item__title', text: 'Item ' + (index + 1) }));
        Object.keys(def.fields).forEach(function (k) {
          card.appendChild(field(def.fields[k], item, k, base + '-' + index));
        });
        if (!readOnly) {
          var row = el('div', { class: 'ed-item__actions' });
          var up = el('button', { type: 'button', class: 'ed-btn', text: 'Move up', 'aria-label': 'Move item ' + (index + 1) + ' up' });
          var down = el('button', { type: 'button', class: 'ed-btn', text: 'Move down', 'aria-label': 'Move item ' + (index + 1) + ' down' });
          var del = el('button', { type: 'button', class: 'ed-btn ed-btn--danger', text: 'Remove', 'aria-label': 'Remove item ' + (index + 1) });
          up.disabled = index === 0;
          down.disabled = index === items.length - 1;
          up.addEventListener('click', function () { swap(index, index - 1, 'up'); });
          down.addEventListener('click', function () { swap(index, index + 1, 'down'); });
          del.addEventListener('click', function () {
            items.splice(index, 1);
            markDirty();
            paint({ add: items.length === 0 });
          });
          row.appendChild(up); row.appendChild(down); row.appendChild(del);
          card.appendChild(row);
        }
        root.appendChild(card);
      });
      if (!readOnly) {
        var add = el('button', { type: 'button', class: 'ed-btn', text: '+ Add another', 'aria-label': 'Add another to ' + def.label });
        add.disabled = items.length >= max;
        add.addEventListener('click', function () {
          items.push(blank());
          markDirty();
          paint({ last: true });
        });
        root.appendChild(add);
      }
      if (focus && focus.last) {
        var inputs = root.querySelectorAll('.ed-item:last-of-type input, .ed-item:last-of-type textarea');
        if (inputs[0]) inputs[0].focus();
      } else if (focus && focus.add) {
        var addBtn = root.querySelector('.ed-btn:last-child');
        if (addBtn) addBtn.focus();
      } else if (focus && focus.item != null) {
        var moved = root.querySelectorAll('.ed-item')[focus.item];
        var btn = moved && moved.querySelector('[aria-label$="' + focus.dir + '"]:not(:disabled)');
        if (!btn && moved) btn = moved.querySelector('.ed-item__actions .ed-btn:not(:disabled)');
        if (btn) btn.focus();
      }
    }
    function swap(from, to, dir) {
      var item = items.splice(from, 1)[0];
      items.splice(to, 0, item);
      markDirty();
      paint({ item: to, dir: dir });
      announce('Item moved to position ' + (to + 1) + ' of ' + items.length + '.');
    }
    paint();
    return root;
  }

  // ---- block cards --------------------------------------------------------

  function cardOf(blockId) {
    return list.querySelector('[data-id="' + blockId + '"]');
  }

  // Draws one block as an editable card: its fields (built from BLOCK_TYPES), plus
  // Move up, Move down and Delete buttons that work without a mouse.
  function buildCard(block) {
    var type = types[block.type];
    var card = el('li', { class: 'ed-block', 'data-id': block.id });
    var title = el('h3', { class: 'ed-block__title' });
    var head = el('div', { class: 'ed-block__head' });
    if (!readOnly) head.appendChild(el('span', { class: 'ed-block__grip', 'aria-hidden': 'true', title: 'Drag to move' }));
    head.appendChild(title);
    var actions = el('div', { class: 'ed-block__actions' });
    if (!readOnly) {
      var up = el('button', { type: 'button', class: 'ed-btn', 'data-move': 'up', text: 'Move up' });
      var down = el('button', { type: 'button', class: 'ed-btn', 'data-move': 'down', text: 'Move down' });
      var del = el('button', { type: 'button', class: 'ed-btn ed-btn--danger', text: 'Delete' });
      up.addEventListener('click', function () { move(card, -1, up); });
      down.addEventListener('click', function () { move(card, 1, down); });
      del.addEventListener('click', function () { askDelete(card, actions); });
      actions.appendChild(up); actions.appendChild(down); actions.appendChild(del);
    }
    head.appendChild(actions);
    card.appendChild(head);
    card.appendChild(el('p', { class: 'admin-help ed-block__hint', text: type.hint }));
    card.appendChild(el('ul', { class: 'ed-block__errors', role: 'alert' }));
    var body = el('div', { class: 'ed-block__body' });
    var keys = Object.keys(type.fields);
    if (!keys.length) body.appendChild(el('p', { class: 'ed-muted', text: 'Nothing to fill in. This block updates itself.' }));
    keys.forEach(function (key) { body.appendChild(field(type.fields[key], block.data, key, 'b-' + block.id)); });
    card.appendChild(body);
    return card;
  }

  // Numbers, labels and the up/down buttons depend on the order, so refresh them after any change.
  function refresh() {
    var cards = list.children;
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var block = blocks[i];
      card.querySelector('.ed-block__title').textContent = 'Block ' + (i + 1) + ': ' + types[block.type].label;
      var label = types[block.type].label + ' block ' + (i + 1);
      var up = card.querySelector('[data-move="up"]');
      var down = card.querySelector('[data-move="down"]');
      if (up) { up.disabled = i === 0; up.setAttribute('aria-label', 'Move ' + label + ' up'); }
      if (down) { down.disabled = i === cards.length - 1; down.setAttribute('aria-label', 'Move ' + label + ' down'); }
      var del = card.querySelector('.ed-btn--danger');
      if (del && del.parentNode.classList.contains('ed-block__actions')) del.setAttribute('aria-label', 'Delete ' + label);
    }
    emptyState.hidden = blocks.length > 0;
  }

  // The DOM is the order the staff member sees; the array follows it.
  function orderFromDom() {
    var byId = {};
    blocks.forEach(function (b) { byId[b.id] = b; });
    blocks = Array.prototype.map.call(list.children, function (card) { return byId[card.getAttribute('data-id')]; });
    markDirty();
    refresh();
  }

  // Moves a block up or down one place and keeps focus on the button that was pressed.
  function move(card, step, button) {
    var other = step < 0 ? card.previousElementSibling : card.nextElementSibling;
    if (!other) return;
    if (step < 0) list.insertBefore(card, other); else list.insertBefore(other, card);
    orderFromDom();
    // The button may now be disabled (top or bottom): keep focus on the card's other arrow.
    var target = button.disabled ? card.querySelector('[data-move="' + (step < 0 ? 'down' : 'up') + '"]') : button;
    if (target) target.focus();
    var position = Array.prototype.indexOf.call(list.children, card) + 1;
    announce('Moved to position ' + position + ' of ' + blocks.length + '.');
  }

  // Deleting asks first, right in the card.
  function askDelete(card, actions) {
    var original = Array.prototype.slice.call(actions.children);
    actions.textContent = '';
    actions.appendChild(el('span', { class: 'ed-confirm-text', text: 'Delete this block?' }));
    var yes = el('button', { type: 'button', class: 'ed-btn ed-btn--danger', text: 'Yes, delete it' });
    var no = el('button', { type: 'button', class: 'ed-btn', text: 'No, keep it' });
    actions.appendChild(yes); actions.appendChild(no);
    no.focus();
    no.addEventListener('click', function () {
      actions.textContent = '';
      original.forEach(function (n) { actions.appendChild(n); });
      actions.querySelector('.ed-btn--danger').focus();
    });
    yes.addEventListener('click', function () {
      var index = Array.prototype.indexOf.call(list.children, card);
      var label = types[blocks[index].type].label;
      blocks.splice(index, 1);
      list.removeChild(card);
      markDirty();
      refresh();
      announce(label + ' block deleted.');
      var next = list.children[Math.min(index, list.children.length - 1)];
      var focusTarget = next ? next.querySelector('.ed-block__actions .ed-btn') : document.getElementById('add-block-btn');
      if (focusTarget) focusTarget.focus();
    });
  }

  // Adds an empty block of the chosen type at the end and opens it for editing.
  function addBlock(typeKey) {
    var type = types[typeKey];
    var block = { id: uid(), type: typeKey, data: {} };
    Object.keys(type.fields).forEach(function (key) {
      var def = type.fields[key];
      block.data[key] = def.kind === 'media_list' || def.kind === 'items' ? [] : (def.default !== undefined ? String(def.default) : '');
      if (def.kind === 'number' && def.default !== undefined) block.data[key] = def.default;
    });
    blocks.push(block);
    var card = buildCard(block);
    list.appendChild(card);
    markDirty();
    refresh();
    announce(type.label + ' block added at position ' + blocks.length + '.');
    card.scrollIntoView({ block: 'center' });
    var first = card.querySelector('input:not([type=hidden]), textarea, select, [contenteditable=true], .ed-block__actions .ed-btn');
    if (first) first.focus();
  }

  // ---- "+ Add block" menu -------------------------------------------------

  var addBtn = document.getElementById('add-block-btn');
  var addMenu = document.getElementById('add-block-menu');
  if (addBtn && addMenu) {
    Object.keys(types).forEach(function (key) {
      var b = el('button', { type: 'button', class: 'ed-addtype' },
        el('span', { class: 'ed-addtype__name', text: types[key].label }),
        el('span', { class: 'ed-addtype__hint', text: types[key].hint }));
      b.addEventListener('click', function () {
        toggleMenu(false);
        addBlock(key);
      });
      addMenu.appendChild(b);
    });
    var toggleMenu = function (open) {
      addMenu.hidden = !open;
      addBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      addBtn.textContent = open ? 'Close menu' : '+ Add block';
      if (open) addMenu.querySelector('button').focus();
    };
    addBtn.addEventListener('click', function () { toggleMenu(addMenu.hidden); });
    addMenu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { toggleMenu(false); addBtn.focus(); }
    });
  }

  // ---- errors -------------------------------------------------------------

  function clearErrors() {
    summary.hidden = true;
    summary.textContent = '';
    Array.prototype.forEach.call(list.children, function (card) {
      card.classList.remove('ed-block--bad');
      card.querySelector('.ed-block__errors').textContent = '';
    });
    Array.prototype.forEach.call(form.querySelectorAll('[data-error-for]'), function (p) { p.hidden = true; p.textContent = ''; });
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
  }

  // Shows the server's validation messages beside the blocks they belong to, and a list at the top.
  function showErrors(errors) {
    clearErrors();
    var items = [];
    errors.forEach(function (err) {
      var card = err.block ? list.children[err.block - 1] : null;
      if (card) {
        card.classList.add('ed-block--bad');
        card.querySelector('.ed-block__errors').appendChild(el('li', { text: err.message }));
        items.push({ text: 'Block ' + err.block + ' (' + types[blocks[err.block - 1].type].label + '): ' + err.message, target: card });
        return;
      }
      var slot = err.field ? form.querySelector('[data-error-for="' + err.field + '"]') : null;
      if (slot) {
        slot.hidden = false;
        slot.textContent = err.message;
        var input = form.querySelector('[name="' + err.field + '"]');
        if (input) input.setAttribute('aria-invalid', 'true');
        items.push({ text: err.message, target: input || slot });
      } else {
        items.push({ text: err.message, target: null });
      }
    });
    summary.hidden = false;
    summary.appendChild(el('p', { class: 'ed-error__lead', text: 'Not saved. ' + items.length + (items.length === 1 ? ' thing needs' : ' things need') + ' fixing:' }));
    var ul = el('ul');
    items.forEach(function (item) {
      var li = el('li');
      if (item.target) {
        var jump = el('button', { type: 'button', class: 'ed-linkish', text: item.text });
        jump.addEventListener('click', function () {
          item.target.scrollIntoView({ block: 'center' });
          var focusable = item.target.matches('input, textarea, select') ? item.target : item.target.querySelector('input:not([type=hidden]), textarea, select, [contenteditable=true], button');
          if (focusable) focusable.focus();
        });
        li.appendChild(jump);
      } else {
        li.textContent = item.text;
      }
      ul.appendChild(li);
    });
    summary.appendChild(ul);
    notice.hidden = true;
    summary.focus();
    summary.scrollIntoView({ block: 'nearest' });
  }

  // ---- saving -------------------------------------------------------------

  var saving = false;

  // Collects the form (title, SEO fields, categories) and the blocks into one JSON body.
  // JSON, not a normal form post, because a long page is bigger than the 20 KB form limit (app.js).
  function payloadFor(action) {
    var payload = {};
    new FormData(form).forEach(function (value, key) {
      if (key === 'blocks_json') return;
      if (key === 'category_ids') { (payload.category_ids = payload.category_ids || []).push(value); return; }
      payload[key] = value;
    });
    payload.blocks = blocks;
    payload.action = action;
    return payload;
  }

  // Resolves to true when saved (or published, which leaves the page).
  function save(action) {
    if (saving) return Promise.resolve(false);
    saving = true;
    setBusy(true);
    flash(action === 'publish' ? 'Publishing...' : 'Saving...', false);
    return fetch(data.saveUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': data.csrf || '' },
      body: JSON.stringify(payloadFor(action)),
    }).then(function (res) {
      if (res.redirected || !/json/.test(res.headers.get('Content-Type') || '')) throw new Error('signed-out');
      return res.json().then(function (body) { return { status: res.status, body: body }; });
    }).then(function (result) {
      var body = result.body;
      if (!body.ok) {
        showErrors(body.errors || [{ message: 'Something went wrong.' }]);
        return false;
      }
      clearErrors();
      dirty = false;
      if (body.redirect) {
        leaving = true;
        window.location.href = body.redirect;
        return true;
      }
      var slugInput = document.getElementById('f-slug');
      if (slugInput && body.entry) slugInput.value = body.entry.slug;
      var changes = document.getElementById('ed-changes-badge');
      if (changes && body.entry) changes.hidden = !body.entry.unpublished_changes;
      flash('Saved at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '. Your draft is safe.', false);
      updateGoogle();
      return true;
    }).catch(function (err) {
      flash(err.message === 'signed-out'
        ? 'Your sign-in may have ended, so nothing was saved. Open the staff sign-in in a new tab, sign in, then press Save again. Your work is still on this page.'
        : 'The server could not be reached, so nothing was saved. Your work is still on this page. Check your connection and press Save again.', true);
      return false;
    }).then(function (ok) {
      saving = false;
      setBusy(false);
      return ok;
    });
  }

  // Disables the save buttons while a save is on its way, so it can't be sent twice.
  function setBusy(busy) {
    Array.prototype.forEach.call(form.querySelectorAll('.ed-bar button'), function (b) { b.disabled = busy; });
  }

  if (!readOnly) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var action = e.submitter && e.submitter.getAttribute('data-action') === 'publish' ? 'publish' : 'draft';
      save(action);
    });
    form.addEventListener('input', function () { dirty = true; });
    form.addEventListener('change', function () { dirty = true; });

    // Preview shows the saved draft, so save first if there are changes. The
    // tab is opened straight away because browsers block tabs opened later.
    document.getElementById('btn-preview').addEventListener('click', function () {
      var tab = window.open('about:blank', '_blank');
      if (!dirty) { if (tab) tab.location.href = data.previewUrl; return; }
      save('draft').then(function (ok) {
        if (ok && tab) tab.location.href = data.previewUrl;
        else if (tab) tab.close();
      });
    });
  }

  // Forms that need a "Are you sure?" (unpublish, restore).
  Array.prototype.forEach.call(document.querySelectorAll('form[data-confirm]'), function (f) {
    f.addEventListener('submit', function (e) {
      if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault();
      else leaving = true;
    });
  });

  window.addEventListener('beforeunload', function (e) {
    if (dirty && !leaving) { e.preventDefault(); e.returnValue = ''; }
  });

  // ---- search and sharing panel ------------------------------------------

  var titleInput = document.getElementById('f-title');
  var slugField = document.getElementById('f-slug');
  var seoTitle = document.getElementById('f-seo-title');
  var metaField = document.getElementById('f-meta');
  // The address follows the title only for a page that has never been published.
  var slugFollowsTitle = !data.hadPublished && slugField.value === slugify(titleInput.value);

  function updateCounts() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-count-for]'), function (p) {
      var input = document.getElementById(p.getAttribute('data-count-for'));
      var limit = Number(p.getAttribute('data-limit'));
      var n = input.value.length;
      p.textContent = n + ' of ' + limit + ' characters' + (n > limit ? '. Google may cut the end off.' : '');
      p.classList.toggle('ed-count--over', n > limit);
    });
  }

  function updateGoogle() {
    var title = seoTitle.value.trim() || (titleInput.value.trim() + ' | ' + data.siteName);
    document.getElementById('g-title').textContent = title;
    document.getElementById('g-url').textContent = window.location.host + data.livePrefix + slugField.value;
    document.getElementById('g-desc').textContent = metaField.value.trim() || 'No description yet. Google will pick some text from the page.';
  }

  titleInput.addEventListener('input', function () {
    if (slugFollowsTitle) slugField.value = slugify(titleInput.value);
    updateGoogle();
  });
  slugField.addEventListener('input', function () { slugFollowsTitle = false; updateGoogle(); });
  [seoTitle, metaField].forEach(function (n) { n.addEventListener('input', function () { updateCounts(); updateGoogle(); }); });

  // Social and featured photos use the same chooser as the blocks.
  Array.prototype.forEach.call(document.querySelectorAll('[data-media-mount]'), function (mount) {
    var name = mount.getAttribute('data-media-mount');
    var value = mount.getAttribute('data-value');
    mount.appendChild(mediaChooser(value ? Number(value) : '', name, function () {}, mount.getAttribute('data-label')));
  });

  // ---- start --------------------------------------------------------------

  blocks.forEach(function (block) {
    if (types[block.type]) list.appendChild(buildCard(block));
  });
  blocks = blocks.filter(function (block) { return types[block.type]; });
  refresh();
  syncHidden();
  updateCounts();
  updateGoogle();

  // Drag to reorder (SortableJS). Only the grip starts a drag, so selecting text inside a block still works.
  window.addEventListener('load', function () {
    if (readOnly || !window.Sortable) return;
    window.Sortable.create(list, { handle: '.ed-block__grip', animation: 0, ghostClass: 'ed-block--ghost', onEnd: orderFromDom });
  });
}());
