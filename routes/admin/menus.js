// Website: Menus (/admin/menus). One screen for which published pages are
// linked from the header's "More" menu and from the footer. The same two
// ticks are on each page's Page tab in the builder, where they wait for
// Publish; here a change shows on the public site at once (services/cms/menu.js).
// Viewers can look; editors and admins can change. Each change is logged.
const express = require('express');
const db = require('../../db/knex');
const staffAuth = require('../../services/staffAuth');
const menu = require('../../services/cms/menu');

const router = express.Router();
const NOTICES = { saved: 'Menus saved.', same: 'Nothing was changed.' };
const ids = (value) => [].concat(value || []).filter((v) => /^\d{1,9}$/.test(String(v))).map(Number);

router.get('/', staffAuth.requireRole('viewer'), async (req, res, next) => {
  try {
    res.render('admin/menus', {
      title: 'Menus | SR&C staff', description: 'Which pages are linked in the header and footer.', noindex: true,
      pages: await menu.pages(), builtIn: menu.BUILT_IN,
      canEdit: ['editor', 'admin'].includes(req.staffUser.role),
      notice: NOTICES[req.query.notice] || null,
    });
  } catch (err) {
    next(err);
  }
});

// Saves the ticks for the pages that were on the form. A page published
// after the form was opened is not on it, so it is left as it is.
router.post('/', staffAuth.requireRole('editor'), async (req, res, next) => {
  try {
    const shown = new Set(ids(req.body.page));
    const header = new Set(ids(req.body.header));
    const footer = new Set(ids(req.body.footer));
    const yesNo = (flags) => `Header ${flags.header ? 'yes' : 'no'}, footer ${flags.footer ? 'yes' : 'no'}`;
    let changes = 0;
    await db.transaction(async (trx) => {
      for (const page of await menu.pages()) {
        if (!shown.has(page.entry_id)) continue;
        const want = { header: header.has(page.entry_id), footer: footer.has(page.entry_id) };
        if (want.header === page.header && want.footer === page.footer) continue;
        if (!(await menu.setFlags(trx, page.entry_id, want))) continue;
        await trx('staff_audit_events').insert({ staff_user_id: req.staffUser.staff_user_id, action: 'cms_menu_changed', target_type: 'page', target_key: String(page.entry_id), details: JSON.stringify({ from: yesNo(page), to: yesNo(want) }) });
        changes += 1;
      }
    });
    menu.clear(); // the public header and footer read the new ticks on the next page load
    res.redirect(`/admin/menus?notice=${changes ? 'saved' : 'same'}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
