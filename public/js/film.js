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

  function pickSource() {
    const c = navigator.connection || {};
    const slow = c.saveData || /(^|-)?(2g|3g)$/.test(c.effectiveType || '');
    const big = window.innerWidth * (window.devicePixelRatio || 1) >= 1800;
    return !slow && big ? frame.dataset.large : frame.dataset.small;
  }

  button.addEventListener('click', () => {
    video.src = pickSource();
    video.hidden = false;
    video.controls = true;
    button.hidden = true;
    video.play().catch(() => {}); // the controls stay if a browser blocks autoplay
    video.focus();
  });
})();
