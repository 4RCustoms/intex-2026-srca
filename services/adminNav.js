// The staff areas in one list. The sidebar, the access check and the
// "not built yet" pages all read from here, so a new area is added once.
//
// `role` is the lowest role that may open the area. `built` flips to true in
// the pull request that builds it, and that pull request removes its `plan`.
const NAV = [
  { group: 'Overview', label: 'Today', path: '/admin', role: 'viewer', built: true },
  {
    group: 'Work Queues', label: 'Inquiries', path: '/admin/inquiries', role: 'viewer', count: 'newInquiries', built: true, // Why: Route the shell to the implemented CRM pages instead of its placeholder.
    plan: {
      summary: 'Everyone who wrote to SR&C, with a status, an owner, notes, filters, a reply box and CSV export for admins.',
      cards: ['Lite CRM: a database of partners, donors and anyone who submits the inquiry form', 'Lite CRM: filter by type, status, pillar and owner; export to CSV', 'Lite CRM: flag inquiries with no staff response after 5 business days', 'AI: draft replies for staff to edit'],
      questions: ['How many staff will own inquiries? May an inquiry stay unassigned?', 'What counts as a repeat submitter: the same email only, or the same organization too?', 'Do we show a likely-spam list for review, or hide spam completely?'],
    },
  },
  {
    group: 'Work Queues', label: 'Review Queue', path: '/admin/review', role: 'viewer', count: 'pendingEntries', built: false,
    plan: {
      summary: 'Field entries wait here. Only approved entries reach the public numbers, pillar pages and the impact map.',
      cards: ['Review before publishing: field entries land in admin for review'],
      questions: ['Who may approve: editors and admins, or only admins?', 'Can an approved entry be taken back, and how does it leave the public numbers?', 'Is a reason required to reject, and does the field officer see it?'],
    },
  },
  {
    group: 'Work Queues', label: 'Pages and Consent', path: '/admin/pages', role: 'viewer', built: false,
    plan: {
      summary: 'Edit public pages as drafts, publish them, restore old versions, and record or withdraw consent for photos and stories.',
      cards: ['Site management: staff edit public pages, results, business profiles and stories', 'Story and photo consent: record who gave consent and when; withdraw an item'],
      questions: ['Can staff edit whole pages, or only set blocks such as the hero line and stories?', 'Who publishes: editors and admins both, or do editors submit and admins publish?', 'Is consent recorded here, in the field app, or both?'],
    },
  },
  { // Why: Add this card's consent page without marking the broader page editor as finished.
    group: 'Work Queues', // Why: Keep consent beside the related public-content area.
    label: 'Story and Photo Consent', // Why: Name the permission controls staff can open here.
    path: '/admin/consent', // Why: Match the route mounted by this card's admin handler.
    role: 'viewer', // Why: Let every staff role review consent and let editors update it.
    built: true, // Why: Replace the placeholder for this specific consent task.
  }, // Why: Finish the consent navigation entry.
  {
    group: 'Records', label: 'Data Tables', path: '/admin/data', role: 'viewer', built: true,
  },
  {
    group: 'Records', label: 'Contacts', path: '/admin/contacts', role: 'viewer', built: true,
  },
  {
    group: 'Records', label: 'Emails', path: '/admin/emails', role: 'viewer', built: false,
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
  {
    group: 'Admin', label: 'Staff Accounts', path: '/admin/users', role: 'admin', built: false,
    plan: {
      summary: 'Who can sign in and what they can do. Admins only.',
      cards: ['Secure staff login with MFA and three roles'],
      questions: ['Do viewers exist for a real reason, such as board members who only read?', 'Is MFA required for every role?'],
    },
  },
  // Why: Decoy URL hits show how the site is probed, so only admins see them.
  { group: 'Admin', label: 'Security', path: '/admin/security', role: 'admin', built: true },
  {
    group: 'Admin', label: 'Audit Log', path: '/admin/audit', role: 'viewer', built: false,
    plan: {
      summary: 'Who changed, published, approved, withdrew or exported what, and when.',
      cards: ['Security: an audit log of who changed or exported what'],
      questions: ['How long do we keep the log?', 'Does it store the old and new value of an edit, or only that an edit happened?'],
    },
  },
];

const LEVEL = { viewer: 1, editor: 2, admin: 3 };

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

module.exports = { NAV, navFor };
