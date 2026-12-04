// Check of the "could help pay for" lines on the Give page
// (services/givingEstimates.js and public/js/give-lines.js). No server and no
// database: the function is pure, so this only calls it and reads the answer.
//
//   node tools/giving-estimates-check.js
//
// Exits with 1 if any check fails, so it can stop a deploy script.
const estimates = require('../services/givingEstimates');

let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) { passed += 1; if (process.env.VERBOSE) console.log(`  ok    ${name}`); } else { failures.push(name); console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
}
const text = (l) => l.before + l.strong + l.after;
const run = (amount, frequency, facts = {}) => estimates.estimate(amount, frequency, facts);

// Every item must carry a source a donor can open, and a cost above zero
// (the function divides by it).
estimates.ITEMS.forEach((item) => {
  check(`${item.key}: cost is a whole number of dollars above zero`, Number.isInteger(item.usd) && item.usd > 0);
  check(`${item.key}: has a source link`, /^https:\/\//.test(item.sourceUrl) && Boolean(item.sourceName) && Boolean(item.checked));
  check(`${item.key}: has wording`, Boolean(item.one && item.many && item.label && item.basis && item.area));
});
check('the page gets no source text', estimates.forPage().every((i) => !('sourceUrl' in i) && !('basis' in i)));

// The amounts a donor is most likely to choose, and the two limits.
const AMOUNTS = [5, 25, 50, 100, 250, 1000, 5000, 50000];
['once', 'monthly'].forEach((frequency) => {
  AMOUNTS.forEach((amount) => {
    const { lines, note } = run(amount, frequency);
    const all = lines.map(text);
    const name = `$${amount} ${frequency}`;
    check(`${name}: one to three lines`, lines.length >= 1 && lines.length <= 3, String(lines.length));
    check(`${name}: no NaN, undefined or Infinity`, all.every((t) => !/NaN|undefined|Infinity/.test(t)), all.join(' | '));
    // "0" alone as the count, or "0%": a line that says the gift does nothing.
    check(`${name}: no zero line`, lines.every((l) => !/^0(%|$| )/.test(l.strong)), all.join(' | '));
    check(`${name}: every researched line says "about"`, lines.every((l) => /about /i.test(l.before)), all.join(' | '));
    const areas = lines.map((l) => estimates.ITEMS.find((i) => l.after.endsWith(i.one) || l.after.endsWith(i.many)).area);
    check(`${name}: one line per area of work`, new Set(areas).size === areas.length, areas.join(', '));
    check(`${name}: the note calls them estimates`, /^Estimates from published costs/.test(note) && /Gifts go where the need is greatest\.$/.test(note));
    // More than one line: the note must say the lines are not added together.
    check(`${name}: the note says each line is the whole gift`, lines.length < 2 || /Each line counts the whole gift on its own/.test(note), note);
    if (frequency === 'monthly') check(`${name}: says the count is over 12 months`, lines.every((l) => l.before.startsWith('In 12 months')));
  });
});

// Counts are rounded down and shares never say more than the gift covers.
const cost = (key) => estimates.ITEMS.find((i) => i.key === key).usd;
const roof = cost('roofing');
check('one dollar short of two sheets is one sheet', text(run(roof * 2 - 1, 'once').lines.find((l) => /roofing/.test(l.after))).startsWith('About one sheet'));
check('exactly two sheets is 2', text(run(roof * 2, 'once').lines.find((l) => /roofing/.test(l.after))).startsWith('About 2 sheets'));
check('a monthly gift is counted over 12 months', run(roof, 'monthly').lines.some((l) => l.strong === '12' && /roofing/.test(l.after)));
check('under one unit is a share, in words', run(cost('fees_junior') / 2, 'once').lines.some((l) => l.strong === 'half' && /junior/.test(l.after)));
check('a share is rounded down', run(cost('fees_junior') * 0.49, 'once').lines.some((l) => l.strong === 'a third' && /junior/.test(l.after)));
check('a share under 5% gets no line', !run(5, 'once').lines.some((l) => /rainwater|laptop|start-up/.test(l.after)));

// Outside the form's limits, or not a number: nothing to show.
[0, 4.99, 50001, -20, NaN, 'abc', undefined].forEach((bad) => {
  const { lines, note } = run(bad, 'once');
  check(`no lines for ${String(bad)}`, lines.length === 0 && note === '');
});

// SR&C's own figures from approved reports come first and replace the
// researched figure for the same area of work.
const facts = { termUsd: 40, smallestGap: { name: 'Test Bakery', gapUsd: 120 }, businessesShort: 1, rate: 8.4 };
const real = run(100, 'once', facts);
check('real figures: the first two lines are from reports', real.lines[0].from === 'reports' && real.lines[1].from === 'reports');
check('real figures: school terms are counted from the report figure', text(real.lines[0]) === '2 school terms for students in SR&C programs', text(real.lines[0]));
check('real figures: no researched school fee line', !real.lines.some((l) => l.from === 'research' && /school fees/.test(l.after)));
check('real figures: no researched business line', !real.lines.some((l) => /start-up/.test(l.after)));
check('real figures: still at most three lines', real.lines.length <= 3);
check('real figures: the note names the reports', /approved field reports/.test(real.note));
const tuitionOnly = run(1000, 'once', { termUsd: 40, smallestGap: null });
check('tuition only: researched lines fill the rest, without school fees', tuitionOnly.lines.length === 3 && tuitionOnly.lines[0].from === 'reports' && !tuitionOnly.lines.slice(1).some((l) => /school fees/.test(l.after)));
const small = run(5, 'once', { termUsd: 2000, smallestGap: { name: 'Test Bakery', gapUsd: 5000 } });
check('real figures too small to show give no "0%" line', small.lines.every((l) => !/^0/.test(l.strong)), small.lines.map(text).join(' | '));

console.log(`${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
