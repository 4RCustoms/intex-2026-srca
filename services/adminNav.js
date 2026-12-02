// The staff areas in one list. The sidebar, the access check and the
// "not built yet" pages all read from here, so a new area is added once.
//
// `role` is the lowest role that may open the area. Editors and viewers only
// work on the public site (Pages, Blog posts, Media); every other area is for
// admins (Megan, 1 Dec 2026). Viewers see the same three areas read-only.
// `built` flips to true in the pull request that builds it, and that pull
// request removes its `plan`.
const NAV = [
  { group: 'Overview', label: 'Today', path: '/admin', role: 'admin', built: true },
  {
    group: 'Work Queues', label: 'Inquiries', path: '/admin/inquiries', role: 'admin', count: 'newInquiries', built: true, // Why: Route the shell to the implemented CRM pages instead of its placeholder.
    plan: {
      summary: 'Everyone who wrote to SR&C, with a status, an owner, notes, filters, a reply box and CSV export for admins.',
      cards: ['Lite CRM: a database of partners, donors and anyone who submits the inquiry form', 'Lite CRM: filter by type, status, pillar and owner; export to CSV', 'Lite CRM: flag inquiries with no staff response after 5 business days', 'AI: draft replies for staff to edit'],
      questions: ['How many staff will own inquiries? May an inquiry stay unassigned?', 'What counts as a repeat submitter: the same email only, or the same organization too?', 'Do we show a likely-spam list for review, or hide spam completely?'],
    },
  },
  {
    group: 'Work Queues', label: 'Review Queue', path: '/admin/review', role: 'admin', count: 'pendingEntries', built: true,
  },
  { group: 'Content', label: 'Pages', path: '/admin/pages', role: 'viewer', built: true },
  { group: 'Content', label: 'Blog posts', path: '/admin/posts', role: 'viewer', built: true },
  { // Why: Add this card's consent page without marking the broader page editor as finished.
    group: 'Work Queues', // Why: Keep consent beside the related public-content area.
    label: 'Story and Photo Consent', // Why: Name the permission controls staff can open here.
    path: '/admin/consent', // Why: Match the route mounted by this card's admin handler.
    role: 'admin', // Why: Consent records name children and guardians, so admins only.
    built: true, // Why: Replace the placeholder for this specific consent task.
  }, // Why: Finish the consent navigation entry.
  { group: 'Content', label: 'Media', path: '/admin/media', role: 'viewer', built: true }, // Photo library for pages and posts.
  {
    group: 'Records', label: 'Data Tables', path: '/admin/data', role: 'admin', built: true,
  },
  {
    group: 'Records', label: 'Contacts', path: '/admin/contacts', role: 'admin', built: true,
  },
  {
    group: 'Records', label: 'Emails', path: '/admin/emails', role: 'admin', built: false,
    plan: {
      summary: 'The auto-reply and staff notice wording, and a list of what was sent and what failed.',
      cards: ['Lite CRM: auto-reply email to the submitter; notify the assigned staff member'],
      questions: ['Can staff change the wording, or is it fixed in code?', 'Do failed emails need a retry button, or an alert to an admin?'],
    },
  },
  // Why: Failed and new-browser sign-ins show who may be under attack, so only admins see them.
  { group: 'Admin', label: 'Sign-in activity', path: '/admin/sign-ins', role: 'admin', built: true },
  // Why: Ending another person's sessions is an admin power.
  { group: 'Admin', label: 'Active sessions', path: '/admin/sessions', role: 'admin', built: true },
  { group: 'Admin', label: 'Staff Accounts', path: '/admin/users', role: 'admin', built: true },
  // Why: Decoy URL hits show how the site is probed, so only admins see them.
  { group: 'Admin', label: 'Security', path: '/admin/security', role: 'admin', built: true },
  // Why: Shows every staff member's activity, so admins only (Megan, 1 Dec 2026).
  { group: 'Admin', label: 'Audit Log', path: '/admin/audit', role: 'admin', built: true },
];

const LEVEL = { viewer: 1, editor: 2, admin: 3 };

// Staff addresses that are not sidebar areas.
const OTHER = [
  { path: '/admin/preview', role: 'viewer' }, // Page and post previews.
  { path: '/admin/account', role: 'viewer' }, // My account: everyone changes their own password.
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
