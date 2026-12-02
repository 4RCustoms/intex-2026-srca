// The block types staff can add to a page or post, and the one place their
// content is checked and cleaned. The admin editor builds its forms from
// BLOCK_TYPES, and the public site renders each block with
// views/blocks/<type>.ejs. Add a block type here first, then its template.
//
// A page's content is an array of blocks: [{ id, type, data }].
// Nothing a staff member types can add scripts, styles or layout: text is
// cleaned to a short list of tags, links must be http(s), mailto, tel or a
// path on this site, and videos must be YouTube or Vimeo.

const { randomUUID } = require('crypto');
const sanitizeHtml = require('sanitize-html');

// Field kinds the editor knows how to show:
//   text      one line          (max: characters)
//   textarea  plain paragraph   (max)
//   richtext  bold, italic, links, lists (cleaned with RICH_TEXT)
//   url       a link
//   media     one photo from the media library (stores media_id); accept: 'video' for an MP4
//   media_list several photos (stores an array of media_id)
//   select    one of options
//   number    whole number (min, max)
//   items     a repeating list of sub-fields (fields)
const BLOCK_TYPES = {
  hero: {
    label: 'Hero banner',
    hint: 'Big photo with a headline. Use once, at the top.',
    fields: {
      heading: { kind: 'text', label: 'Headline', max: 120, required: true },
      subheading: { kind: 'textarea', label: 'Short line under the headline', max: 240 },
      media_id: { kind: 'media', label: 'Background photo' },
      button_label: { kind: 'text', label: 'Button text', max: 40 },
      button_url: { kind: 'url', label: 'Button link' },
    },
  },
  heading: {
    label: 'Heading',
    hint: 'A section title.',
    fields: {
      text: { kind: 'text', label: 'Heading text', max: 120, required: true },
      level: { kind: 'select', label: 'Size', options: { 2: 'Large (section)', 3: 'Small (sub-section)' }, default: '2' },
    },
  },
  text: {
    label: 'Text',
    hint: 'Paragraphs, with bold, italic, links and lists.',
    fields: { html: { kind: 'richtext', label: 'Text', required: true } },
  },
  image: {
    label: 'Image',
    hint: 'One photo with an optional caption.',
    fields: {
      media_id: { kind: 'media', label: 'Photo', required: true },
      caption: { kind: 'text', label: 'Caption', max: 200 },
      size: { kind: 'select', label: 'Width', options: { normal: 'Text width', wide: 'Full width' }, default: 'normal' },
    },
  },
  gallery: {
    label: 'Photo gallery',
    hint: 'Two to twelve photos in a grid.',
    fields: { media_ids: { kind: 'media_list', label: 'Photos', max: 12, required: true } },
  },
  video: {
    label: 'Video',
    hint: 'A YouTube or Vimeo link, or an MP4 from the media library. It only loads when someone presses play.',
    fields: {
      // Why: One of the two is needed; validateBlocks checks that.
      url: { kind: 'url', label: 'YouTube or Vimeo link', videoOnly: true },
      media_id: { kind: 'media', label: 'Or a video from the media library', accept: 'video' },
      caption: { kind: 'text', label: 'Caption', max: 200 },
    },
  },
  button: {
    label: 'Button',
    hint: 'A link styled as a button.',
    fields: {
      label: { kind: 'text', label: 'Button text', max: 40, required: true },
      url: { kind: 'url', label: 'Link', required: true },
      style: { kind: 'select', label: 'Style', options: { primary: 'Yellow (main action)', plain: 'White' }, default: 'primary' },
    },
  },
  quote: {
    label: 'Quote or story',
    hint: 'A short quote and who said it.',
    fields: {
      text: { kind: 'textarea', label: 'Quote', max: 600, required: true },
      attribution: { kind: 'text', label: 'Who said it', max: 120 },
    },
  },
  columns: {
    label: 'Two columns',
    hint: 'Text side by side on wide screens, stacked on phones.',
    fields: {
      left_html: { kind: 'richtext', label: 'Left column', required: true },
      right_html: { kind: 'richtext', label: 'Right column', required: true },
    },
  },
  faq: {
    label: 'Questions and answers',
    hint: 'Each question opens to show its answer. Google can show these in search.',
    fields: {
      items: {
        kind: 'items',
        label: 'Questions',
        max: 20,
        required: true,
        fields: {
          question: { kind: 'text', label: 'Question', max: 200, required: true },
          answer: { kind: 'textarea', label: 'Answer', max: 1200, required: true },
        },
      },
    },
  },
  results: { label: 'Results numbers', hint: 'Live figures from approved field reports.', fields: {} },
  businesses: { label: 'Our businesses', hint: 'Cards for each SR&C business, kept up to date automatically.', fields: {} },
  map: { label: 'Impact map', hint: 'A link card to the map of where SR&C works.', fields: {} },
  share: { label: 'Share panel', hint: 'Buttons to share SR&C on social media.', fields: {} },
  inquiry: {
    label: 'Contact call to action',
    hint: 'A box that sends people to the inquiry form, with the type already chosen.',
    fields: {
      heading: { kind: 'text', label: 'Heading', max: 120, default: 'Talk to a person at SR&C' },
      inquiry_type: { kind: 'select', label: 'Who it is for', options: { '': 'Anyone', donor: 'Donors', funder: 'Funders', university: 'Universities', business: 'Businesses', volunteer: 'Volunteers' }, default: '' },
    },
  },
  latest_posts: {
    label: 'Latest blog posts',
    hint: 'The newest published posts.',
    fields: { count: { kind: 'number', label: 'How many', min: 1, max: 6, default: 3 } },
  },
};

// The only HTML a staff member's text can contain.
const RICH_TEXT = {
  allowedTags: ['p', 'br', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'h3'],
  allowedAttributes: { a: ['href', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  transformTags: {
    b: 'strong',
    i: 'em',
    div: 'p',
    // Links to other sites open normally; rel keeps them from controlling this tab.
    a: (tagName, attribs) => ({ tagName, attribs: { href: attribs.href, ...(isExternal(attribs.href) ? { rel: 'noopener' } : {}) } }),
  },
};

const isExternal = (href = '') => /^https?:\/\//i.test(href);
const VIDEO = /^https:\/\/(www\.)?(youtube\.com\/watch\?v=[\w-]{6,}|youtu\.be\/[\w-]{6,}|vimeo\.com\/\d+)/i;

// A link must be a path on this site, an http(s) address, an email or a phone.
function cleanUrl(value) {
  const url = String(value || '').trim().slice(0, 500);
  if (!url) return '';
  if (/^\/(?![\/\\])/.test(url) || /^https?:\/\/[^\s]+$/i.test(url) || /^mailto:[^\s]+$/i.test(url) || /^tel:[+\d\s()-]+$/i.test(url)) return url;
  return null; // invalid
}

function cleanField(def, value, path, errors) {
  const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
  if (empty) {
    if (def.required) errors.push(`${path}: ${def.label} is required.`);
    return def.kind === 'media_list' || def.kind === 'items' ? [] : def.default ?? '';
  }
  switch (def.kind) {
    case 'text':
    case 'textarea':
      return String(value).replace(/\s+$/g, '').slice(0, def.max || 2000);
    case 'richtext': {
      const html = sanitizeHtml(String(value).slice(0, 20000), RICH_TEXT).trim();
      if (def.required && !html.replace(/<[^>]+>/g, '').trim()) errors.push(`${path}: ${def.label} is required.`);
      return html;
    }
    case 'url': {
      const url = cleanUrl(value);
      if (url === null || (def.videoOnly && !VIDEO.test(url))) {
        errors.push(`${path}: ${def.label} is not a link we can use${def.videoOnly ? ' (YouTube or Vimeo only)' : ''}.`);
        return '';
      }
      return url;
    }
    case 'media': {
      const id = Number(value);
      return Number.isInteger(id) && id > 0 ? id : '';
    }
    case 'media_list':
      return [].concat(value).map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, def.max || 12);
    case 'select':
      return String(value) in def.options ? String(value) : String(def.default ?? '');
    case 'number': {
      const n = Math.round(Number(value));
      return Number.isFinite(n) ? Math.min(def.max ?? n, Math.max(def.min ?? n, n)) : def.default;
    }
    case 'items':
      return [].concat(value).slice(0, def.max || 20).map((item, i) => {
        const out = {};
        for (const [key, sub] of Object.entries(def.fields)) out[key] = cleanField(sub, item && item[key], `${path} ${i + 1}`, errors);
        return out;
      });
    default:
      return '';
  }
}

// Checks and cleans a whole page. Returns { blocks, errors }. Unknown block
// types are dropped. Each block keeps its id (or gets a new one) so the
// editor and revisions can track it.
function validateBlocks(input) {
  const errors = [];
  const list = Array.isArray(input) ? input.slice(0, 80) : [];
  const blocks = [];
  list.forEach((block, index) => {
    const type = block && BLOCK_TYPES[block.type];
    if (!type) return;
    const data = {};
    for (const [key, def] of Object.entries(type.fields)) {
      data[key] = cleanField(def, block.data && block.data[key], `Block ${index + 1} (${type.label})`, errors);
    }
    if (block.type === 'video' && !data.url && !data.media_id) errors.push(`Block ${index + 1} (${type.label}): add a YouTube or Vimeo link, or choose a video from the media library.`);
    const id = typeof block.id === 'string' && /^[\w-]{6,40}$/.test(block.id) ? block.id : randomUUID();
    blocks.push({ id, type: block.type, data });
  });
  return { blocks, errors };
}

// Every media_id a page uses, so the renderer can load them in one query.
function mediaIds(blocks) {
  const ids = new Set();
  for (const block of blocks || []) {
    const fields = (BLOCK_TYPES[block.type] || {}).fields || {};
    for (const [key, def] of Object.entries(fields)) {
      if (def.kind === 'media' && block.data[key]) ids.add(block.data[key]);
      if (def.kind === 'media_list') (block.data[key] || []).forEach((id) => ids.add(id));
    }
  }
  return [...ids];
}

// A new, empty block of a type, for the editor's "+ Add block".
function newBlock(type) {
  const def = BLOCK_TYPES[type];
  if (!def) return null;
  const data = {};
  for (const [key, field] of Object.entries(def.fields)) data[key] = field.kind === 'media_list' || field.kind === 'items' ? [] : field.default ?? '';
  return { id: randomUUID(), type, data };
}

module.exports = { BLOCK_TYPES, RICH_TEXT, validateBlocks, mediaIds, newBlock, cleanUrl };
