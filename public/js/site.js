// Small enhancements only. Every page works with this file blocked or still
// loading, which matters on a slow connection.

// Phone menu.
const toggle = document.querySelector('.nav-toggle');
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

// Inquiry form: show only the questions that apply to the chosen type.
// The server repeats these rules, so this is a convenience, not the check.
const typeSelect = document.getElementById('inquiry_type');
if (typeSelect) {
  const show = () => {
    document.querySelectorAll('[data-show-for]').forEach((field) => {
      field.hidden = !field.dataset.showFor.split(' ').includes(typeSelect.value);
    });
  };
  typeSelect.addEventListener('change', show);
  show();
}
