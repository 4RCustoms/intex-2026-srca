// Places a latitude and longitude on public/img/solomon-islands.svg. The
// numbers must match the frame that image was drawn with. A flat projection
// is accurate enough at this scale and needs no map library, which keeps the
// impact map page small on slow connections.

const WEST = 155.4;
const EAST = 162.6;
const NORTH = -6.4;
const SOUTH = -12.4;
const WIDTH = 1000;
const HEIGHT = 845;
// Degrees of longitude are shorter than degrees of latitude this far from the
// equator, so longitude is scaled by the cosine of the middle latitude.
const LON_SCALE = Math.cos((9.4 * Math.PI) / 180);
const PX_PER_DEGREE = WIDTH / ((EAST - WEST) * LON_SCALE);

// Returns { x, y } in the image's coordinates, or null when the place is
// outside the frame (Temotu Province, for example).
function toPoint(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (lon < WEST || lon > EAST || lat > NORTH || lat < SOUTH) return null;
  return {
    x: Math.round((lon - WEST) * LON_SCALE * PX_PER_DEGREE),
    y: Math.round((NORTH - lat) * PX_PER_DEGREE),
  };
}

module.exports = { WIDTH, HEIGHT, toPoint };
