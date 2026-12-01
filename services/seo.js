// Structured data (schema.org JSON-LD) and breadcrumbs. Pages describe
// themselves in plain values; this file turns them into what search engines
// read, so no template builds schema by hand.

const org = require('./org');

// The organization, with only the facts we actually have.
function organization(siteUrl) {
  const data = {
    '@type': 'NGO',
    '@id': `${siteUrl}/#organization`,
    name: org.name,
    alternateName: org.alternateNames,
    url: `${siteUrl}/`,
    logo: `${siteUrl}/img/brand/icon-512.png`,
    foundingDate: org.foundingDate,
    description: org.description,
    areaServed: { '@type': 'Country', name: org.country },
  };
  if (org.tagline) data.slogan = org.tagline;
  if (org.email) data.email = org.email;
  if (org.phones.length) data.telephone = org.phones[0];
  if (org.address) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: org.address.street,
      addressLocality: org.address.locality,
      addressRegion: org.address.region,
      postOfficeBoxNumber: org.address.postal.replace(/^PO Box (\d+).*/, '$1'),
      addressCountry: 'SB',
    };
  }
  if (org.founders) data.founder = org.founders.split(' and ').map((name, i, all) => ({ '@type': 'Person', name: i === 0 ? `${name} ${all[1].split(' ').pop()}` : name }));
  data.contactPoint = org.phones.map((phone) => ({
    '@type': 'ContactPoint',
    contactType: 'donor and partner inquiries',
    telephone: phone,
    email: org.email,
    url: `${siteUrl}/contact`,
  }));
  const profiles = [...org.sameAs, org.facebook].filter(Boolean);
  if (profiles.length) data.sameAs = profiles;
  return data;
}

// The site itself. Tells Google the site's name for the search result.
function website(siteUrl) {
  return {
    '@type': 'WebSite',
    '@id': `${siteUrl}/#website`,
    name: org.name,
    alternateName: org.shortName,
    url: `${siteUrl}/`,
    publisher: { '@id': `${siteUrl}/#organization` },
  };
}

// crumbs: [{ name, path }] from the top level down, not including Home.
function breadcrumbList(siteUrl, crumbs) {
  const all = [{ name: 'Home', path: '/' }, ...crumbs];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: all.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      item: siteUrl + crumb.path,
    })),
  };
}

// A blog post from the editor. Fields that are not known are left out
// rather than guessed. With no named author the organization is the author.
function blogPosting(siteUrl, post) {
  const data = {
    '@type': 'BlogPosting',
    headline: post.headline,
    description: post.description,
    url: siteUrl + post.path,
    mainEntityOfPage: siteUrl + post.path,
    datePublished: post.datePublished && new Date(post.datePublished).toISOString(),
    dateModified: post.dateModified && new Date(post.dateModified).toISOString(),
    author: post.author ? { '@type': 'Person', name: post.author } : { '@type': 'NGO', '@id': `${siteUrl}/#organization`, name: org.name },
    publisher: { '@type': 'NGO', '@id': `${siteUrl}/#organization`, name: org.name },
  };
  if (post.image) data.image = post.image;
  return data;
}

// Questions and answers from a page's FAQ blocks, in one FAQPage.
function faqPage(items) {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

// Everything for one page, as a single JSON-LD graph.
//  - Home: organization + website.
//  - Any other page: breadcrumbs, linked to the organization.
//  - Editor posts add `posting`; editor pages with FAQ blocks add `faq`.
function graphFor({ siteUrl, path, crumbs = [], posting = null, faq = [] }) {
  const items = path === '/' ? [organization(siteUrl), website(siteUrl)] : [breadcrumbList(siteUrl, crumbs)];
  if (posting) items.push(blogPosting(siteUrl, posting));
  if (faq.length) items.push(faqPage(faq));
  return { '@context': 'https://schema.org', '@graph': items };
}

module.exports = { organization, website, breadcrumbList, blogPosting, faqPage, graphFor };
