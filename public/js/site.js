// Enhancements only. Every page is complete with this file blocked or still
// loading, which matters on a slow connection. Motion is skipped for visitors
// who ask their device to reduce it.

// Why "no-preference" and not "reduce": a browser that cannot answer the
// question gets the still page, which is the safe side.
const motionOK = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
const clamp = (n) => Math.min(1, Math.max(0, n));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Header: see-through over a photo opening, navy once scrolled past it ----------
const header = document.querySelector('[data-header]');
const hero = document.querySelector('[data-hero]');
if (header && hero) {
  const setSolid = () => {
    // Navy when the photo's bottom edge has passed under the header.
    header.classList.toggle('is-clear', hero.getBoundingClientRect().bottom >= header.offsetHeight + 8);
  };
  // Why passive: the listener promises not to block scrolling, so the page stays smooth.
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
  // What shows inside the "o" at the start, as a share of the photo's width
  // and height: the thatched roof, so the ring never sits over anyone's face
  // (Brook's call).
  const START = { x: 0.66, y: 0.29, size: 0.07 };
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
    // object-position: 50% 0%), and how far to shrink it to fit the "o".
    // The photo's own box is used, not the stage's: on phones it is taller
    // than the stage (see .intro__photo img in site.css).
    const nw = (photo.getAttribute('width') | 0) || 1600;
    const nh = (photo.getAttribute('height') | 0) || 1200;
    const pw = photo.offsetWidth, ph = photo.offsetHeight;
    const fit = Math.max(pw / nw, ph / nh);
    base.fx = photo.offsetLeft + (pw - nw * fit) * 0.5 + START.x * nw * fit;
    base.fy = photo.offsetTop + START.y * nh * fit;
    base.s0 = Math.min(1, (base.r * 2) / (START.size * nw * fit));
    question.style.transformOrigin = `${o.left + o.width / 2 - q.left}px ${o.top + o.height / 2 - q.top}px`;
    update();
  };

  // Why: At most one update per drawn frame, however many scroll events arrive.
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
// The photo behind drifts a little slower than the page, and the people grow
// up from the bottom edge as the panel comes into view, so the three layers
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
    // 1 while the section's top is still low on the screen, 0 once it is in
    // the top half: the people grow from their feet to full size. Scaling
    // from the bottom keeps their feet on the section's bottom edge.
    const small = clamp((box.top - vh * 0.1) / (vh * 0.5));
    people.style.transform = `scale(${1 - small * 0.12})`;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

// ---------- Scroll reveal and counting numbers ----------
// Why: Blocks are hidden only by this script. With reduced motion, or in a
// browser without IntersectionObserver, nothing is hidden and all of it shows.
if (motionOK && 'IntersectionObserver' in window) {
  // The blocks that arrive on their own. Home's blocks came first; the rest
  // are the main blocks of the other pages (team review, 3 Dec 2026).
  const named =
    '.section h2, .section .lead, .statement, .tile, .card, .rows > li, .timeline > li, .values > li, .shot, .photo, .facts, .figures > div, .film, .form, .share__buttons, .places > li, ' +
    '.work__results, .work__group, .work__note, .uni-card, .uni-steps > li, .hero__aims > li, .flow > li, .values-row > li, .leaders__shot, .history, .legal-list > li, .partners > li, ' +
    '.dash__kpis > div, .dash__chart, .bstats > div, .contact-office';
  const targets = new Set(document.querySelectorAll(named));
  // Everything else: a whole block directly inside a section, unless a part of
  // it (or the block it sits in) already arrives on its own.
  document.querySelectorAll('main section > .wrap > *, .hero__text > *').forEach((el) => {
    if (el.matches('.sr-only') || el.closest(named) || el.querySelector(named)) return;
    targets.add(el);
  });
  // Items that sit side by side arrive one after another.
  const inRow = '.tile, .card, .values > li, .figures > div, .uni-card, .uni-steps > li, .hero__aims > li, .flow > li, .values-row > li, .legal-list > li, .partners > li, .dash__kpis > div, .dash__chart, .bstats > div, .work__group';
  // Photos and statements keep their classes: the stylesheet goes on using
  // them after the block has arrived.
  const keeps = '.shot, .statement';
  const seen = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        seen.unobserve(el);
        el.classList.add('is-in');
        if (el.matches(keeps)) return;
        // Once it has arrived the block goes back to its own styles, so its
        // own hover movement (a problem card lifts) is not overridden.
        const done = (event) => {
          if (event.target !== el || event.propertyName !== 'opacity') return;
          el.removeEventListener('transitionend', done);
          el.classList.remove('reveal', 'is-in');
          // Tells the stylesheet not to run the page-opening rise on it again.
          el.classList.add('arrived');
          el.style.removeProperty('--delay');
        };
        el.addEventListener('transitionend', done);
      });
    },
    // Why: The bottom edge is pulled in a little, so a block arrives once it is clearly on screen and not at its first pixel.
    { rootMargin: '0px 0px -8% 0px' }
  );
  targets.forEach((el) => {
    // Leave anything already on screen alone, so nothing blinks on load. The
    // opening of each page rises in through the stylesheet instead (.hero__text
    // and the first section in site.css), which starts with the first paint.
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    // At most six steps, so the end of a long list does not wait a second.
    const index = Math.min([...el.parentElement.children].indexOf(el), 6);
    if (el.matches(inRow)) el.style.setProperty('--delay', index * 90 + 'ms');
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
  // Why 0.6: the count starts when most of the number is on screen, so the visitor sees it run.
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
  // Why -1: the script can move focus to the step line so it is read out,
  // but the line is not a stop in the Tab order.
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

// "Share our message" panels (views/partials/share.ejs): the footer card, and
// a page builder share block when a page has one. On a phone the button opens
// the phone's own share sheet with this page's address and title. Anywhere
// else it copies the address and the button itself says "Link copied", with
// the same words in the status line for screen readers.
document.querySelectorAll('[data-share]').forEach((button) => {
  const status = button.closest('.share__buttons').parentElement.querySelector('.share__status');
  const label = button.querySelector('[data-share-label]');
  const url = button.href;
  // Why "coarse pointer": a laptop browser may also offer a share sheet, but
  // the team asked for it on phones; on a computer copying is quicker.
  const sheet = Boolean(navigator.share) && window.matchMedia('(pointer: coarse)').matches;
  const idle = sheet ? 'Share' : 'Copy link';
  label.textContent = idle;
  let timer;
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    if (sheet) {
      try {
        await navigator.share({ title: button.dataset.shareTitle, url });
        return;
      } catch (error) {
        // The visitor closed the sheet: nothing to do. Any other failure
        // falls through to copying the link.
        if (error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      button.classList.add('is-copied');
      label.textContent = 'Link copied';
      status.textContent = 'Link copied.';
      clearTimeout(timer);
      timer = setTimeout(() => {
        button.classList.remove('is-copied');
        label.textContent = idle;
        status.textContent = '';
      }, 4000);
    } catch {
      // Why: Copying can be refused (an older browser, or no permission), so the
      // address is shown for the visitor to copy by hand.
      status.textContent = 'Copy this link: ' + url;
    }
  });
});

// ---------- University project board: filter by area of work ----------
// Without this script the buttons stay hidden and every problem shows.
document.querySelectorAll('[data-uni-filter]').forEach((filter) => {
  const chips = [...filter.querySelectorAll('[data-area]')];
  const cards = [...document.querySelectorAll('.uni-card[data-area]')];
  const count = document.querySelector('[data-uni-count]');
  filter.hidden = false;
  chips.forEach((chip) => chip.addEventListener('click', () => {
    const area = chip.dataset.area;
    chips.forEach((c) => c.setAttribute('aria-pressed', c === chip));
    let shown = 0;
    cards.forEach((card) => {
      card.hidden = !!area && card.dataset.area !== area;
      if (!card.hidden) shown += 1;
    });
    count.textContent = `Showing ${shown} ${shown === 1 ? 'problem' : 'problems'}.`;
  }));
});

// ---------- CMS video blocks ----------
// A video block is only a play button. The YouTube or Vimeo player (with its
// scripts and cookies) is built when someone presses it, so a page with a
// video costs nothing extra until then. Only these two hosts are accepted.
document.querySelectorAll('[data-video-embed]').forEach((play) => {
  play.addEventListener('click', (event) => {
    const src = play.dataset.videoEmbed;
    if (!/^https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/.test(src)) return; // let the link open the video instead
    event.preventDefault();
    const frame = document.createElement('iframe');
    frame.src = src;
    frame.title = play.dataset.videoTitle || 'Video';
    frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    play.replaceWith(frame);
    frame.focus();
  });
});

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
      // Why replaceState: the address names the place so it can be shared, without
      // adding a Back step for every place the visitor looks at.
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

// ---------- Impact map: zoom to the chosen place ----------
// Choosing a place, in the list or on the map, zooms the map in on it; closing
// the place zooms back out (Brook, 2 Dec 2026). On a computer the cards float
// over the map, so the place is centred in the open space between them.
const mapFigure = document.querySelector('[data-impact] .map');
const mapOpenCentre = () => {
  const box = mapFigure.getBoundingClientRect();
  let left = box.left;
  let right = box.right;
  let bottom = box.bottom;
  if (!stackedMap.matches) {
    const side = document.querySelector('.impact__side');
    const panel = document.querySelector('.place-panel.has-place');
    if (side) left = side.getBoundingClientRect().right;
    if (panel) right = panel.getBoundingClientRect().left;
    // The footer wave covers the bottom of the full-screen map.
    bottom -= parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--wave')) || 0;
  }
  return { x: (left + right) / 2, y: (box.top + bottom) / 2 };
};
// Same width as the CSS that stacks the map, list and details on phones.
const stackedMap = window.matchMedia('(max-width: 959px)');

const drawnMap = mapFigure && mapFigure.querySelector('svg');
if (drawnMap) {
  const ZOOM = 3.5;
  const full = drawnMap.viewBox.baseVal;
  const home = { x: full.x, y: full.y, w: full.width, h: full.height };
  let view = { ...home };
  let frame = 0;
  const markers = [...drawnMap.querySelectorAll('[data-place]')];
  const apply = (v) => {
    view = v;
    drawnMap.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    // Markers keep their on-screen size as the map zooms, so they don't
    // swell into big blobs over the islands.
    const scale = v.w / home.w;
    markers.forEach((a) => { a.style.transform = `scale(${scale})`; });
  };
  // The viewBox that puts map point (px, py) at the open centre, zoomed in.
  const viewFor = (px, py) => {
    const w = home.w / ZOOM;
    const h = home.h / ZOOM;
    const box = drawnMap.getBoundingClientRect();
    const s = Math.min(box.width / w, box.height / h); // the drawing keeps its shape (meet)
    const padX = (box.width - w * s) / 2;
    const padY = (box.height - h * s) / 2;
    const centre = mapOpenCentre();
    return { x: px - (centre.x - box.left - padX) / s, y: py - (centre.y - box.top - padY) / s, w, h };
  };
  const animateTo = (target) => {
    cancelAnimationFrame(frame);
    if (!motionOK) { apply(target); return; }
    const start = { ...view };
    const began = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - began) / 700);
      const e = 1 - Math.pow(1 - t, 3); // ease out
      apply({
        x: start.x + (target.x - start.x) * e,
        y: start.y + (target.y - start.y) * e,
        w: start.w + (target.w - start.w) * e,
        h: start.h + (target.h - start.h) * e,
      });
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  const zoomDrawn = (slug) => {
    const hit = slug && drawnMap.querySelector(`[data-place="${slug}"] .map__hit`);
    // A place off the drawing (such as Temotu) or no place at all: the whole map.
    if (!hit) { animateTo(home); return; }
    animateTo(viewFor(Number(hit.getAttribute('cx')), Number(hit.getAttribute('cy'))));
  };
  document.addEventListener('placeselect', (event) => zoomDrawn(event.detail));
  // The open place may have been chosen from a shared link before this ran.
  const open = document.querySelector('.place-bio.is-shown');
  if (open) zoomDrawn(open.id);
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
  // The list keeps its full height while a filter is on, so on a phone the map
  // and key under it stay where the visitor pressed.
  const list = document.querySelector('.place-pick ol');
  if (list && kind && !list.style.minHeight) list.style.minHeight = list.offsetHeight + 'px';
  if (list && !kind) list.style.minHeight = '';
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
// The key comes from the server's GOOGLE_MAPS_API_KEY setting (a Beanstalk environment
// property), passed to the page by routes/public/index.js as data-key. The page's
// security policy (services/securityHeaders.js) only allows Google's map addresses
// when that key is set. Restrict the key to solomonrise.org in Google Cloud.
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
    // Why: The server wrote the places into the page as JSON, so the map needs
    // no second request to our server.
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
    // Zoom in on the chosen place, one zoom level at a time so Google
    // animates it, then nudge it into the open space between the cards.
    // Closing the place zooms back out to show every place.
    const PLACE_ZOOM = 11;
    let zoomTimer = 0;
    const zoomGoogle = (slug) => {
      clearTimeout(zoomTimer);
      const marker = slug && markers[slug];
      if (!marker) { if (places.length > 1) gmap.fitBounds(bounds, 40); return; }
      const centreOnPlace = () => {
        gmap.panTo(marker.getPosition());
        const box = holder.getBoundingClientRect();
        const open = mapOpenCentre();
        gmap.panBy(box.left + box.width / 2 - open.x, box.top + box.height / 2 - open.y);
      };
      if (!motionOK) { gmap.setZoom(PLACE_ZOOM); centreOnPlace(); return; }
      centreOnPlace();
      const stepZoom = () => {
        const zoom = gmap.getZoom();
        if (zoom === PLACE_ZOOM) { centreOnPlace(); return; }
        gmap.setZoom(zoom + Math.sign(PLACE_ZOOM - zoom));
        zoomTimer = setTimeout(stepZoom, 160);
      };
      zoomTimer = setTimeout(stepZoom, 300);
    };
    document.addEventListener('placeselect', (event) => { highlight(event.detail); zoomGoogle(event.detail); });
    highlight(document.querySelector('.place-bio.is-shown')?.id);
    if (places.length > 1) gmap.fitBounds(bounds, 40);
    if (document.querySelector('.place-bio.is-shown')) zoomGoogle(document.querySelector('.place-bio.is-shown').id);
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

// ---------- About page: partner flip cards ----------
// A press turns a card over and back. A mouse hover also turns it (in CSS).
document.querySelectorAll('[data-pcard]').forEach((card) => {
  card.addEventListener('click', () => {
    card.setAttribute('aria-pressed', card.getAttribute('aria-pressed') !== 'true');
  });
});

// ---------- About page: history timeline ----------
// Each point is a tab. Without this script every story is shown in a list.
document.querySelectorAll('[data-history]').forEach((history) => {
  const tabs = [...history.querySelectorAll('[role="tab"]')];
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));

  const select = (i, focus) => {
    tabs.forEach((t, k) => {
      const on = k === i;
      t.setAttribute('aria-selected', on);
      // Why: Only the chosen tab is a Tab stop and the arrow keys move between
      // tabs. This is the keyboard pattern screen reader users expect for tabs.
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
