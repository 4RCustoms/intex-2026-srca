// Give page: switches amounts between monthly and one time, and shows what
// the chosen amount does, using figures the server worked out from SR&C's
// approved field reports (services/results.js givingFacts). Without this
// script the form still works; it just shows the general lines.

(function () {
  const form = document.getElementById('give-form');
  if (!form) return;
  // The figures come from data attributes on the form, because the site allows no inline script to hand them over.
  const facts = JSON.parse(form.dataset.facts);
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

  // Why: These lines are built with textContent, never innerHTML, so a business
  // name from the database cannot run as markup.
  function strong(text) {
    const b = document.createElement('strong');
    b.textContent = text;
    return b;
  }

  function line(parts) {
    const li = document.createElement('li');
    parts.forEach((p) => li.append(typeof p === 'string' ? document.createTextNode(p) : p));
    return li;
  }

  // Redraws everything that depends on the amount: the button, the estimates and the bank note. Runs after every change.
  function update() {
    const f = freq();
    const a = amount();
    const monthly = f === 'monthly';
    // Why: The $5 and $50,000 limits in services/giving.js. This check only sets
    // the button; the server checks the amount again.
    const valid = a >= 5 && a <= 50000;
    // The estimate box is on the page only when the server had figures for it.
    const list = document.querySelector('#impact ul');
    if (list) form.querySelector('[data-amount]').textContent = valid ? money(a) + (monthly ? ' a month' : '') : 'your gift';
    submit.textContent = valid ? `Give ${money(a)}${monthly ? ' a Month' : ''}` : 'Choose an Amount';
    submit.disabled = !valid;
    form.querySelector('[data-monthly-note]').textContent = monthly ? ' Change or stop a monthly gift any time.' : '';

    if (list) list.replaceChildren();
    if (list && valid) {
      // A monthly gift is compared over a year, so it reads in whole school terms.
      const yearly = monthly ? a * 12 : a;
      if (facts.termUsd) {
        const terms = yearly / facts.termUsd;
        list.append(terms >= 1
          ? line(['Pays ', strong(`${Math.floor(terms)} school term${Math.floor(terms) === 1 ? '' : 's'}`), monthly ? ' a year' : '', ' for students in SR&C programs'])
          : line(['Covers ', strong(`${Math.round(terms * 100)}% of a school term`), ' for one student']));
      }
      if (facts.smallestGap) {
        const g = facts.smallestGap;
        if (monthly) {
          const share = a / g.gapUsd;
          list.append(share >= 1
            ? line(['Covers ', strong(`all ${money(g.gapUsd)}`), ` ${g.name} needs each month to cover its costs, until it pays its own way`])
            : line(['Covers ', strong(`${Math.round(share * 100)}%`), ` of the ${money(g.gapUsd)} ${g.name} needs each month to cover its costs`]));
        } else {
          const months = a / g.gapUsd;
          list.append(months >= 1
            ? line(['Covers ', strong(`${Math.floor(months)} month${Math.floor(months) === 1 ? '' : 's'}`), ` of what ${g.name} is short while it grows to cover its own costs`])
            : line(['Covers ', strong(`${Math.round(months * 100)}% of a month`), ` of ${g.name}'s shortfall`]));
        }
      }
    }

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
  custom.addEventListener('input', () => {
    if (custom.value.trim()) amountBox.querySelectorAll('input').forEach((i) => { i.checked = false; });
    update();
  });
  update();
})();
