// SR&C's public facts in one place. The footer, the contact page and the
// structured data (schema) all read from here, so the name, address and
// contact details (NAP) are identical everywhere Google looks. Search
// engines trust an organization more when these never disagree.
//
// Leave a field null until SR&C confirms it; nothing null is shown or put in
// the schema. Never put a guess here.

module.exports = {
  name: 'Solomon Rise & Care Association',
  shortName: 'SR&C',
  // Spellings people may type into a search box.
  alternateNames: ['SR&C', 'Solomon Rise and Care Association', 'Solomon Rise & Care'],
  foundingDate: '2025',
  description:
    'A charitable association in the Solomon Islands working on education, clean water and shelter, and job creation.',
  country: 'Solomon Islands',

  // To be confirmed by SR&C.
  email: null, // e.g. 'hello@solomonrise.org' once the mailbox exists
  phone: null, // international format, e.g. '+677 ...'
  address: null, // { street, locality: 'Honiara', region: 'Guadalcanal', postalCode }
  // Official profiles (Facebook, LinkedIn, charity register). These tell Google
  // the profiles and the site are the same organization.
  sameAs: [],
  // SR&C's Facebook page. When set, it is added to sameAs and linked in the footer.
  facebook: null,
};
