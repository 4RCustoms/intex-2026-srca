# Threat model (STRIDE)

One slide for the presentation, then the notes behind it. STRIDE is the six ways a system is usually attacked; for each, what could go wrong for SRCA and what stops it.

## The slide

| | Threat | What could happen to SRCA | What stops it |
|---|---|---|---|
| **S** | Spoofing | Someone signs in as a staff member | Password + authenticator code (MFA); account lock after 10 failures; honey staff accounts; new-browser sign-ins logged |
| **T** | Tampering | Another site makes a signed-in staff member's browser change records | CSRF token on every staff form; server checks every form; contact form cannot overwrite a saved contact |
| **R** | Repudiation | "I never exported that" | Audit log: changes, CSV exports, record views, failed sign-ins, sessions ended, account resets |
| **I** | Information disclosure | Donor and partner contact details leak | Roles checked on the server; viewers see masked emails and phones in Data Tables (in full in Inquiries and Contacts, by team decision on 3 Dec 2026); password asked again before export; HTTPS + security headers; old data deleted on schedule |
| **D** | Denial of service | Bots flood the contact form, sign-in or chat | Rate limits per address (contact 5, sign-in 8, chat 10 per 15 min; decoy logging capped at 30) |
| **E** | Elevation of privilege | A viewer acts as an admin | Role checked on every admin route from the database, not the browser; honey cookie records anyone who edits a role cookie |

Bottom line for the slide: *Layers, not one wall: each threat meets at least two controls, and decoys tell us when someone is trying.*

## Speaker notes

- **Spoofing.** Staff accounts guard donor data, so sign-in needs two factors. Ten wrong tries from anywhere lock the account for 15 minutes and email the owner. `admin@solomonrise.org` is a trap account: no one owns it, and any attempt shows on the Security page.
- **Tampering.** Without CSRF tokens, a malicious page could submit an admin form in the background. Every staff form now carries a secret token the other site cannot know.
- **Repudiation.** The audit log names who did what and when, and stores no contact details itself.
- **Information disclosure.** The biggest real risk for a charity: its supporter list. Board members with the viewer role see `m***@gmail.com`; the CSV export needs the password again; data past its retention period is deleted.
- **Denial of service.** Rate limits stop one address from flooding; the site serves compressed pages. A paid firewall (AWS WAF) is the next step if attacks grow.
- **Elevation of privilege.** The role lives in the server-side session and is re-read from the database on every request, so editing a cookie does nothing except trip the honey cookie.

## Where each control is

| Control | Pull request |
|---|---|
| MFA, roles, rate limits, audit of exports | On `main` |
| Decoy URLs and Security page, honey staff accounts, CSRF tokens, security headers, contact overwrite fix | On `main` (#43, #44, #45, #46, #47) |
| Sign-in trap field, robots trap, backup-file decoys, honey cookie | #62, #56, #57, #58 |
| Account lock, sign-in activity, idle sign-out, active sessions | #59, #60, #61, #64 |
| Common-password check, password re-entry, recovery codes and reset | #65, #66, #68 |
| CRM view audit, viewer masking, data retention | #70, #71, #72 |
| security.txt; Dependabot and npm audit | #73, #74 |
| Incident response guide | #76 |

## Not covered yet (and why)

- **AWS WAF, GuardDuty, CloudWatch alarms:** they cost money each month or need AWS console access.
- **Database certificate check:** needs Amazon's RDS certificate bundle added to the repo.
