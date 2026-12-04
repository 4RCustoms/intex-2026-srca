// Give page: switches amounts between monthly and one time, and redraws what
// the chosen amount could help pay for. The wording comes from giveLines
// (public/js/give-lines.js), the same function the server used to draw the
// box, fed with the same figures: SR&C's approved field reports (data-facts)
// and the researched costs (data-items, services/givingEstimates.js).
// Without this script the form still works and shows the server's lines.

(function () {
  const form = document.getElementById('give-form');
  if (!form) return;
  // The figures come from data attributes on the form, because the site allows no inline script to hand them over.
  const facts = JSON.parse(form.dataset.facts);
  const items = JSON.parse(form.dataset.items);
  const amounts = JSON.parse(form.dataset.amounts);
  const achFrom = Number(form.dataset.ach);
  const custom = document.getElementById('custom_amount');
  const amountBox = form.querySelector('.give__amounts');
  const submit = document.getElementById('give-submit');

  const money = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0 });
  const freq = () => form.querySelector('[name="frequency"]:checked').value;
  // A typed amount wins over a chosen tier.
  const amount = () => {
    const typed = Number(String(custom.value).replace(/[$,\s]/g, ''));
    if (custom.value.trim() && Number.isFinite(typed)) return typed;
    const picked = form.querySelector('[name="amount"]:checked');
    return picked ? Number(picked.value) : 0;
  };

  // Monthly and one-time gifts suggest different amounts, so the four buttons are relabelled when the frequency changes.
  function drawAmounts() {
    const f = freq();
    const current = amount();
    amountBox.querySelectorAll('label').forEach((label, i) => {
      const value = amounts[f][i];
      const input = label.querySelector('input');
      input.value = value;
      label.querySelector('span').textContent = money(value);
    });
    // Keep the matching tier chosen, or the second one (the suggested gift).
    const match = [...amountBox.querySelectorAll('input')].find((i) => Number(i.value) === current);
    (match || amountBox.querySelectorAll('input')[1]).checked = !custom.value.trim();
  }

  // Redraws everything that depends on the amount: the button, the estimates and the bank note. Runs after every change.
  function update() {
    const f = freq();
    const a = amount();
    const monthly = f === 'monthly';
    // Why: The $5 and $50,000 limits in services/giving.js. This check only sets
    // the button; the server checks the amount again.
    const valid = a >= 5 && a <= 50000;
    submit.textContent = valid ? `Give ${money(a)}${monthly ? ' a Month' : ''}` : 'Choose an Amount';
    submit.disabled = !valid;
    form.querySelector('[data-monthly-note]').textContent = monthly ? ' Change or stop a monthly gift any time.' : '';

    // giveLines answers no lines for an amount outside the limits, and the
    // box is then hidden: an empty box would be read out as nothing.
    const box = document.getElementById('impact');
    // If give-lines.js did not load, hide the box: the server's lines would
    // be for a different amount once the donor changes it.
    const estimate = window.giveLines ? window.giveLines(a, f, items, facts) : { lines: [], note: '' };
    form.querySelector('[data-amount]').textContent = money(a) + (monthly ? ' a month' : '');
    box.querySelector('ul').replaceChildren(...estimate.lines.map((l) => {
      // Built from text nodes, never innerHTML: a business name from the
      // database is in these lines.
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = l.strong;
      li.append(l.before, b, l.after);
      return li;
    }));
    box.querySelector('[data-note]').textContent = estimate.note;
    box.hidden = !estimate.lines.length;

    // On a large one-time gift, point out the bank option and what it saves.
    const ach = document.getElementById('ach');
    if (valid && a >= achFrom) {
      // Stripe's standard US prices: 2.9% plus 30 cents for a card, 0.8% up to $5
      // for a bank transfer (docs/DONATIONS.md).
      const cardFee = a * 0.029 + 0.3;
      const bankFee = Math.min(a * 0.008, 5);
      ach.textContent = `Giving ${money(a)}? Choose "US bank account" on the next page. A card would cost SR&C about ${money(Math.round(cardFee))} in fees; a bank transfer costs at most ${money(bankFee)}.`;
      ach.hidden = false;
    } else {
      ach.hidden = true;
    }
  }

  // Why: Picking a tier or changing how often clears the typed amount, so the
  // form only ever holds one amount.
  form.addEventListener('change', (e) => {
    if (e.target.name === 'frequency') { custom.value = ''; drawAmounts(); }
    if (e.target.name === 'amount') custom.value = '';
    update();
  });
  // The link under the estimates points at a folded answer lower on the page.
  // Open it on the way, so the donor lands on the sources and not a closed row.
  form.querySelector('a[href="#give-estimates"]').addEventListener('click', () => {
    document.getElementById('give-estimates').open = true;
  });
  custom.addEventListener('input', () => {
    if (custom.value.trim()) amountBox.querySelectorAll('input').forEach((i) => { i.checked = false; });
    update();
  });
  update();
})();
