# When something looks wrong: incident response

One page for SRCA staff and admins. Keep calm, write things down, and change nothing you do not need to.

## 1. Is it an incident?

| You see | What it usually means | Do |
|---|---|---|
| Hits on the admin **Security** page (decoy URLs, honey account, robots trap, changed honey cookie), or a **"decoy hit" email** (admins get at most one every 15 minutes) | Bots scanning the internet. It happens to every website. | Nothing, unless one address keeps coming back or the hits jump suddenly. Then go to step 2. |
| **`/login (canary contact email)` or `/contact (canary contact email)`** on the Security page | Someone has a copy of the contact list (a database dump or a backup) and tried the canary contact's address on our site. No real person uses that address. | Step 2, now. Then tell SR&C leadership (section 4). |
| A few failed sign-ins on **Sign-in activity** | Someone mistyped. | Ask the person. |
| Many failed sign-ins on one account, or a **lock email** | Someone may be guessing that password. | Step 2. |
| **"Signed in from a new browser"** that the person does not recognise | Someone else may have their password. | Step 2, now. |
| A record changed or deleted that nobody remembers changing (inquiry **Change log**, **Who opened this**) | Mistake or misuse. | Step 2. |
| The site shows something SRCA did not publish | Possible break-in. | Step 2, now, and tell the developer. |
| **`(canary AWS key used)`** on the Security page | Someone has a copy of the code or a `.env` file and tried the trap AWS key in it. The key opens nothing. | Step 2, now. Tell the developer: change every real key and password that was kept in the same place (database, `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, Gemini). |

## 2. First 15 minutes

1. **Write down** what you saw, when (time and time zone), and on which page. Take a screenshot.
2. **Tell an admin** in person or by phone. Do not describe the problem in a public channel.
3. If one person's account may be in someone else's hands, an admin:
   - opens **Active sessions** and presses **Sign [name] out everywhere**;
   - runs `node tools/reset-staff-access.js` for that person (new password and authenticator, new recovery codes). This also clears any lock.
4. If an **admin** account may be in someone else's hands, do step 3 for it too, then check **Data Tables**, the inquiry **Change log** and **Sign-in activity** for anything done since.

## 3. Do not

- Do not delete records, logs or the Security page history to "clean up". They are the evidence.
- Do not block whole countries or turn the site off on your own; ask the developer first.
- Do not reply to or click links in emails that claim to be from "SRCA IT", Google or AWS asking for passwords or codes.
- Do not share passwords, authenticator codes or recovery codes with anyone, including other staff.

## 4. Who to tell

| Who | When |
|---|---|
| SRCA admin on duty | Always, first. |
| Developer with server access | Any account reset, anything changed that should not have been, the site showing the wrong thing. |
| SRCA leadership | If contact details of donors or partners may have been seen or copied. They decide whether people must be told. |

## 5. Afterwards

- Write one paragraph: what happened, what was done, what changes so it does not happen again.
- Keep it with the screenshot in SRCA's private files, not on the public site.

How the protections work is in `docs/INTEGRATION.md` (Decoy URLs, staff sign-in).
