// The media library list (views/admin/media/index.ejs). Like Finder: click a
// row to select it, double-click (or press Enter) to open its details. The ⓘ
// link opens the same details, and without this script it loads them as a page.
(function () {
  'use strict';
  var rows = Array.prototype.slice.call(document.querySelectorAll('.media-row'));
  if (!rows.length) return;

  // Each row's details panel is a <dialog> already in the page, with id info-<row id>.
  function dialogFor(row) {
    return document.getElementById('info-' + row.getAttribute('data-info'));
  }

  // showModal() gives a real modal: focus moves into it, Esc closes it, the page behind is inert.
  function open(row) {
    var dialog = dialogFor(row);
    if (!dialog || typeof dialog.showModal !== 'function') return false;
    if (dialog.open) dialog.close();
    dialog.showModal();
    return true;
  }

  // Like Finder: one selected row at a time. Only that row is in the Tab order (tabIndex 0),
  // and the arrow keys move between rows.
  function select(row) {
    rows.forEach(function (r) { r.removeAttribute('aria-selected'); r.tabIndex = -1; });
    row.setAttribute('aria-selected', 'true');
    row.tabIndex = 0;
  }

  rows.forEach(function (row, index) {
    row.tabIndex = index === 0 ? 0 : -1;
    row.addEventListener('click', function (event) {
      if (event.target.closest('button, a, input, form')) return;
      select(row);
    });
    row.addEventListener('dblclick', function (event) {
      if (event.target.closest('button, input, form')) return;
      event.preventDefault();
      select(row);
      open(row);
    });
    row.addEventListener('keydown', function (event) {
      if (event.target !== row) return;
      if (event.key === 'Enter') { event.preventDefault(); open(row); }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        var next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) { select(next); next.focus(); }
      }
    });
    var info = row.querySelector('.media-info-btn');
    if (info) info.addEventListener('click', function (event) {
      if (open(row)) event.preventDefault();
    });
  });

  // The close ✕ is a link back to the list without the script; here it just closes.
  Array.prototype.forEach.call(document.querySelectorAll('.media-info [data-close]'), function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      link.closest('dialog').close();
    });
  });

  // Clicking the dim area outside the panel closes it.
  Array.prototype.forEach.call(document.querySelectorAll('dialog.media-info'), function (dialog) {
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', function () {
      var video = dialog.querySelector('video');
      if (video) video.pause();
      var row = document.getElementById('row-' + dialog.id.slice(5));
      if (row) row.focus();
    });
  });

  // After a change (or an ⓘ link without the script), reopen that item's
  // panel as a proper modal, so it sits above the list.
  var already = document.querySelector('dialog.media-info[data-open-on-load]');
  if (already && typeof already.showModal === 'function') {
    already.close();
    already.showModal();
  }
}());
