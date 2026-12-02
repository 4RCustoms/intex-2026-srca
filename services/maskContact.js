// Viewers (for example board members who only read) see contact emails and
// phone numbers partly hidden. Editors and admins, who reply to people, see
// them in full. Why: the fewer people who can copy every donor's email and
// phone, the less a lost laptop or a careless export can leak.
function email(value) {
  const [name, domain] = String(value || '').split('@');
  if (!domain) return value ? '***' : value;
  return `${name.slice(0, 1)}***@${domain}`;
}

function phone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return value;
  return `*** ${digits.slice(-2)}`;
}

// Masks the email and phone fields of each row when the reader is a viewer.
// fields maps a row key to 'email' or 'phone'.
function rows(role, list, fields) {
  if (role !== 'viewer') return list;
  return list.map((row) => {
    const copy = { ...row };
    for (const [key, kind] of Object.entries(fields)) if (copy[key]) copy[key] = kind === 'email' ? email(copy[key]) : phone(copy[key]);
    return copy;
  });
}

module.exports = { email, phone, rows };
