# INTEX team intake

**The team's answers are in the Google Doc, not here:** https://docs.google.com/document/d/1md1EpO0Kt0kzgtE2AEHMGYrR021qcjf3kDMg_qMLVuY/edit

Answer inline under each question (replace the `>` line). Short answers are fine. "Don't know" is a valid answer; "skip it" is too.
Questions marked **[BLOCKER]** stop the build until answered. Everything is due Thu 12/3, 11:59 PM.

## 1. Team and roles

1. **[BLOCKER]** Names and GitHub usernames of every team member.
   >
2. Who is Product Owner? Who is Scrum Master?
   >
3. Who owns each class deliverable: 401 (FigJam/Trello), 402 (normalization spreadsheet, ERD, SQL script), 403 (app), 404 (AWS + handoff PDF), presentation?
   >
4. Which AI tools does each person use (Claude Code, Cursor, Copilot, other)? This decides how the shared repo instructions are written.
   >
5. Hours each person can realistically give Tue, Wed, Thu.
   >

## 2. Stack **[BLOCKER]**

The class rules fix most of this: Elastic Beanstalk, PostgreSQL on RDS/Aurora, an app that reads and writes the database with SQL, a login, cookies, one external API.

6. What did IS 403 teach and what will the graders expect? (e.g. Node + Express + EJS + Knex, or something else)
   >
7. Has a professor or TA said anything about using WordPress or another CMS for the public site? If not, will someone ask today?
   >
8. Decision: public site built in the same app as admin (recommended), or a separate WordPress site next to it?
   >
9. Is a framework beyond what class taught allowed (React, Next.js, Tailwind)? Does the team want it?
   >

## 3. Scope: what we build, what we mock, what we cut

Mark each: **B** = build and demo, **M** = mock/partial with an honest note, **C** = cut and explain why in the presentation.

| # | Feature from the wishlist | B / M / C | Owner |
|---|---|---|---|
| 10 | Public: Home, About, Contact + inquiry form | | |
| 11 | Public: Our work (one page per pillar) | | |
| 12 | Public: Our businesses profiles | | |
| 13 | Public: Impact map fed by approved entries | | |
| 14 | Public: Accountability page (documents) | | |
| 15 | Public: Get involved paths that pre-fill inquiry type | | |
| 16 | Public: University project board (apply, rubric scoring, milestone funding) | | |
| 17 | Admin: login with MFA, roles admin/editor/viewer | | |
| 18 | Admin: CRM (statuses, notes, owner, filters, CSV export) | | |
| 19 | Admin: auto-reply + staff notification email | | |
| 20 | Admin: 5-business-day no-response flag | | |
| 21 | Admin: page editing with draft/publish and version history | | |
| 22 | Admin: consent tracking and withdrawal for photos/stories | | |
| 23 | Admin: audit log | | |
| 24 | Field app: offline PWA, record entries with photos + GPS, sync | | |
| 25 | Field app: conflict screen (show both versions) | | |
| 26 | Admin: review queue, approved entries drive public numbers | | |
| 27 | AI: inquiry triage with override logging | | |
| 28 | AI: draft replies | | |
| 29 | AI: donor update drafted from approved entries | | |
| 30 | AI: accuracy test on 30 sample inquiries | | |

31. The receipts + QuickBooks idea: what problem does it solve for SRCA, and who said they have it? Does anyone on the team have a QuickBooks developer/sandbox account?
    >
32. If the receipts app is built, does it replace the field results app (wishlist item, has a written acceptance test) or sit beside it?
    >
33. Which three things must work flawlessly in the live demo?
    >

## 4. Client facts

34. Can we ask the client questions this week? Through whom, and how fast do they answer?
    >
35. Monthly budget SRCA has set for running costs (the brief says "the budget SRCA sets").
    >
36. Real content we have: photos, names of businesses, board members, partner names, numbers served. List what exists. Everything else will be clearly labeled sample data.
    >
37. Named contact person(s) for the Contact page.
    >
38. Legal status and country of registration (Solomon Islands charitable association? US 501(c)(3) too?).
    >
39. Does SRCA take online donations now? Through what? (The wishlist never asks for a donate button. Confirm that is on purpose.)
    >
40. Is Pijin needed alongside English in the field app? The brand guide says to give both equal weight when both exist.
    >
41. What phones do field staff actually carry, and do they share devices?
    >

## 5. Brand

42. Which logo direction is final: Open Horizon, Shared Water, or Growing Together? Are the SVG/PNG/PDF files made yet? Where are they?
    >
43. The brand guide writes both "SRCA" and "SR&C". Which is the official short name?
    >
44. Has anyone with Solomon Islands ties reviewed the logo and imagery? If not, we say so in the presentation.
    >

## 6. Domain, hosting, accounts

45. **[BLOCKER]** Custom domain: who buys it, where, and what name? (Needed today for the search-ranking goal. Suggestion: `solomonriseandcare.org`.)
    >
46. AWS: whose account, which region, is there a credit or spend cap? Who has console access?
    >
47. Email sending (auto-replies need SPF/DKIM/DMARC on the domain): AWS SES, or another service?
    >
48. GitHub: which account or org owns the repo? Public or private? (IS 404 needs a link to a merged PR.)
    >
49. Is the client and are the professors fine with a public, Google-indexed site under SRCA's real name built by students? Should it carry a "student prototype" note?
    >

## 7. Search goal

50. Confirm the target: searching the brand name on Google during the presentation and the site appears. Fallback if Google has not indexed it by Friday: show Search Console proof and a Bing result.
    >
51. Who will own the Google Search Console and Bing Webmaster accounts (SRCA should own them at handoff)?
    >

## 8. AI features

52. Which AI service and whose API key pays for it this week? Spending cap?
    >
53. Who writes the 30 sample inquiries for the accuracy test? (They should be written by a person, not by the model being tested.)
    >

## 9. Working agreement for people and their AI agents

54. Branch rule: is `main` protected, with every change through a PR and one human review?
    >
55. One person merges, or anyone can?
    >
56. How do we avoid two agents editing the same files: split by folder (public / admin / field / infra / db) with one owner each?
    >
57. Where does time tracking live? (Trello cards. Each PR should name its Trello card.)
    >

## 10. Extra features worth a yes/no

Each is small. Say yes only if it earns demo time.

58. "Data saver" indicator on public pages showing page weight, to make the under-1 MB rule visible to judges.
    >
59. Printable one-page impact summary (PDF) generated from approved data, for funders and for places with no internet.
    >
60. Partner logos wall with a short "what we do together" line per partner.
    >
61. Board-only dashboard: inquiries by status, response time, entries awaiting review.
    >
62. Field app in Pijin and English with a language switch.
    >
63. SMS or WhatsApp fallback for field staff when data is too costly. (Likely a "future work" slide, not a build.)
    >
64. Business "progress toward self-sustaining" shown as revenue vs. costs over time from field entries.
    >
65. Public changelog of published results with as-of dates, so funders can see numbers are not edited by hand.
    >
