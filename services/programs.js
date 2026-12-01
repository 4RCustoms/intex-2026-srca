// What SRCA does in each area of work, keyed by pillar slug. Shown on the
// pillar pages. Wording follows SRCA's Company Profile (received 30 Nov 2026)
// unless a line says otherwise, shortened to plain English.

module.exports = {
  education: {
    intro: 'School support from nursery to Form 7, so every child has the chance to learn and grow.',
    groups: [
      {
        name: 'What SRCA provides',
        items: [
          'Tuition fees for children and youth from nursery to Form 7',
          'Uniforms, books, and other school essentials for families in genuine need, especially those with no income',
          'Mentoring for students',
          'Help reaching higher education and vocational training where possible',
        ],
      },
    ],
    note: 'Part of the tuition help is provided through SRCA’s role as an authorized provider of Church P-13 funds.',
  },
  'basic-needs': {
    intro: 'Clean water, safer homes, and help when disaster strikes.',
    groups: [
      {
        name: 'Clean water and sanitation',
        items: ['Water tanks and washing sinks for families', 'Sanitation facilities', 'Teaching hygiene to prevent disease'],
      },
      {
        name: 'Housing repair',
        items: [
          'Structural repairs for vulnerable families: widows, the elderly, and single parents',
          'Strengthening homes against natural disasters',
          'Safe, clean, and livable housing',
        ],
      },
      {
        name: 'Humanitarian help',
        items: ['Aid during emergencies and disasters', 'Support for widows, the elderly, and families with disabilities'],
      },
    ],
  },
  'job-creation': {
    // From the INTEX project brief and SRCA's photos; the Company Profile
    // covers employment in one line ("engaged in projects, ensuring both
    // livelihood and service").
    intro: 'SRCA hires local people for its projects and starts small businesses, so people learn to hold a job before running a business of their own.',
    groups: [
      {
        name: 'How it works',
        items: [
          'Local crews build the water tanks, sinks, and home repairs',
          'Small businesses started by SRCA are staffed by community members',
          'Small business classes for adults',
        ],
      },
    ],
  },
};
