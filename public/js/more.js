// "See more" on phones. Long lists and extra paragraphs are folded away on
// small screens so a page is quick to scan; one tap opens them. On wider
// screens everything shows as normal. Without JavaScript nothing is hidden.
//
//   <dl data-more-items="3" data-more-label="See all 5 results">  shows the first 3 children
//   <p data-more-text data-more-label="Read more">                 hidden until tapped
(function () {
  const phone = window.matchMedia('(max-width: 699px)');
  const refresh = [];

  // Builds the 'See more' / 'See less' button. aria-expanded tells screen readers whether
  // the hidden part is open.
  function makeButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'more-toggle';
    button.textContent = label;
    button.setAttribute('aria-expanded', 'false');
    return button;
  }

  document.querySelectorAll('[data-more-items]').forEach((list) => {
    const limit = Number(list.dataset.moreItems) || 3;
    const items = [...list.children];
    if (items.length <= limit) return;
    const more = list.dataset.moreLabel || `See all ${items.length}`;
    const button = makeButton(more);
    list.after(button);
    let open = false;
    const apply = () => {
      const fold = phone.matches && !open;
      items.forEach((item, i) => { item.hidden = fold && i >= limit; });
      button.hidden = !phone.matches;
      button.textContent = open ? 'Show less' : more;
      button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', () => {
      open = !open;
      apply();
      if (!open) list.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    refresh.push(apply);
    apply();
  });

  document.querySelectorAll('[data-more-text]').forEach((text) => {
    const more = text.dataset.moreLabel || 'Read more';
    const button = makeButton(more);
    text.after(button);
    let open = false;
    const apply = () => {
      text.hidden = phone.matches && !open;
      button.hidden = !phone.matches;
      button.textContent = open ? 'Show less' : more;
      button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', () => { open = !open; apply(); });
    refresh.push(apply);
    apply();
  });

  phone.addEventListener('change', () => refresh.forEach((apply) => apply()));
})();
