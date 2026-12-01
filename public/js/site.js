// Enhancements only. Every page is complete with this file blocked or still
// loading, which matters on a slow connection. Motion is skipped for visitors
// who ask their device to reduce it.

const motionOK = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
const clamp = (n) => Math.min(1, Math.max(0, n));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Header: see-through over a hero, solid once scrolled past it ----------
const header = document.querySelector('[data-header]');
const hero = document.querySelector('[data-hero]');
if (header && hero) {
  const setSolid = () => {
    // Solid when the hero's bottom edge has passed under the header.
    header.classList.toggle('is-solid', hero.getBoundingClientRect().bottom < header.offsetHeight + 8);
  };
  window.addEventListener('scroll', setSolid, { passive: true });
  window.addEventListener('resize', setSolid);
  setSolid();
}

// ---------- Menu panel ----------
// The Menu button is a real link to #menu, so it works without this script. Here we
// add what a link cannot: no jump in the page, Escape to close, and focus
// that moves into the panel and back.
const menu = document.getElementById('menu');
const menuOpen = document.querySelector('[data-menu-open]');
if (menu && menuOpen) {
  const setMenu = (open) => {
    menu.classList.toggle('is-open', open);
    document.documentElement.classList.toggle('menu-open', open);
    menuOpen.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('.menu__links a').focus();
    else if (menu.contains(document.activeElement)) menuOpen.focus();
  };
  // The same button opens and closes the list.
  menuOpen.addEventListener('click', (event) => { event.preventDefault(); setMenu(!menu.classList.contains('is-open')); });
  menu.querySelector('[data-menu-close]').addEventListener('click', (event) => { event.preventDefault(); setMenu(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) setMenu(false);
  });
}

// ---------- Header sub-menus ----------
// A mouse opens them by hovering and the keyboard by focus, both in CSS. The
// arrow button is for touch screens, which have no hover. Escape or a tap
// elsewhere closes it.
const subToggles = document.querySelectorAll('[data-subnav]');
const closeSubs = (except) => subToggles.forEach((btn) => {
  if (btn === except) return;
  btn.parentElement.classList.remove('is-open');
  btn.setAttribute('aria-expanded', 'false');
});
subToggles.forEach((btn) => {
  btn.addEventListener('click', () => {
    const open = !btn.parentElement.classList.contains('is-open');
    closeSubs(btn);
    btn.parentElement.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
  });
});
document.addEventListener('click', (event) => { if (!event.target.closest('.site-nav__group')) closeSubs(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeSubs(); });

// ---------- Home intro: the "o" in "home" grows into the photo ----------
// The section is three screens tall and its stage sticks to the top, so
// scrolling moves a progress value p from 0 to 1 instead of moving the page.
//   p 0 to 0.62   the circle grows from the letter to cover the screen
//   p 0.66 to 0.9 the headline fades in over the photo
const intro = document.querySelector('[data-intro]');
if (intro && motionOK) {
  const stage = intro.querySelector('.intro__stage');
  const question = intro.querySelector('.intro__q');
  const letter = intro.querySelector('.intro__o');
  const photo = intro.querySelector('.intro__photo img');
  // The face that shows inside the "o" at the start: the boy kneeling in the
  // middle of the front row, as a share of the photo's width and height.
  const FACE = { x: 0.586, y: 0.641, size: 0.05 };
  let base = null;
  let ticking = false;

  const update = () => {
    ticking = false;
    if (!base) return;
    const p = clamp(-intro.getBoundingClientRect().top / (intro.offsetHeight - window.innerHeight));
    const zoom = clamp(p / 0.62);
    // Multiplying (not adding) the radius each step makes the zoom feel even.
    const radius = base.r * Math.pow(base.cover / base.r, zoom);
    const x = lerp(base.x, base.w / 2, zoom);
    const y = lerp(base.y, base.h / 2, zoom);
    const scale = radius / base.r;
    stage.style.setProperty('--r', radius + 'px');
    stage.style.setProperty('--x', x + 'px');
    stage.style.setProperty('--y', y + 'px');
    stage.style.setProperty('--fade', 1 - clamp(zoom / 0.22));
    stage.style.setProperty('--a', clamp((p - 0.66) / 0.24));
    stage.style.setProperty('--hint', 1 - clamp(p / 0.04));
    // The sentence zooms with the circle, pinned at the letter. Past 30x the
    // letters are off screen, so stop drawing them.
    question.style.transform = `translate(${x - base.x}px, ${y - base.y}px) scale(${scale})`;
    question.style.visibility = scale > 30 ? 'hidden' : 'visible';
    // The photo starts shrunk and shifted so the face fills the "o", then
    // settles into its normal crop as the circle grows.
    const settle = clamp((zoom - 0.2) / 0.7);
    const ease = settle * settle * (3 - 2 * settle);
    const shrink = Math.pow(base.s0, 1 - ease);
    photo.style.transformOrigin = `${base.fx}px ${base.fy}px`;
    photo.style.transform = `translate(${(x - base.fx) * (1 - ease)}px, ${(y - base.fy) * (1 - ease)}px) scale(${shrink})`;
  };

  // Find where the letter sits before any zoom is applied.
  const measure = () => {
    question.style.transform = 'none';
    const s = stage.getBoundingClientRect();
    const o = letter.getBoundingClientRect();
    const q = question.getBoundingClientRect();
    base = {
      w: s.width,
      h: s.height,
      x: o.left + o.width / 2 - s.left,
      y: o.top + o.height / 2 - s.top,
      r: o.width / 2 / 1.46, // the ring is drawn 0.46 radius thick around the photo
      cover: Math.hypot(s.width, s.height) / 2 + 2,
    };
    // Where the face lands with the photo's normal crop (object-fit: cover,
    // object-position: 50% 45%), and how far to shrink it to fit the "o".
    const nw = (photo.getAttribute('width') | 0) || 1600;
    const nh = (photo.getAttribute('height') | 0) || 1200;
    const fit = Math.max(s.width / nw, s.height / nh);
    base.fx = (s.width - nw * fit) * 0.5 + FACE.x * nw * fit;
    base.fy = (s.height - nh * fit) * 0.45 + FACE.y * nh * fit;
    base.s0 = Math.min(1, (base.r * 2) / (FACE.size * nw * fit));
    question.style.transformOrigin = `${o.left + o.width / 2 - q.left}px ${o.top + o.height / 2 - q.top}px`;
    update();
  };

  const onScroll = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure);
  // The web font changes the letter's position when it arrives.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  measure();
}

// ---------- Home mission panel: layers move at different speeds ----------
// The photo behind drifts a little slower than the page, and the people rise
// up out of the bottom edge as the panel comes into view, so the three layers
// feel separate. Only transforms change, which the browser draws cheaply.
const rise = document.querySelector('[data-rise]');
if (rise && motionOK) {
  const bg = rise.querySelector('.rise__bg');
  const people = rise.querySelector('.rise__people');
  let ticking = false;
  const update = () => {
    ticking = false;
    const box = rise.getBoundingClientRect();
    const vh = window.innerHeight;
    if (box.bottom < 0 || box.top > vh) return;
    // How far the section's middle is from the screen's middle.
    const offset = box.top + box.height / 2 - vh / 2;
    bg.style.transform = `translateY(${offset * -0.08}px)`;
    // 0 once the section's top is in the top quarter of the screen, 1 while it
    // is still at the bottom: the people start low and stand up to full height.
    const sunk = clamp((box.top - vh * 0.2) / (vh * 0.6));
    people.style.transform = `translateY(${sunk * 30}%)`;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

// ---------- Scroll reveal and counting numbers ----------
if (motionOK && 'IntersectionObserver' in window) {
  const targets = document.querySelectorAll(
    '.section h2, .section .lead, .statement, .tile, .card, .rows > li, .timeline > li, .values > li, .shot, .photo, .facts, .figures > div, .film, .form, .share__buttons, .places > li'
  );
  const seen = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        seen.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px' }
  );
  targets.forEach((el) => {
    // Leave anything already on screen alone, so nothing blinks on load.
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    // Items in a row arrive one after another.
    const index = [...el.parentElement.children].indexOf(el);
    if (el.matches('.tile, .card, .values > li, .figures > div, .gallery > .shot')) el.style.setProperty('--delay', index * 90 + 'ms');
    el.classList.add('reveal');
    seen.observe(el);
  });

  // Headline numbers count up once when they come into view. The real number
  // is already in the page; this only animates it.
  const counter = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      counter.unobserve(entry.target);
      const el = entry.target;
      const end = Number(el.textContent.replace(/[^0-9]/g, ''));
      if (!end) return;
      // Keep whatever follows the digits (600+, 61%, 156th) while it counts up.
      const suffix = el.textContent.trim().replace(/^[^0-9]*[0-9,]+/, '');
      const started = performance.now();
      const step = (now) => {
        const t = clamp((now - started) / 1400);
        el.textContent = Math.round(end * (1 - Math.pow(1 - t, 3))).toLocaleString('en-US') + suffix;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }, { threshold: 0.6 });
  document.querySelectorAll('.figures dd').forEach((el) => counter.observe(el));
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

// Inquiry form in steps: one group of questions at a time, so the form is
// shorter on screen. Without this script every step shows and the form still
// sends; the server checks everything again either way.
const steps = [...document.querySelectorAll('.form .step')];
if (steps.length > 1) {
  const form = steps[0].closest('form');
  let current = 0;

  // "Step 1 of 3" is announced when it changes.
  const status = document.createElement('p');
  status.className = 'step__status';
  status.setAttribute('aria-live', 'polite');
  form.insertBefore(status, steps[0]);

  const show = (index, focus) => {
    current = index;
    steps.forEach((step, i) => { step.hidden = i !== index; });
    status.textContent = `Step ${index + 1} of ${steps.length}: ${steps[index].dataset.step}`;
    if (focus) status.focus();
  };
  status.tabIndex = -1;

  // Show a message under a field, the same way the server does.
  const setError = (field, message) => {
    let error = field.querySelector('.step__error');
    field.classList.toggle('field--error', Boolean(message));
    if (!message) { if (error) error.remove(); return; }
    if (!error) {
      error = document.createElement('p');
      error.className = 'error step__error';
      error.id = `${field.id || field.querySelector('[id]').id}-step-error`;
      field.append(error);
    }
    error.textContent = message;
    (field.matches('fieldset') ? field : field.querySelector('input, select, textarea')).setAttribute('aria-describedby', error.id);
  };

  // Checks only the questions that are on screen in this step.
  const stepIsValid = (step) => {
    let firstBad = null;
    step.querySelectorAll('.field').forEach((field) => {
      if (field.closest('[hidden]')) return;
      let message = '';
      if (field.dataset.requiredGroup) {
        if (!field.querySelector('input:checked')) message = field.dataset.requiredGroup;
      } else {
        const input = field.querySelector('[required]');
        if (input && !input.checkValidity()) message = input.type === 'email' && input.value ? 'Enter an email address like name@example.com.' : 'This question needs an answer.';
      }
      setError(field, message);
      if (message && !firstBad) firstBad = field;
    });
    if (firstBad) (firstBad.querySelector('input, select, textarea')).focus();
    return !firstBad;
  };

  steps.forEach((step, i) => {
    const nav = document.createElement('div');
    nav.className = 'step__nav';
    if (i > 0) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'button button--plain';
      back.textContent = 'Back';
      back.addEventListener('click', () => show(i - 1, true));
      nav.append(back);
    }
    if (i < steps.length - 1) {
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'button';
      next.textContent = 'Next';
      next.addEventListener('click', () => { if (stepIsValid(step)) show(i + 1, true); });
      nav.append(next);
      step.append(nav);
    } else {
      // The last step already ends with "Send inquiry": put Back beside it.
      const submit = step.querySelector('[type="submit"]');
      submit.before(nav);
      nav.append(submit);
    }
  });

  // Links in the server's error summary jump to a field that may be on
  // another step.
  form.querySelectorAll('.error-summary a').forEach((link) => {
    link.addEventListener('click', () => {
      const target = document.querySelector(link.getAttribute('href'));
      if (target) show(steps.indexOf(target.closest('.step')), false);
    });
  });

  // After the server sends the form back with errors, open the first step
  // that has one.
  const firstError = form.querySelector('.step .field--error');
  show(firstError ? steps.indexOf(firstError.closest('.step')) : 0, false);
}

// "Share our message" panel (views/partials/share.ejs).
const shareBox = document.querySelector('.share__buttons');
if (shareBox) {
  const status = document.querySelector('.share__status');
  const caption = shareBox.dataset.caption;
  const say = (text) => { status.textContent = text; };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };

  // Copy link needs the clipboard, so it only appears when JavaScript runs.
  const copyButton = shareBox.querySelector('[data-share="copy"]');
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    const url = caption.slice(caption.lastIndexOf('http'));
    say((await copy(url)) ? 'Link copied.' : 'Copy this link: ' + url);
  });

  // Instagram and TikTok: hand the story image to the phone's share sheet.
  shareBox.querySelectorAll('[data-share="instagram"], [data-share="tiktok"]').forEach((link) => {
    link.addEventListener('click', async (event) => {
      const app = link.dataset.share === 'instagram' ? 'Instagram' : 'TikTok';
      const copied = await copy(caption);
      let file;
      try {
        const blob = await (await fetch(shareBox.dataset.story)).blob();
        file = new File([blob], 'srca-story.jpg', { type: 'image/jpeg' });
      } catch {
        return; // Offline or blocked: let the link download the image normally.
      }
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        event.preventDefault();
        try {
          await navigator.share({ files: [file], text: caption });
          say(`Choose ${app}${app === 'Instagram' ? ', then Story' : ''}.` + (copied ? ' The caption is copied: paste it on your post.' : ''));
        } catch (error) {
          if (error.name !== 'AbortError') say('Sharing did not work. The image will download instead.');
        }
      } else {
        // Computer or older phone: the link downloads the image.
        say(`Image saved. Open ${app}, add it to your ${app === 'Instagram' ? 'story' : 'post'}` + (copied ? ', and paste the caption we copied.' : '.'));
      }
    });
  });
}

// ---------- Impact map: details panel ----------
// Every map marker and list item links to #place-slug, which already works
// without this script through CSS :target. Here the page skips the jump,
// highlights the chosen marker and keeps the map in view.
const placePanel = document.querySelector('[data-place-panel]');
let selectPlace = () => {};
if (placePanel) {
  // Matches the width below which the CSS puts the panel under the map.
  const stackedPanel = window.matchMedia('(max-width: 959px)');
  selectPlace = (slug, fromClick) => {
    placePanel.querySelectorAll('.place-bio').forEach((bio) => bio.classList.toggle('is-shown', bio.id === slug));
    placePanel.classList.toggle('has-place', Boolean(slug));
    document.querySelectorAll('.map [data-place]').forEach((a) => a.classList.toggle('is-selected', a.dataset.place === slug));
    document.dispatchEvent(new CustomEvent('placeselect', { detail: slug }));
    if (slug && fromClick) {
      const bio = document.getElementById(slug);
      // Focus moves to the details for keyboard and screen reader users. On
      // narrow screens the panel is under the map, so it is scrolled into view;
      // on wide ones it sits beside the map and the page stays still.
      bio.focus({ preventScroll: true });
      if (stackedPanel.matches) bio.scrollIntoView({ block: 'start', behavior: motionOK ? 'smooth' : 'auto' });
    }
  };
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-impact] [data-place]');
    if (link) {
      event.preventDefault();
      history.replaceState(null, '', `#${link.dataset.place}`);
      selectPlace(link.dataset.place, true);
    } else if (event.target.closest('[data-place-back]')) {
      event.preventDefault();
      history.replaceState(null, '', location.pathname);
      selectPlace(null);
    }
  });
  // A shared link such as /impact-map#cafe-shave-ice-shop opens with that place shown.
  const fromLink = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (fromLink && fromLink.classList.contains('place-bio')) selectPlace(fromLink.id);
}

// ---------- Impact map: key as a filter ----------
// Pressing "Projects" or "Businesses" shows only that kind on the map and in
// the list; pressing it again shows everything. A place that is open in the
// panel closes if the filter hides it.
const keyButtons = document.querySelectorAll('[data-filter]');
const resetButton = document.querySelector('[data-filter-reset]');
const setFilter = (kind) => {
  keyButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === kind)));
  resetButton.hidden = !kind;
  document.querySelectorAll('[data-impact] [data-kind]').forEach((el) => {
    el.classList.toggle('is-filtered', Boolean(kind) && el.dataset.kind !== kind);
  });
  const open = document.querySelector('.place-bio.is-shown');
  const openKind = open && document.querySelector(`.place-pick [data-place="${open.id}"]`).closest('[data-kind]').dataset.kind;
  if (open && kind && openKind !== kind) {
    history.replaceState(null, '', location.pathname);
    selectPlace(null);
  }
  document.dispatchEvent(new CustomEvent('placefilter', { detail: kind }));
};
keyButtons.forEach((btn) => {
  btn.addEventListener('click', () => setFilter(btn.getAttribute('aria-pressed') === 'true' ? null : btn.dataset.filter));
});
if (resetButton) resetButton.addEventListener('click', () => setFilter(null));

// ---------- Impact map: Google map when the site has a key ----------
// The built-in island drawing is already on the page. The Google script is
// only fetched when a key is set, and the drawing comes back if Google rejects
// the key, so the page always shows a map.
const gmapFigure = document.querySelector('[data-gmap]');
const gmapData = document.getElementById('map-places');
if (gmapFigure && gmapData) {
  const drawing = gmapFigure.querySelector('svg');
  const holder = document.createElement('div');
  holder.className = 'gmap';
  const restoreDrawing = () => {
    holder.remove();
    drawing.removeAttribute('hidden');
    gmapFigure.querySelectorAll('[data-svg-only]').forEach((el) => { el.hidden = false; });
  };
  // Google calls this global function when the key is wrong or not allowed
  // on this web address.
  window.gm_authFailure = restoreDrawing;

  window.initImpactMap = () => {
    // google.maps.Marker is the simplest marker and needs no extra setup in
    // Google Cloud, but Google has marked it for eventual retirement. If a
    // future version drops it, keep the drawing rather than show a blank map.
    if (!google.maps.Marker) { restoreDrawing(); return; }
    const places = JSON.parse(gmapData.textContent);
    // An <svg> has no .hidden property, so the attribute is set directly.
    drawing.setAttribute('hidden', '');
    gmapFigure.querySelectorAll('[data-svg-only]').forEach((el) => { el.hidden = true; });
    drawing.after(holder);
    const gmap = new google.maps.Map(holder, {
      center: { lat: -9.4, lng: 160.0 },
      zoom: 7,
      mapTypeControl: false,
      streetViewControl: false,
    });
    const markers = {};
    const bounds = new google.maps.LatLngBounds();
    places.forEach((place) => {
      const business = place.kind === 'business';
      // Same shapes and colours as the drawing and the key below it: a teal
      // circle for a project, a dark square for a business.
      const marker = new google.maps.Marker({
        map: gmap,
        position: { lat: place.lat, lng: place.lng },
        title: place.name,
        icon: business
          ? { path: 'M -12 -12 H 12 V 12 H -12 Z', fillColor: '#153C48', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2, scale: 0.6 }
          : { path: google.maps.SymbolPath.CIRCLE, fillColor: '#177A70', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2, scale: 8 },
      });
      bounds.extend(marker.getPosition());
      // A click shows the place in the panel beside the map, like the drawing.
      marker.addListener('click', () => {
        history.replaceState(null, '', `#${place.slug}`);
        selectPlace(place.slug, true);
      });
      markers[place.slug] = marker;
    });
    // The chosen place's marker gets a sun-yellow ring, like the drawing.
    const highlight = (slug) => Object.entries(markers).forEach(([key, marker]) => {
      const icon = marker.getIcon();
      const on = key === slug;
      marker.setIcon({ ...icon, strokeColor: on ? '#EBAA3A' : '#FFFFFF', strokeWeight: on ? 4 : 2 });
      marker.setZIndex(on ? 10 : 1);
    });
    document.addEventListener('placeselect', (event) => highlight(event.detail));
    highlight(document.querySelector('.place-bio.is-shown')?.id);
    if (places.length > 1) gmap.fitBounds(bounds, 40);
    // The key's filter hides markers too, and the map zooms to what is left.
    document.addEventListener('placefilter', (event) => {
      const shown = new google.maps.LatLngBounds();
      let count = 0;
      places.forEach((place) => {
        const visible = !event.detail || place.kind === event.detail;
        markers[place.slug].setVisible(visible);
        if (visible) { shown.extend(markers[place.slug].getPosition()); count += 1; }
      });
      if (count > 1) gmap.fitBounds(shown, 40);
      else if (count === 1) gmap.panTo(shown.getCenter());
    });
  };

  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(gmapFigure.dataset.key)}&loading=async&callback=initImpactMap`;
  script.async = true;
  script.onerror = restoreDrawing;
  document.head.append(script);
}

// ---------- Home: photo gallery viewer ----------
// Each photo link opens a larger copy in a dialog; arrows and the keyboard
// step through them. Without this script the link opens the file itself.
const gallery = document.querySelector('[data-gallery]');
const lightbox = document.querySelector('[data-lightbox]');
if (gallery && lightbox && typeof lightbox.showModal === 'function') {
  const items = [...gallery.querySelectorAll('[data-gallery-item]')];
  const big = lightbox.querySelector('img');
  const caption = lightbox.querySelector('.lightbox__caption');
  let at = 0;
  const show = (i) => {
    at = (i + items.length) % items.length;
    const alt = items[at].querySelector('img').alt;
    big.src = items[at].href;
    big.alt = alt;
    caption.textContent = alt;
  };
  items.forEach((link, i) => link.addEventListener('click', (event) => {
    event.preventDefault();
    show(i);
    lightbox.showModal();
  }));
  lightbox.querySelector('[data-lightbox-prev]').addEventListener('click', () => show(at - 1));
  lightbox.querySelector('[data-lightbox-next]').addEventListener('click', () => show(at + 1));
  lightbox.querySelector('[data-lightbox-close]').addEventListener('click', () => lightbox.close());
  // A click on the dark backdrop (the dialog itself, not its contents) closes it.
  lightbox.addEventListener('click', (event) => { if (event.target === lightbox) lightbox.close(); });
  lightbox.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(at - 1);
    if (event.key === 'ArrowRight') show(at + 1);
  });
}

// ---------- About page: history timeline ----------
// Each point is a tab. Without this script every story is shown in a list.
document.querySelectorAll('[data-history]').forEach((history) => {
  const tabs = [...history.querySelectorAll('[role="tab"]')];
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));

  const select = (i, focus) => {
    tabs.forEach((t, k) => {
      const on = k === i;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    });
    // Keep the chosen point in view when the line scrolls on small screens.
    const line = tabs[i].closest('.history__line');
    const li = tabs[i].parentElement;
    line.scrollTo({ left: li.offsetLeft - (line.clientWidth - li.offsetWidth) / 2, behavior: motionOK ? 'smooth' : 'auto' });
    if (focus) tabs[i].focus({ preventScroll: true });
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', (e) => {
      const moves = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
      if (!(e.key in moves)) return;
      e.preventDefault();
      select((moves[e.key] + tabs.length) % tabs.length, true);
    });
  });

  select(0);
});
