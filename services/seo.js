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
    logo: `${siteUrl}/img/icon.svg`,
    foundingDate: org.foundingDate,
    description: org.description,
    areaServed: { '@type': 'Country', name: org.country },
  };
  if (org.email) data.email = org.email;
  if (org.phone) data.telephone = org.phone;
  if (org.address) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: org.address.street,
      addressLocality: org.address.locality,
      addressRegion: org.address.region,
      postalCode: org.address.postalCode,
      addressCountry: 'SB',
    };
  }
  if (org.email || org.phone) {
    data.contactPoint = {
      '@type': 'ContactPoint',
      contactType: 'donor and partner inquiries',
      ...(org.email && { email: org.email }),
      ...(org.phone && { telephone: org.phone }),
      url: `${siteUrl}/contact`,
    };
  }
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

// Everything for one page, as a single JSON-LD graph.
//  - Home: organization + website.
//  - Any other page: breadcrumbs, linked to the organization.
function graphFor({ siteUrl, path, crumbs = [] }) {
  const items = path === '/' ? [organization(siteUrl), website(siteUrl)] : [breadcrumbList(siteUrl, crumbs)];
  return { '@context': 'https://schema.org', '@graph': items };
}

module.exports = { organization, website, breadcrumbList, graphFor };
