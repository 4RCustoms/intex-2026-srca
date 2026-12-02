// What SRCA does in each area of work, keyed by pillar slug. Shown on the
// pillar pages. Wording follows SRCA's Company Profile (received 30 Nov 2026)
// unless a line says otherwise, shortened to plain English. Lines marked
// "deck" come from SRCA's Context for BYU IS Students slides (program data,
// November 2026).

module.exports = {
  education: {
    // deck: 977 children and youth in school this year; families pay fees.
    intro: 'In the Solomon Islands, families pay school fees, and without help many children can’t attend. SR&C keeps 977 children and youth in school this year.',
    groups: [
      {
        name: 'What SR&C provides',
        items: [
          'School fees from nursery through Form 7, the local equivalent of K–12',
          'Uniforms, books, and other school essentials for families in genuine need, especially those with no income',
          'Mentoring that encourages both academic and spiritual growth',
          'Help reaching higher education and vocational training where possible',
        ],
      },
    ],
    note: 'Part of the tuition help is provided through SR&C’s role as an authorized provider of Church P-13 funds.',
  },
  'basic-needs': {
    // deck: 105 WASH stations serving 450+ people; 65 receiving food support.
    intro: '105 WASH stations serving more than 450 people, safer homes, and food for families with no other help.',
    groups: [
      {
        name: 'Clean water and sanitation',
        items: ['WASH stations at members’ homes: a water tank, toilet, shower, and sink', 'Teaching hygiene to prevent disease'],
      },
      {
        name: 'Housing repair',
        items: [
          'Structural repairs for vulnerable families: widows, the elderly, and single parents',
          'Reinforcing homes against cyclones and other disasters',
          'Safe, clean, and livable housing',
        ],
      },
      {
        name: 'Food support',
        items: ['Food for 65 widows and single mothers who have no way to earn a living and no family to help', 'Aid during emergencies and disasters'],
      },
    ],
  },
  'job-creation': {
    // From the INTEX project brief and SRCA's photos; the Company Profile
    // covers employment in one line ("engaged in projects, ensuring both
    // livelihood and service").
    // deck: 110 local employees; ~9,000 young people vs ~2,100 formal jobs a
    // year (World Bank, Solomon Islands Economic Update, June 2026).
    intro: 'About 9,000 young Solomon Islanders enter the job market each year, but only about 2,100 formal jobs are created. SR&C employs 110 local people and is building businesses of its own.',
    groups: [
      {
        name: 'How it works',
        items: [
          '110 local employees, all members of the Church, including many local priesthood leaders',
          'Local crews build the WASH stations and home repairs, so that work creates jobs too',
          'A job first, then a business: people learn to hold a job before starting their own',
        ],
      },
      {
        // deck: lessons from 600+ microloans.
        name: 'What we learned from 600+ microloans',
        items: [
          'Loans went to members who had taken the Church’s Starting and Growing a Business class',
          'Most of the businesses didn’t succeed: most borrowers had never held a job, and business money often went to family needs',
        ],
      },
      {
        // deck: two 6-month pilots, plus a possible World Vision partnership.
        name: 'What’s next: SR&C-Owned businesses',
        items: [
          'A café and shave ice shop, led by the SR&C women’s team (6-month pilot)',
          'Farming and gardens: chickens, pigs, and crops for local markets (6-month pilot)',
          'Possibly, with World Vision: women making and selling reusable sanitary pads in Makira Province',
        ],
      },
    ],
  },
};
