// Every photo on the public site, with its size and a description (alt text).
// Files are made by tools/photos/build.py from the originals SRCA sent.
// Keeping sizes here lets each page reserve the right space before the photo
// loads, so nothing jumps on a slow connection.
//
// Consent: SRCA supplied these photos for the website. Before a real launch,
// each one needs a consent record in the admin site (who agreed and when;
// a guardian for every child shown). Until then, close-up photos of
// individual children are deliberately not used.
//
// focus (optional) is where the faces are, as 'across down' percentages. A
// frame that is a different shape from the photo crops around that point
// instead of the middle, so heads are not cut off (team review, 3 Dec 2026).

const photos = {
  'community-beach': { w: 1600, h: 1200, widths: [800, 1200, 1600], alt: 'Families and children gathered with SR&C’s founders under a large tree on a beach in the Solomon Islands' },
  'village-water': { w: 1400, h: 1050, widths: [800, 1400], alt: 'Houses on stilts and a wooden jetty over calm water, with forest behind' },
  'school-uniforms': { w: 1400, h: 1050, widths: [480, 960, 1400], focus: '50% 38%', alt: 'School children in green uniforms standing together outside their school' },
  classroom: { w: 960, h: 720, widths: [480, 960], alt: 'Children in green uniforms seated at long tables in an open-sided classroom' },
  'water-tank-sink': { w: 1400, h: 1050, widths: [480, 960, 1400], focus: '38% 62%', alt: 'Two women standing beside a new rainwater tank and concrete washing sink' },
  'water-tank-crew': { w: 960, h: 720, widths: [480, 960], alt: 'Four members of a work crew standing in front of a rainwater tank they installed' },
  'wash-station': { w: 800, h: 1067, widths: [480, 800], alt: 'Three people beside a large blue water tank and a concrete washing station' },
  'home-before': { w: 900, h: 675, widths: [480, 900], alt: 'A small house with rusted, buckled iron walls before repair' },
  'home-after': { w: 900, h: 675, widths: [480, 900], alt: 'A rebuilt house on stilts with blue walls and a red veranda' },
  'home-construction': { w: 800, h: 1067, widths: [480, 800], alt: 'The timber frame of a new house under construction' },
  'work-crew': { w: 1400, h: 1050, widths: [480, 960, 1400], focus: '50% 45%', alt: 'A work crew of eleven in high-visibility shirts beside a water tank on a building site' },
  'laying-pipe': { w: 800, h: 1067, widths: [480, 800], alt: 'Workers mixing concrete and laying pipe on a hillside' },
  'business-class': { w: 1400, h: 1050, widths: [480, 960, 1400], focus: '50% 45%', alt: 'Adults seated around tables at a small business class' },
  'field-officers': { w: 800, h: 1067, widths: [480, 800], focus: '50% 22%', alt: 'Two SR&C field officers in blue uniform shirts' },
  'office-team': { w: 1400, h: 1050, widths: [480, 960, 1400], alt: 'The SR&C office team, about seventeen people, gathered in their Honiara office' },
  founders: { w: 900, h: 1200, widths: [480, 900], alt: 'Corey and Janis Lindley with children and families beside a rainwater tank' },
  'founders-portrait': { w: 800, h: 800, widths: [240, 480, 800], alt: 'Corey and Janis Lindley smiling, with the sea and islands behind them' },
  // Cut out of its photo (transparent background) by tools/photos/cutout.swift
  // for the home mission panel, not by build.py.
  'girl-baby': { w: 800, h: 1067, widths: [480, 800], alt: 'A smiling girl holding a sleeping baby' },
  'girl-baby-cutout': { w: 560, h: 1024, widths: [560], alt: 'A smiling girl holding a sleeping baby' },
  // Landscapes without people, from Unsplash (free licence), that Brook sent on
  // 2 Dec 2026 as page backgrounds so no photo repeats between pages. Alt text
  // names no place: the photographers did not say where they were taken.
  'island-reef': { w: 4000, h: 3000, widths: [800, 1200, 1600], alt: 'Aerial view of a small wooded island with a white beach, ringed by coral reef and deep blue sea' },
  'lagoon-island': { w: 5120, h: 2880, widths: [800, 1200, 1600], alt: 'A wide blue lagoon with a low wooded island and mountains behind' },
  'coast-aerial': { w: 3992, h: 2242, widths: [800, 1200, 1600], alt: 'Aerial view of green hills and forest above a sandy shore and calm turquoise water' },
  'stilt-houses': { w: 3936, h: 2624, widths: [800, 1200, 1600], alt: 'Wooden houses on stilts over a clear turquoise lagoon, joined to a white beach by a long jetty' },
  // Only 740px wide as sent; it sits under a dark shade, so the softness doesn't show.
  'sea-ripples': { w: 740, h: 493, widths: [740], alt: 'Gentle ripples on clear blue-green sea water' },
  'palm-island': { w: 5120, h: 2880, widths: [800, 1200, 1600], alt: 'A small island of palm trees with a white beacon, across open blue water' },
  'bay-mountains': { w: 2500, h: 2500, widths: [800, 1200, 1600], alt: 'A calm bay with small boats below forested mountains and a cloudy sky' },
  // Cut-out Brook sent (2 Dec 2026), for the contact page.
  'kids-hammock-cutout': { w: 640, h: 826, widths: [640], alt: 'Three smiling children sitting close together' },
  'village-visit': { w: 1600, h: 1200, widths: [480, 960, 1200, 1600], alt: 'A group of villagers and visitors standing in front of a thatched house' },
};

// The lead photo for each area of work, by pillar slug.
const forPillar = {
  education: ['school-uniforms', 'classroom'],
  'basic-needs': ['water-tank-sink', 'wash-station', 'home-construction'],
  'job-creation': ['work-crew', 'laying-pipe', 'business-class'],
};

// A photo for each business, by business slug. The pilots have not started,
// so these are existing SRCA photos of related work; swap in a photo of the
// business itself once it is running. A business with no entry shows no photo.
const forBusiness = {
  'cafe-shave-ice-shop': 'business-class',
  'farming-and-gardens': 'village-visit',
  // Two of SR&C's women field officers, for the women-led HER Project (Brook, 2 Dec 2026).
  'her-project': 'field-officers',
};

module.exports = { photos, forPillar, forBusiness };
