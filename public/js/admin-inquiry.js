// The inquiry page and its reply page (views/admin/inquiry.ejs, inquiry-reply.ejs).
// - Reply box: asks for the saved AI draft after the page has loaded, never
//   overwrites text staff typed, keeps the "Drafted by AI" label true, and runs
//   "Draft again with AI" in place. Nothing here sends: only the Send button does.
// - Activity filter, the "Mine" owner shortcut and the copy-email button.
// Loaded as an external file because the site's CSP allows no inline scripts.
(() => {
  const form = document.getElementById('reply-form');
  if (form) composer(form);

  // Everything for the reply box. It runs only on a page that has the reply form.
  function composer(replyForm) {
    const box = replyForm.querySelector('#reply-body');
    const label = replyForm.querySelector('#ai-label');
    const status = replyForm.querySelector('#ai-status');
    const send = replyForm.querySelector('#reply-send');
    const again = replyForm.querySelector('#draft-again');
    const draftField = replyForm.querySelector('input[name="draft_id"]');
    const csrf = replyForm.querySelector('input[name="_csrf"]').value;
    const base = `/admin/inquiries/${replyForm.dataset.inquiry}`;
    // The draft the box began as. Cleared for good once the box is emptied or fully replaced.
    // Why: A text box gives its text back with \n line ends, so the saved draft is put in the same form before the two are compared.
    let draftText = (box.dataset.draftText || '').replace(/\r\n/g, '\n');
    let writing = false;

    // Why: the reply still counts as started from the draft while it shares one
    // full line with it. Lines under 12 characters ("Hello Mary,") are ignored,
    // because any reply would share those.
    const lines = (text) => text.split('\n').map((line) => line.trim()).filter((line) => line.length >= 12);
    const sharesALine = (text) => { const own = new Set(lines(text)); return lines(draftText).some((line) => own.has(line)); };

    // Keeps the label, the hidden draft id and the Send button in step with the box.
    // Why the id is cleared: the record must not say "started from an AI draft"
    // when staff wrote the whole reply themselves.
    function refresh() {
      const text = box.value;
      if (draftText && (!text.trim() || (text !== draftText && !sharesALine(text)))) {
        draftText = '';
        draftField.value = '';
      }
      if (label) {
        label.hidden = !draftText;
        label.textContent = text === draftText ? 'Drafted by AI. Review and edit before sending.' : 'Drafted by AI, edited by you.';
      }
      // Why: Send stays off while "Draft again with AI" is writing, and while the saved inquiry has no owner or status (Note 2).
      // The first draft does not hold Send: if Google is slow, staff can write and send their own reply.
      send.disabled = writing === 'again' || send.hasAttribute('data-blocked');
    }

    function useDraft(draft) {
      draftText = draft.body;
      draftField.value = String(draft.id);
      box.value = draft.body;
      refresh();
    }

    // Why POST with the CSRF token: asking for a draft saves a row and an audit
    // entry, so it gets the same protection as any other form on the page.
    async function ask(path) {
      const response = await fetch(`${base}/drafts/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ _csrf: csrf }),
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()).draft;
    }

    function setWriting(on) {
      writing = on;
      if (again) again.disabled = Boolean(on);
      status.textContent = on ? 'Writing a draft…' : '';
      refresh();
    }

    box.addEventListener('input', refresh);

    // The first draft, once, after the page has loaded. If AI is off, slow or fails, the box stays as it is.
    if (replyForm.hasAttribute('data-first-draft')) {
      setWriting('first');
      ask('first').then((draft) => {
        setWriting(false);
        // Never overwrite text staff already typed.
        if (draft && !box.value.trim()) useDraft(draft);
      }).catch(() => setWriting(false));
    }

    if (again) {
      again.addEventListener('click', async (event) => {
        event.preventDefault();
        const text = box.value;
        // Why: an untouched draft is replaced without asking; edits are only replaced after a yes.
        if (text.trim() && text !== draftText && !window.confirm('Replace your edits with a new draft?')) return;
        setWriting('again');
        try {
          const draft = await ask('again');
          setWriting(false);
          if (draft) useDraft(draft);
          else status.textContent = "Couldn't write a draft. Your text is unchanged.";
        } catch {
          setWriting(false);
          status.textContent = "Couldn't write a draft. Your text is unchanged.";
        }
      });
    }

    refresh();
  }

  // Activity: All, Notes, Replies, Changes. Without scripts every entry shows.
  const filter = document.querySelector('.inq-filter');
  if (filter) {
    filter.hidden = false;
    const items = document.querySelectorAll('.inq-activity > li');
    filter.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-filter]');
      if (!button) return;
      const kind = button.dataset.filter;
      filter.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      items.forEach((item) => { item.hidden = kind !== 'all' && item.dataset.kind !== kind; });
    });
  }

  // "Mine" picks the signed-in person as owner. Saving still needs the Save button.
  const mine = document.querySelector('.inq-mine');
  if (mine) {
    mine.hidden = false;
    mine.addEventListener('click', () => { document.getElementById('inquiry-owner').value = mine.dataset.mine; });
  }

  // Copy the email address. Why hidden by default: the button only shows when
  // the browser can copy, so it never sits there doing nothing.
  const copy = document.querySelector('.inq-copy');
  if (copy && navigator.clipboard) {
    copy.hidden = false;
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(copy.dataset.copy).then(() => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 2000); }, () => {});
    });
  }
})();
