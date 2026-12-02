// Every photo on the public site, with its size and a description (alt text).
// Files are made by tools/photos/build.py from the originals SRCA sent.
// Keeping sizes here lets each page reserve the right space before the photo
// loads, so nothing jumps on a slow connection.
//
// Consent: SRCA supplied these photos for the website. Before a real launch,
// each one needs a consent record in the admin site (who agreed and when;
// a guardian for every child shown). Until then, close-up photos of
// individual children are deliberately not used.

const photos = {
  'community-beach': { w: 1600, h: 1200, widths: [800, 1200, 1600], alt: 'Families and children gathered with SRCA’s founders under a large tree on a beach in the Solomon Islands' },
  'village-water': { w: 1400, h: 1050, widths: [800, 1400], alt: 'Houses on stilts and a wooden jetty over calm water, with forest behind' },
  'school-uniforms': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'School children in green uniforms standing together outside their school' },
  classroom: { w: 960, h: 720, widths: [480, 960], alt: 'Children in green uniforms seated at long tables in an open-sided classroom' },
  'water-tank-sink': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'Two women standing beside a new rainwater tank and concrete washing sink' },
  'water-tank-crew': { w: 960, h: 720, widths: [480, 960], alt: 'Four members of a work crew standing in front of a rainwater tank they installed' },
  'wash-station': { w: 800, h: 1067, widths: [480, 800], alt: 'Three people beside a large blue water tank and a concrete washing station' },
  'home-before': { w: 900, h: 675, widths: [480, 900], alt: 'A small house with rusted, buckled iron walls before repair' },
  'home-after': { w: 900, h: 675, widths: [480, 900], alt: 'A rebuilt house on stilts with blue walls and a red veranda' },
  'home-construction': { w: 800, h: 1067, widths: [480, 800], alt: 'The timber frame of a new house under construction' },
  'work-crew': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'A work crew of eleven in high-visibility shirts beside a water tank on a building site' },
  'laying-pipe': { w: 800, h: 1067, widths: [480, 800], alt: 'Workers mixing concrete and laying pipe on a hillside' },
  'business-class': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'Adults seated around tables at a small business class' },
  'field-officers': { w: 800, h: 1067, widths: [480, 800], alt: 'Two SRCA field officers in blue uniform shirts' },
  'office-team': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'The SRCA office team, about seventeen people, gathered in their Honiara office' },
  founders: { w: 900, h: 1200, widths: [480, 900], alt: 'Corey and Janis Lindley with children and families beside a rainwater tank' },
  // Cut out of its photo (transparent background) by tools/photos/cutout.swift
  // for the home mission panel, not by build.py.
  'girl-baby': { w: 800, h: 1067, widths: [480, 800], alt: 'A smiling girl holding a sleeping baby' },
  'girl-baby-cutout': { w: 560, h: 1024, widths: [560], alt: 'A smiling girl holding a sleeping baby' },
  'village-visit': { w: 1600, h: 1200, widths: [480, 960, 1200, 1600], alt: 'A group of villagers and visitors standing in front of a thatched house' },
};

// The lead photo for each area of work, by pillar slug.
const forPillar = {
  education: ['school-uniforms', 'classroom'],
  'basic-needs': ['water-tank-sink', 'wash-station', 'home-construction'],
  'job-creation': ['work-crew', 'laying-pipe', 'business-class'],
};

// A photo for each business card, by business slug. Both businesses are
// pilots that have not started, so there are no photos of them yet. These are
// existing SRCA photos that fit the work, and the card labels them
// "Illustrative" so no one reads them as the business itself. Replace with a
// real photo (and drop the label) once the pilot is running.
const forBusiness = {
  'cafe-shave-ice-shop': { name: 'business-class', illustrative: true },
  'farming-and-gardens': { name: 'village-visit', illustrative: true },
};

module.exports = { photos, forPillar, forBusiness };
