// Staff sign-in page (/login): the "Show password" button, the same as on the
// field app's sign-in (public/field/login.js). The button is hidden in the page
// and only shown here, so without scripts nobody sees a button that does nothing.
(() => {
  const password = document.getElementById('password');
  const show = document.getElementById('show-password');
  if (!password || !show) return;
  show.hidden = false;
  show.addEventListener('click', () => {
    const visible = password.type === 'text';
    password.type = visible ? 'password' : 'text';
    show.textContent = visible ? 'Show password' : 'Hide password';
    show.setAttribute('aria-pressed', String(!visible));
  });
  // Why: The password goes back to dots before it is sent, so a browser never offers to remember it as plain text.
  password.form.addEventListener('submit', () => { password.type = 'password'; });
})();
