// The staff areas in one list. The sidebar, the access check and the
// "not built yet" pages all read from here, so a new area is added once.
//
// `role` is the lowest role that may open the area, and `edit` the lowest role
// that may send it a change. Every role may open every area, read only
// (Kyle, 3 Dec 2026); changes keep the roles they had before (Megan, 1 Dec
// 2026), and the routes check each action again.
// `built` flips to true in the pull request that builds it, and that pull
// request removes its `plan`.
//
// Groups follow the job being done (Kyle's admin-v2 design): People, Field
// Work, Website, Admin. The sidebar draws groups in the order they first
// appear here. 'Overview' holds Today and is drawn without a heading.
// Why: Only areas with a working page are listed. v2 also shows Reports,
// Projects, Businesses, Menus and Emails; they get a line here when built.
const NAV = [
  { group: 'Overview', label: 'Today', path: '/admin', role: 'viewer', edit: 'admin', built: true },
  { group: 'Impact', label: 'Overview by pillar', path: '/admin/impact', role: 'viewer', edit: 'admin', built: true },
  { group: 'Impact', label: 'Reports', path: '/admin/reports', role: 'viewer', edit: 'admin', built: true },
  { group: 'People', label: 'Inquiries', path: '/admin/inquiries', role: 'viewer', edit: 'admin', count: 'newInquiries', built: true },
  { group: 'People', label: 'Contacts', path: '/admin/contacts', role: 'viewer', edit: 'admin', built: true },
  { group: 'People', label: 'Emails', path: '/admin/emails', role: 'viewer', edit: 'admin', built: true },
  { group: 'Field Work', label: 'Review Queue', path: '/admin/review', role: 'viewer', edit: 'admin', count: 'pendingEntries', built: true },
  { group: 'Field Work', label: 'Consent', path: '/admin/consent', role: 'viewer', edit: 'admin', built: true },
  // Why: Editors may look at Projects and Businesses; only admins change them (the routes check).
  { group: 'Programs', label: 'Projects', path: '/admin/projects', role: 'viewer', edit: 'editor', built: true },
  { group: 'Programs', label: 'Businesses', path: '/admin/businesses', role: 'viewer', edit: 'editor', built: true },
  { group: 'Field Work', label: 'All entries', path: '/admin/entries', role: 'viewer', edit: 'admin', built: true },
  { group: 'Website', label: 'Pages', path: '/admin/pages', role: 'viewer', edit: 'viewer', built: true },
  { group: 'Website', label: 'Blog posts', path: '/admin/posts', role: 'viewer', edit: 'viewer', built: true },
  { group: 'Website', label: 'Media', path: '/admin/media', role: 'viewer', edit: 'viewer', built: true }, // Photo library for pages and posts.
  { group: 'Website', label: 'Menus', path: '/admin/menus', role: 'viewer', edit: 'viewer', built: true }, // Header and footer links. Viewers look; editors and admins change.
  // Why: Turning the Give page on or off moves money, so only admins change it.
  { group: 'Website', label: 'Giving', path: '/admin/giving', role: 'viewer', edit: 'admin', built: true },
  // Why: Editors score applications (Kyle's design); the rest of the changes are for admins (routes/admin/university.js).
  { group: 'Programs', label: 'University board', path: '/admin/university', role: 'viewer', edit: 'editor', count: 'uniToScore', built: true },
  { group: 'Admin', label: 'Accounts', path: '/admin/users', role: 'viewer', edit: 'admin', built: true },
  // Everyone changes their own password here, so every role sees it.
  { group: 'Admin', label: 'My account', path: '/admin/account', role: 'viewer', edit: 'viewer', built: true },
  // Why: The audit log, Sign-in activity and Active sessions are tabs on this page (team review, 3 Dec 2026).
  // Their own addresses are listed in OTHER below; `also` lights this row while one of them is open.
  { group: 'Admin', label: 'Security', path: '/admin/security', role: 'viewer', edit: 'admin', built: true, also: ['/admin/sign-ins', '/admin/sessions'] },
  // Why: Last, because editing raw tables is the rare job.
  { group: 'Admin', label: 'Data Tables', path: '/admin/data', role: 'viewer', edit: 'admin', built: true },
];

// Roles as numbers, so "at least this role" is one comparison. A field
// employee is not listed: that account has no place in the admin.
const LEVEL = { viewer: 1, editor: 2, admin: 3 };

// Staff addresses that are not sidebar areas.
const OTHER = [
  { path: '/admin/preview', role: 'viewer', edit: 'viewer' }, // Page and post previews.
  { path: '/admin/field-photos', role: 'viewer', edit: 'admin' }, // Photos in the Review Queue.
  // Why: Tabs of the Security page (Kyle, 3 Dec 2026: viewers read them; ending a session stays admin-only).
  { path: '/admin/sign-ins', role: 'viewer', edit: 'admin' },
  { path: '/admin/sessions', role: 'viewer', edit: 'admin' },
];

// The lowest role that may open this /admin address. The longest matching
// area wins. Why: An address not listed is for admins only, so a new route
// is never opened to editors by accident.
function areaFor(path) {
  let best = null;
  for (const item of [...NAV, ...OTHER]) {
    // '/admin' would match every address. The access check handles Today itself
    // (routes/admin/workspaces.js).
    if (item.path === '/admin') continue;
    if ((path === item.path || path.startsWith(`${item.path}/`)) && (!best || item.path.length > best.path.length)) best = item;
  }
  return best;
}
function roleFor(path) {
  const best = areaFor(path);
  return best ? best.role : 'admin';
}

// The lowest role that may send a change (POST, PUT, DELETE) to this address.
// Why: Viewers may open every area (Kyle, 3 Dec 2026), but every change keeps
// the role it needed before, so `edit` holds each area's earlier level. The
// routes' own checks still apply on top of this.
function editRoleFor(path) {
  const best = areaFor(path);
  return best ? best.edit || best.role : 'admin';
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

module.exports = { NAV, LEVEL, navFor, roleFor, editRoleFor, homeFor };
