// One line in the staff change log for each thing that changes the public
// site or its photos. Never stores page text or photo content.
const db = require('../../db/knex');

module.exports = (req, action, targetType, targetKey, details = {}) =>
  db('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action, target_type: targetType, target_key: String(targetKey), details: JSON.stringify(details) });
