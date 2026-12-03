// Impact: Overview by pillar (/admin/impact). What each pillar adds up to,
// from approved field entries only. Read only; nothing is typed here.
// The figures come from services/results.js through services/impactReport.js,
// so they are the public site's figures for the same period.
const express = require('express');
const staffAuth = require('../../services/staffAuth');
const results = require('../../services/results');
const impact = require('../../services/impactReport');

const router = express.Router();
// The trend on each card shows at most the five newest years that have approved reports.
const TREND_YEARS = 5;

// Every role may open it (viewer and up): the page only reads totals and changes nothing.
router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    const period = impact.readPeriod(req.query);
    const [pillars, years] = await Promise.all([impact.pillars(), results.years()]);
    const trendYears = years.slice(0, TREND_YEARS).reverse(); // oldest first, left to right
    const cards = [];
    for (const pillar of pillars) {
      const [figures, trend] = await Promise.all([
        impact.summary(pillar.pillar_id, period.opts),
        // People served in each calendar year, by the same rule as the total.
        Promise.all(trendYears.map(async (year) => {
          const p = await results.people(pillar.pillar_id, { from: `${year}-01-01`, to: `${year}-12-31` });
          return { year, people: p.named + p.headcount };
        })),
      ]);
      // Why at least 1: the page divides by trendMax to size the bars, and a pillar with no people yet must not divide by zero.
      cards.push({ pillar, figures, trend, trendMax: Math.max(1, ...trend.map((t) => t.people)) });
    }
    // Why no-store: this is a staff page, so no browser or proxy keeps a copy.
    res.set('Cache-Control', 'no-store');
    res.render('admin/impact', {
      title: 'Overview by pillar | SR&C staff', description: 'What each pillar adds up to, from approved field entries.', noindex: true,
      cards, years, period, sbd: impact.sbd,
      // One scale for every spending bar, so pillars can be compared by eye.
      spendMax: Math.max(1, ...cards.flatMap((c) => c.figures.spending.map((s) => s.amount))),
      // True only when every pillar is still showing sample figures. The page then says so.
      sample: cards.every((c) => c.figures.sample),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
