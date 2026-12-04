// The lines in the "could help pay for" box on the Give page, for one amount.
//
// Why this file is in public/js and is also loaded by the server
// (services/givingEstimates.js): the box is drawn twice, once by the server so
// it is there with scripts off, and again by public/js/give.js each time the
// donor changes the amount. One function used by both means the two can never
// word the same gift differently. It has no figures of its own: the caller
// passes them in.
//
// giveLines(amount, frequency, items, facts) answers
//   { lines: [{ before, strong, after, from }], note: 'text under the lines' }
// A line is three pieces of text so the page can make the number stand out
// without this file writing any HTML. `from` is 'reports' (SR&C's own approved
// field reports) or 'research' (published costs).

(function (root, make) {
  // Node gets it through require; the browser gets window.giveLines.
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.giveLines = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const MOST = 3; // More than three lines pushes the Give button off a phone screen.

  // Shares of one thing, largest first. A share is rounded DOWN to the nearest
  // of these so the page never claims more than the gift covers. The last one
  // is the floor: under 5% of a cost is too small to mean anything to a donor.
  const SHARES = [
    [0.75, 'three quarters'], [2 / 3, 'two thirds'], [0.5, 'half'], [1 / 3, 'a third'],
    [0.25, 'a quarter'], [0.2, 'a fifth'], [0.1, 'a tenth'], [0.05, 'one twentieth'],
  ];

  const money = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0 });
  const count = (n) => (n === 1 ? 'one' : n.toLocaleString('en-US'));

  // Lines from SR&C's own approved reports. These are real figures, so they
  // come first and are stated without "about".
  function reportLines(amount, monthly, facts) {
    const out = [];
    const yearly = monthly ? amount * 12 : amount;
    if (facts.termUsd) {
      const terms = Math.floor(yearly / facts.termUsd);
      out.push(terms >= 1
        ? { before: '', strong: `${count(terms)} school term${terms === 1 ? '' : 's'}`, after: `${monthly ? ' a year' : ''} for students in SR&C programs` }
        : { before: '', strong: `${Math.floor((yearly / facts.termUsd) * 100)}% of a school term`, after: ' for one student' });
    }
    if (facts.smallestGap) {
      const g = facts.smallestGap;
      const share = amount / g.gapUsd;
      if (monthly) {
        out.push(share >= 1
          ? { before: '', strong: `All ${money(g.gapUsd)}`, after: ` ${g.name} needs each month to cover its costs, until it pays its own way` }
          : { before: '', strong: `${Math.floor(share * 100)}%`, after: ` of the ${money(g.gapUsd)} ${g.name} needs each month to cover its costs` });
      } else {
        out.push(share >= 1
          ? { before: '', strong: `${count(Math.floor(share))} month${Math.floor(share) === 1 ? '' : 's'}`, after: ` of what ${g.name} is short while it grows to cover its own costs` }
          : { before: '', strong: `${Math.floor(share * 100)}% of a month`, after: ` of ${g.name}'s shortfall` });
      }
    }
    // A share that rounds down to 0% would read as "0", which says nothing.
    return out.filter((l) => !/^0%/.test(l.strong)).map((l) => ({ ...l, from: 'reports' }));
  }

  // Lines from the researched costs. One line per area of work at most, so a
  // donor sees the range of SR&C's work and not three kinds of school fee.
  function researchLines(amount, monthly, items, skipAreas) {
    const total = monthly ? amount * 12 : amount;
    const best = new Map();
    items.forEach((item, order) => {
      if (skipAreas.includes(item.area)) return;
      const ratio = total / item.usd;
      const whole = Math.floor(ratio); // Always down: never promise the next one.
      const share = SHARES.find(([least]) => ratio >= least);
      if (whole < 1 && !share) return;
      const pick = { item, order, whole, ratio, share: share && share[1] };
      const held = best.get(item.area);
      // Within an area: a whole thing beats a share, and the dearer thing a
      // gift fully covers (the smaller count) is easier to picture than
      // hundreds of a cheap one.
      const better = !held
        || (pick.whole >= 1 && held.whole < 1)
        || (pick.whole >= 1 && held.whole >= 1 && pick.whole < held.whole)
        || (pick.whole < 1 && held.whole < 1 && pick.ratio > held.ratio);
      if (better) best.set(item.area, pick);
    });
    // Across areas: whole things first, small counts before large ones, then
    // the largest shares. Ties keep the order of the items list.
    const picks = [...best.values()].sort((a, b) => {
      if ((a.whole >= 1) !== (b.whole >= 1)) return a.whole >= 1 ? -1 : 1;
      if (a.whole >= 1 && a.whole !== b.whole) return a.whole - b.whole;
      if (a.whole < 1 && a.ratio !== b.ratio) return b.ratio - a.ratio;
      return a.order - b.order;
    });
    // "In 12 months": a monthly gift is counted over a year, and the line says so.
    const before = monthly ? 'In 12 months, about ' : 'About ';
    return picks.map(({ item, whole, share }) => (whole >= 1
      ? { before, strong: count(whole), after: ` ${whole === 1 ? item.one : item.many}`, from: 'research' }
      : { before, strong: share, after: ` of one ${item.one}`, from: 'research' }));
  }

  return function giveLines(amount, frequency, items, facts) {
    const a = Number(amount);
    // Same limits as the form (services/giving.js): outside them there is no
    // gift to describe, and a bad number must never reach the page as "NaN".
    if (!Number.isFinite(a) || a < 5 || a > 50000) return { lines: [], note: '' };
    const monthly = frequency === 'monthly';
    const f = facts || {};
    const real = reportLines(a, monthly, f);
    // Why skip: where SR&C's own reports give a figure for an area, the
    // researched figure for the same area would be a second, different answer.
    const skip = [];
    if (f.termUsd) skip.push('school');
    if (f.smallestGap) skip.push('jobs');
    const lines = real.concat(researchLines(a, monthly, items || [], skip)).slice(0, MOST);
    // The note says where the lines come from, so an estimate is never read
    // as SR&C's own price or as a promise about one gift.
    const parts = [];
    if (lines.some((l) => l.from === 'reports')) parts.push("Figures without \"about\" come from SR&C's approved field reports.");
    if (lines.some((l) => l.from === 'research')) parts.push('Estimates from published costs in the Solomon Islands and Pacific region.');
    // Why: every line is worked out from the whole gift. Without this a donor
    // could add the lines up and think one gift pays for all of them.
    if (lines.length > 1) parts.push('Each line counts the whole gift on its own, so read them as "or", not "and".');
    if (lines.length) parts.push('Gifts go where the need is greatest.');
    return { lines, note: parts.join(' ') };
  };
});
