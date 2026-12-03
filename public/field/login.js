// The sign-in page only shows when this phone has no valid field sign-in
// (otherwise the server sends it on to the app), so a sign-out left pending
// from a phone with no signal is already complete. Clear its note, so the
// app does not end the new sign-in by mistake.
window.FieldStore.setMeta('signout_pending', false).catch(() => {});

// Typing a password on a phone outdoors is hard. Let staff see what they typed.
const password = document.getElementById('password');
const show = document.getElementById('show-password');
show.hidden = false;
show.addEventListener('click', () => {
  const visible = password.type === 'text';
  password.type = visible ? 'password' : 'text';
  show.textContent = visible ? 'Show password' : 'Hide password';
  show.setAttribute('aria-pressed', String(!visible));
});

// Say so before staff type everything in and the form goes nowhere.
const offline = document.getElementById('offline');
const signal = () => { offline.hidden = navigator.onLine; };
window.addEventListener('online', signal);
window.addEventListener('offline', signal);
signal();

// Start keeping the app's files on the phone now, so the app opens at once
// after sign-in and works without signal from the first day.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/field/sw.js', { scope: '/field/', updateViaCache: 'none' }).catch(() => {});
