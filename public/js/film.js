// The home page film. Shows the poster with one big play button; pressing it
// picks the right file and starts playing with sound. Small screens, data
// saver and slow connections get the 7.5 MB version; large screens on a fast
// connection get 1080p.
(function () {
  const frame = document.querySelector('[data-film]');
  if (!frame) return;
  const video = frame.querySelector('video');
  const button = frame.querySelector('.film-band__play');

  // With the script running, the poster button replaces the plain controls.
  video.controls = false;
  video.hidden = true;
  button.hidden = false;

  // Picks the 720p or 1080p copy of the film (both hosted in S3, services/film.js) by
  // screen size and connection, so a phone on mobile data downloads the small one.
  function pickSource() {
    const c = navigator.connection || {};
    const slow = c.saveData || /(^|-)?(2g|3g)$/.test(c.effectiveType || '');
    const big = window.innerWidth * (window.devicePixelRatio || 1) >= 1800;
    return !slow && big ? frame.dataset.large : frame.dataset.small;
  }

  const controls = frame.parentElement.querySelector('.film-band__controls');
  const pause = controls.querySelector('[data-film-pause]');
  const mute = controls.querySelector('[data-film-mute]');

  button.addEventListener('click', () => {
    video.src = pickSource();
    video.hidden = false;
    video.controls = true;
    button.hidden = true;
    controls.hidden = false;
    video.play().catch(() => {}); // the controls stay if a browser blocks autoplay
    video.focus();
  });

  // The labels follow the video, so they stay right when someone uses the
  // browser's own controls instead.
  const label = () => {
    pause.textContent = video.paused ? 'Play' : 'Pause';
    mute.textContent = video.muted ? 'Unmute' : 'Mute';
  };
  ['play', 'pause', 'volumechange'].forEach((type) => video.addEventListener(type, label));
  pause.addEventListener('click', () => (video.paused ? video.play().catch(() => {}) : video.pause()));
  mute.addEventListener('click', () => { video.muted = !video.muted; });
})();
