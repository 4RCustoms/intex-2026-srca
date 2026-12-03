// The staff areas in one list. The sidebar, the access check and the
// "not built yet" pages all read from here, so a new area is added once.
//
// `role` is the lowest role that may open the area. Editors and viewers only
// work on the public site (Pages, Blog posts, Media); every other area is for
// admins (Megan, 1 Dec 2026). Viewers see the same three areas read-only.
// `built` flips to true in the pull request that builds it, and that pull
// request removes its `plan`.
//
// Groups follow the job being done (Kyle's admin-v2 design): People, Field
// Work, Website, Admin. The sidebar draws groups in the order they first
// appear here. 'Overview' holds Today and is drawn without a heading.
// Why: Only areas with a working page are listed. v2 also shows Reports,
// Projects, Businesses, Menus and Emails; they get a line here when built.
// Why: Pages stays the first area a viewer may open, because homeFor() sends
// editors and viewers to the first one. Keep viewer-level areas below it.
const NAV = [
  { group: 'Overview', label: 'Today', path: '/admin', role: 'admin', built: true },
  // Why: Impact sits above Pages in this list, and homeFor() sends editors and viewers to the first area they may open, so both rows are for admins.
  { group: 'Impact', label: 'Overview by pillar', path: '/admin/impact', role: 'admin', built: true },
  { group: 'Impact', label: 'Reports', path: '/admin/reports', role: 'admin', built: true },
  { group: 'People', label: 'Inquiries', path: '/admin/inquiries', role: 'admin', count: 'newInquiries', built: true },
  { group: 'People', label: 'Contacts', path: '/admin/contacts', role: 'admin', built: true },
  // Why: The list shows the addresses of people who wrote in, so admins only.
  { group: 'People', label: 'Emails', path: '/admin/emails', role: 'admin', built: true },
  { group: 'Field Work', label: 'Review Queue', path: '/admin/review', role: 'admin', count: 'pendingEntries', built: true },
  // Why: Consent records name children and guardians, so admins only.
  { group: 'Field Work', label: 'Story consent', path: '/admin/consent', role: 'admin', built: true },
  { group: 'Field Work', label: 'All entries', path: '/admin/entries', role: 'admin', built: true },
  { group: 'Website', label: 'Pages', path: '/admin/pages', role: 'viewer', built: true },
  { group: 'Website', label: 'Blog posts', path: '/admin/posts', role: 'viewer', built: true },
  { group: 'Website', label: 'Media', path: '/admin/media', role: 'viewer', built: true }, // Photo library for pages and posts.
  { group: 'Website', label: 'Menus', path: '/admin/menus', role: 'viewer', built: true }, // Header and footer links. Viewers look; editors and admins change.
  // Why: The switch for the public Give page, and gifts with givers' names, so admins only.
  { group: 'Website', label: 'Giving', path: '/admin/giving', role: 'admin', built: true },
  { group: 'Admin', label: 'Accounts', path: '/admin/users', role: 'admin', built: true },
  // Everyone changes their own password here, so every role sees it.
  { group: 'Admin', label: 'My account', path: '/admin/account', role: 'viewer', built: true },
  // Why: Failed and new-browser sign-ins show who may be under attack, so only admins see them.
  { group: 'Admin', label: 'Sign-in activity', path: '/admin/sign-ins', role: 'admin', built: true },
  // Why: Ending another person's sessions is an admin power.
  { group: 'Admin', label: 'Active sessions', path: '/admin/sessions', role: 'admin', built: true },
  // Why: Decoy URL hits show how the site is probed, so only admins see them. The audit log is a tab on this page.
  { group: 'Admin', label: 'Security', path: '/admin/security', role: 'admin', built: true },
  // Why: Last, because editing raw tables is the rare job.
  { group: 'Admin', label: 'Data Tables', path: '/admin/data', role: 'admin', built: true },
];

const LEVEL = { viewer: 1, editor: 2, admin: 3 };

// Staff addresses that are not sidebar areas.
const OTHER = [
  { path: '/admin/preview', role: 'viewer' }, // Page and post previews.
  { path: '/admin/field-photos', role: 'admin' }, // Photos in the Review Queue.
];

// The lowest role that may open this /admin address. The longest matching
// area wins. Why: An address not listed is for admins only, so a new route
// is never opened to editors by accident.
function roleFor(path) {
  let best = null;
  for (const item of [...NAV, ...OTHER]) {
    if (item.path === '/admin') continue;
    if ((path === item.path || path.startsWith(`${item.path}/`)) && (!best || item.path.length > best.path.length)) best = item;
  }
  return best ? best.role : 'admin';
}

// Where a role lands after sign-in (the first area it may open).
function homeFor(role) {
  return NAV.find((item) => LEVEL[role] >= LEVEL[item.role]).path;
}

// Areas this role may open, grouped for the sidebar in their listed order.
function navFor(role) {
  const groups = [];
  for (const item of NAV) {
    if (LEVEL[role] < LEVEL[item.role]) continue;
    let group = groups.find((g) => g.name === item.group);
    if (!group) groups.push((group = { name: item.group, items: [] }));
    group.items.push(item);
  }
  return groups;
}

module.exports = { NAV, LEVEL, navFor, roleFor, homeFor };
