// Headings use title case (Brook's call, 1 Dec 2026). Small words stay
// lowercase unless they start or end the title; words that already carry
// capitals (SRCA, Honiara) are left as written. Both halves of a hyphenated
// word are capitalized (Self-Reliance).
const SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of', 'on', 'to', 'up', 'via', 'per', 'from', 'with', 'into']);

const cap = (w) => (/[A-Z]/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1));

module.exports = function titleCase(text) {
  if (text == null) return text;
  const words = String(text).split(' ');
  return words
    .map((word, i) => {
      if (/[A-Z]/.test(word) && i > 0) return word; // keeps names like Latter-day as written
      const bare = word.toLowerCase().replace(/[^a-z]/g, '');
      const edge = i === 0 || i === words.length - 1 || /[:?]$/.test(words[i - 1] || '');
      if (!edge && SMALL.has(bare) && !/[A-Z]/.test(word)) return word;
      return word.split('-').map(cap).join('-');
    })
    .join(' ');
};
