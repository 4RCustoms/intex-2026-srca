// The sign-in page only shows when this phone has no valid field sign-in
// (otherwise it redirects to the app), so a sign-out left pending from an
// offline phone is already complete. Clear its note, so the app does not
// end the new sign-in by mistake.
try { localStorage.removeItem('srca-field-signout-pending'); } catch (e) { /* private mode */ }
