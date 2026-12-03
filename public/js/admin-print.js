// Reports (/admin/reports): the "Print or save as PDF" button. The page's
// print rules (end of public/css/admin.css) leave only the summary on paper.
// The button starts hidden, so it is never shown where this file did not load.
document.querySelectorAll('[data-print]').forEach((button) => {
  button.hidden = false;
  button.addEventListener('click', () => window.print());
});
