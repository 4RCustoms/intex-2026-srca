// What a gift could help pay for, when SR&C has no approved field reports to
// work it out from (services/results.js givingFacts). The Give page shows these
// as estimates, with each source listed lower on the page.
//
// These are NOT SR&C's own prices. They are typical costs from published
// sources in the Solomon Islands and the Pacific region, read on 3 December
// 2026. Where SR&C's approved reports give a real figure for the same area of
// work, the page uses that and leaves the researched one out
// (public/js/give-lines.js).
//
// How each US dollar figure was set:
//   - Solomon Islands dollars (SBD) are converted at the Central Bank of
//     Solomon Islands indicative rate, 1 SBD = 0.1222 US dollars (4 December
//     2026 in Honiara, https://www.cbsi.com.sb/data-statistics/exchange-rates/todays-exchange-rates).
//   - Australian dollars use the same table: 1 SBD = 0.1843 AUD, so
//     1 AUD = 0.1222 / 0.1843 = 0.663 US dollars.
//   - Each figure is then rounded UP. A cost that is a little too high makes
//     the page say a gift does slightly less than it may; a cost that is too
//     low would overstate what a gift does.
// The site's own reports are converted at SBD_PER_USD in services/results.js.
// That rate is not used here, because these figures were read on one known
// day and the bank's rate for that day is the honest one to record.
//
// To change a figure: edit `usd` and the source fields of the item, then run
//   node tools/giving-estimates-check.js
// To drop an item, delete it. Do not add one without a published source.

const giveLines = require('../public/js/give-lines');

const CHECKED = 'December 2026';

// The order matters only for ties: the items the owner asked for by name
// (computers, water) come first.
// area: one line per area is shown, so the three lines cover different work.
// one / many: the words after the number ("one <one>", "3 <many>").
const ITEMS = [
  {
    // An Australian foundation's 10,000 dollar grant was to give 25 high school
    // students a refurbished laptop each, through a charity that also equips
    // Pacific schools: 400 a laptop. The page writes "$10,000" with no currency
    // name; it is read as Australian dollars because the foundation and the
    // program are both in Australia. 400 x 0.663 = 265, rounded up to 275.
    // Shipping to the Solomon Islands is not in this figure, which is one
    // reason it is rounded up. This is the weakest source in the list: it is
    // one grant in another country. Replace it when SR&C has a real quote.
    key: 'laptop',
    area: 'computers',
    usd: 275,
    one: 'refurbished laptop for a student',
    many: 'refurbished laptops for students',
    label: 'A refurbished laptop for a student',
    basis: 'An Australian foundation gave a charity 10,000 Australian dollars to supply 25 students with a refurbished laptop each, which is 400 Australian dollars a laptop. This was a program in Australia, not the Solomon Islands; shipping there is extra.',
    sourceName: 'Lyone Foundation, grant to LiteHaus International (June 2024)',
    sourceUrl: 'https://lyonefoundation.com.au/?p=4548',
    checked: CHECKED,
  },
  {
    // Two 5,000 litre tanks were valued at SBD 16,000: SBD 8,000 a tank.
    // 8,000 x 0.1222 = 978, rounded up to 1,000. The tank only: gutters, a
    // base and boat freight to an outer island cost more.
    key: 'tank',
    area: 'water',
    usd: 1000,
    one: 'rainwater tank that holds 5,000 litres',
    many: 'rainwater tanks that hold 5,000 litres each',
    label: 'A 5,000 litre rainwater tank',
    basis: 'Two 5,000 litre tanks given to a Honiara community were valued at 16,000 Solomon Islands dollars, which is 8,000 a tank. Gutters, a base, and freight are extra.',
    sourceName: 'Royal Solomon Islands Police Force media release (17 August 2026)',
    sourceUrl: 'https://www.rsipf.gov.sb/sites/default/files/20260817-Media%20Release-Burns%20Creek%20community%20receive%20water%20tank-Final_0.pdf',
    checked: CHECKED,
  },
  {
    // The most a school outside town may charge a junior secondary day
    // student for 2026: SBD 800 a year. 800 x 0.1222 = 98, rounded up to 100.
    // The legal maximum is used because it cannot understate the cost.
    key: 'fees_junior',
    area: 'school',
    usd: 100,
    one: "student's school fees for a year (junior secondary)",
    many: "students' school fees for a year (junior secondary)",
    label: 'A year of school fees, junior secondary',
    basis: 'The most a school outside town may charge a junior secondary day student in 2026 is 800 Solomon Islands dollars a year.',
    sourceName: 'Ministry of Education and Human Resources Development notice (21 January 2026)',
    sourceUrl: 'https://solomons.gov.sb/commencement-date-of-the-2026-academic-year/',
    checked: CHECKED,
  },
  {
    // Same notice: SBD 3,000 a year for a senior secondary day student outside
    // town. 3,000 x 0.1222 = 367, rounded up to 375. Boarding costs more.
    key: 'fees_senior',
    area: 'school',
    usd: 375,
    one: "student's school fees for a year (senior secondary)",
    many: "students' school fees for a year (senior secondary)",
    label: 'A year of school fees, senior secondary',
    basis: 'The most a school outside town may charge a senior secondary day student in 2026 is 3,000 Solomon Islands dollars a year. Boarding students pay more.',
    sourceName: 'Ministry of Education and Human Resources Development notice (21 January 2026)',
    sourceUrl: 'https://solomons.gov.sb/commencement-date-of-the-2026-academic-year/',
    checked: CHECKED,
  },
  {
    // 492 roofing sheets were valued at "over SBD 73,000": at least SBD 148 a
    // sheet. 148.4 x 0.1222 = 18.13, rounded up to 20 because the source says
    // "over".
    key: 'roofing',
    area: 'homes',
    usd: 20,
    one: 'sheet of roofing iron for a home repair',
    many: 'sheets of roofing iron for home repairs',
    label: 'A sheet of roofing iron',
    basis: 'A delivery of 492 roofing sheets on Guadalcanal was valued at over 73,000 Solomon Islands dollars, which is about 148 a sheet.',
    sourceName: 'Ministry of Rural Development release, Solomon Islands Government (30 June 2025)',
    sourceUrl: 'https://solomons.gov.sb/north-guadalcanal-constituency-a-model-for-community-partnership-social-change-and-development/',
    checked: CHECKED,
  },
  {
    // A seed grant given to a woman-run craft business in Honiara: SBD 5,000.
    // 5,000 x 0.1222 = 611, rounded up to 625. It stands for the size of
    // start-up money a small business there is given, not SR&C's own costs.
    key: 'seed_grant',
    area: 'jobs',
    usd: 625,
    one: 'start-up grant for a small business',
    many: 'start-up grants for small businesses',
    label: 'A start-up grant for a small business',
    basis: 'A training program for women in business gave a Honiara craft shop a seed grant of 5,000 Solomon Islands dollars.',
    sourceName: 'News report on an Academy for Women Entrepreneurs seed grant (10 January 2025)',
    sourceUrl: 'https://womensmedia.islesmedia.net/betty-akao-receives-first-ever-awe-grant-to-boost-solomon-islands-craft-business/',
    checked: CHECKED,
  },
];

// What the browser needs to redraw the lines: no sources, so the page stays small.
const forPage = () => ITEMS.map(({ key, area, usd, one, many }) => ({ key, area, usd, one, many }));

// The lines for one gift. `facts` is results.givingFacts(); its real figures
// come first and replace the researched ones for the same area of work.
// frequency is 'monthly' (counted over 12 months) or 'once'.
function estimate(amount, frequency, facts) {
  return giveLines(amount, frequency, ITEMS, facts);
}

module.exports = { ITEMS, forPage, estimate };
