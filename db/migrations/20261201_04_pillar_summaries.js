// Shortens the three pillar summaries to about the same length, so the cards
// on Our work and the home page line up. Done as a migration rather than a
// seed change so the shared database gets it without re-seeding, which
// would wipe real inquiries.

const summaries = {
  education: 'Keeping children in school and teaching adults skills they can use at work.',
  'basic-needs': 'Clean water and safe homes, built and looked after by the people who live there.',
  'job-creation': 'Small businesses that hire local people, so they can later run their own.',
};

const previous = {
  education: 'Keeping children in school and helping adults learn skills they can use at work.',
  'basic-needs': 'Clean water and safe shelter, built and maintained by people who live there.',
  'job-creation': 'We start small businesses and hire community members, so people learn to hold a job before running a business of their own.',
};

const apply = (knex, texts) =>
  Promise.all(Object.entries(texts).map(([slug, summary]) => knex('pillars').where({ slug }).update({ summary })));

exports.up = (knex) => apply(knex, summaries);
exports.down = (knex) => apply(knex, previous);
