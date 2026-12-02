// SRCA's public facts in one place. The header, footer, About and Contact
// pages and the structured data (schema) all read from here, so the name,
// address and phone (NAP) are identical everywhere Google looks.
//
// Source: SRCA's own Company Profile and Founders Bio (received 30 Nov 2026),
// except where a line says otherwise. Never put a guess here; leave a field
// null and nothing is shown for it.

module.exports = {
  name: 'Solomon Rise & Care Association',
  shortName: 'SR&C',
  // Spellings people may type into a search box.
  alternateNames: ['SR&C', 'SRCA', 'Solomon Rise and Care Association', 'Solomon Rise and Care', 'Solomon Rise & Care'],
  tagline: 'Rising together, caring forever',
  foundingDate: '2025', // from the INTEX project brief
  registration: 'CT 134 of 2026, Charitable Trusts Act',
  description:
    'A charitable association in Honiara that supports families in the Solomon Islands with education, clean water, housing repair, and jobs.',
  country: 'Solomon Islands',

  vision:
    'To uplift families in the Solomon Islands by bridging the gap between need and opportunity, empowering lives of dignity, faith, and self-reliance.',
  values: [
    ['Faith in action', 'Every effort is rooted in gospel-centred service.'],
    ['Compassion', 'We listen with empathy and act with respect.'],
    ['Integrity', 'Honesty and accountability guide all decisions.'],
    ['Self-reliance', 'We build capacity for families to sustain their own progress.'],
    ['Family-centred support', 'Strong families are the foundation of strong communities.'],
  ],

  email: 'solomonriseandcare@gmail.com',
  phones: ['+677 715 0132', '+677 756 6868'],
  address: {
    street: 'Unit F, Ace Compound, Kukum Highway',
    locality: 'Honiara',
    region: 'Guadalcanal',
    postalCode: null,
    postal: 'PO Box 739, Honiara',
  },

  founders: 'Corey and Janis Lindley',

  // Official profiles. These tell Google the profiles and the site are the
  // same organization. SRCA's own page ("Solomon RISE and CARE"), confirmed by
  // Jordan 2026-12-02; a second page Kyle made is not used, so Google sees one.
  facebook: 'https://www.facebook.com/people/Solomon-RISE-and-CARE/61594738306090/',
  sameAs: [],
};
