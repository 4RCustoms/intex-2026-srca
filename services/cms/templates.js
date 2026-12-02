// Starting points offered when staff add a page. Each one is a short list of
// blocks with plain placeholder wording for staff to replace; nothing here is
// a claim about SRCA.
const { newBlock } = require('./blocks');

// Build a block of a type with some fields filled in.
function block(type, data = {}) {
  const b = newBlock(type);
  Object.assign(b.data, data);
  return b;
}

const TEMPLATES = {
  blank: {
    label: 'Blank',
    hint: 'Start with nothing and add your own blocks.',
    blocks: () => [],
  },
  landing: {
    label: 'Landing page',
    hint: 'A headline, a short introduction, live results numbers and a contact box.',
    blocks: () => [
      block('hero', { heading: 'Write your headline here' }),
      block('text', { html: '<p>Say in two or three sentences what this page is about.</p>' }),
      block('results'),
      block('inquiry'),
    ],
  },
  story: {
    label: 'Story',
    hint: 'A title, the story, a quote and share buttons.',
    blocks: () => [
      block('heading', { text: 'Story title' }),
      block('text', { html: '<p>Tell the story here.</p>' }),
      block('quote', { text: 'Add what someone said, in their own words.' }),
      block('share'),
    ],
  },
  program: {
    label: 'Program',
    hint: 'A headline, two columns of detail, live results numbers and a contact box.',
    blocks: () => [
      block('hero', { heading: 'Program name' }),
      block('columns', { left_html: '<p>What the program does.</p>', right_html: '<p>Who it helps and where.</p>' }),
      block('results'),
      block('inquiry'),
    ],
  },
};

// Blocks for a new entry. Unknown names fall back to a blank page.
function blocksFor(name) {
  return (TEMPLATES[name] || TEMPLATES.blank).blocks();
}

module.exports = { TEMPLATES, blocksFor };
