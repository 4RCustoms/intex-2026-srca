// SRCA's story film, hosted in S3 (bucket srca-media-972907416778, public/
// prefix only) so the 7–15 MB files stay out of the repository and deploys.
// The security policy (services/securityHeaders.js) allows this one origin
// for media and the poster image.

const ORIGIN = 'https://srca-media-972907416778.s3.us-east-2.amazonaws.com';
const base = `${ORIGIN}/public/video`;

module.exports = {
  ORIGIN,
  seconds: 67,
  poster: `${base}/srca-story-poster.jpg`,
  // The 720p file (7.5 MB) is the default; 1080p (14.3 MB) only on large
  // screens with a fast connection. Chosen in public/js/film.js.
  small: `${base}/srca-story-720p.mp4`,
  large: `${base}/srca-story-1080p.mp4`,
};
