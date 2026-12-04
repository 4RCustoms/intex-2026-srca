# AI disclosure statement

Solomon Rise & Care Association website, admin and field app. INTEX Fall 2026.
Megan De Graw, Brook Yeomans, Kyle Ledesma, Jordan Harris.

> **Draft, 3 Dec.** Built from each person's own answers (Kyle, Megan, Brook) and the repo. Lines marked **CHECK** need a person to confirm or fill in. Megan owns the final version.

## In short

We used AI tools to write most of the code and to draft many of our documents. The ideas, the decisions and the judgment about what SR&C needs are ours. Every change was directed by one of us, read by one of us, and tested before it went live. We are responsible for all of it.

## What the team did

- **Understood the client.** We worked out who the site is for (donors, funders, partners, staff, field workers on low-cost phones) and what SR&C needs from each part. Kyle and Megan both spent time on how each part serves SR&C's mission. **CHECK:** add any meetings or messages with SR&C.
- **Decided scope.** Megan, as Product Owner, chose what got built and in what order, and accepted finished work. The four of us decided together what to cut, such as QuickBooks receipts.
- **Designed it.** Kyle made the brand icons and style guide and designed the admin site and the field app. Brook set the look of the public site and chose every photo. Megan designed Staff Accounts, the Media library and the security rules. Jordan decided the field app works offline first and the page builder is drag and drop with preview and publish.
- **Worked by hand.** Megan did the IS 402 normalization spreadsheet and wrote the IS 401 system architecture. Kyle and Megan used FigJam and paper sketches. Kyle and Megan created and restricted the Gemini key. Brook found and chose the photos.
- **Ran the project.** Megan ran Trello as Product Owner, accepted cards, and suggested planning poker. **CHECK:** the 2 Dec draft said Brook ran the board, the burndown chart and the daily FigJam export. Settle who did which.
- **Reviewed and tested.** We tested on our own phones, on the live site, and in local previews at phone and desktop width. Kyle reviewed and merged two of Jordan's pull requests (#31, #39). Most other review happened in Teams and at scrum, not on GitHub.
- **Ran the live site.** Jordan approved every AWS change and every deploy. Staff accounts on the live site are created by a person, never by an AI tool.

## What AI tools did while we built it

| Person | Tool |
|---|---|
| Megan De Graw | Codex (OpenAI) for her first pull requests, then Claude Code (Anthropic) |
| Brook Yeomans | Claude Code (Anthropic), through Claude projects |
| Kyle Ledesma | Claude Code (Anthropic) |
| Jordan Harris | Claude Code (Anthropic) |

We each used our tool the same way: we told it what to build and the rules to follow, it wrote a first version, and we read, tested and corrected the result before it merged. The tools:

- **Wrote code** for the public site, admin, CRM, field app, database migrations and test scripts, working from our instructions and our written rules (`AGENTS.md`).
- **Drafted documents**, including the README, `ARCHITECTURE.md`, the ERD, setup guides, the IS 404 PDF, our FigJam testing answers, code comments, pull request descriptions and this statement. We edited them.
- **Ran checks** we asked for: accessibility scans (#92 fixed WCAG 2.2 AA failures), page-weight tests, and checks against a copy of the database.
- **Ran AWS commands** in Jordan's console, one step at a time, each approved by Jordan first.

On 3 Dec, 258 of the 429 commits on `main` were marked with Claude as co-author. Codex adds no marker, so Megan's Codex commits are not in that number.

AI tools did not decide scope, design or priorities, and did not approve their own work. When an AI suggestion conflicted with what we had decided, our decision stood.

## Each person

### Kyle Ledesma (Developer, Claude Code)

- **Decided or designed:** the SR&C brand icons and style guide; the admin site's fields, layout and data tables; the field app's actions and record types; the rules that owner notices go only to the newly assigned person and that AI replies are drafts staff edit and send. He studied award-winning websites so the public site would not look like a generic AI site, and reviewed it with suggestions.
- **Without AI:** his Trello cards, FigJam, sketches, the Gemini key, running the dev server and clicking through the app.
- **What Claude Code did:** wrote the code and tests for #11, #12, #22, #28, #32, #36, #40, #41 and #53 (inquiry emails, SES sending, owner notices, Gemini reply drafts, the Contacts directory); reviewed and fixed Jordan's #31 and #39 for Kyle to merge; tested the page builder (#93); compared the database spreadsheet with the live tables; drew the data flow diagram (#35).
- **How he checked it:** read each summary and approved each step, ran the app and clicked through the admin, tested routes on a throwaway database copy, and asked when something looked wrong, such as the broken admin tabs. He built the admin and field app prototypes step by step, reviewing each version before handing it on to be integrated.
- **Where it got it wrong:** the first live Gemini reply draft (#41) stopped mid-sentence because the output limit was too small. The limit was raised, and a cut-off draft is now rejected.

**CHECK (Kyle):** "Creating SR&C and FigJam" in your answer is unclear. Did you mean you created the SR&C name or brand, and the FigJam boards?

### Megan De Graw (Product Owner, Codex then Claude Code)

- **Decided or designed:** the 38 security cards and their order (#43–#80); canary alerts on the Security page, not by email (#121, #122); Staff Accounts with setup links instead of typed passwords, deactivate instead of delete, Audit Log for admins only, editors and viewers limited to Pages, Blog posts and Media (#99); the Finder-style Media library (#103); Security and Audit log as one page with two tabs (#110); the chat guide using only public facts, never admin data (#37, #97); reversible CRM archives (#25); signing out of the field app keeping saved reports (#125); stress-testing the chatbot against a stand-in for Gemini (#104).
- **Without AI:** ran Trello, the IS 402 3NF spreadsheet, the IS 401 architecture, FigJam, sketches, the Gemini key, testing on her phone and the live site, and the git and setup commands.
- **What AI did:** Codex built MFA sign-in (#20), CRM details, filters, CSV export and archives (#23–#25), consent (#26), the first chatbot (#37), the VPC template (#89) and part of #101. Claude Code wrote most of the rest: the security features, Staff Accounts, the Audit Log, the Media library, the SQL script (#106), the ERD, `ARCHITECTURE.md`, the code comments (#128–#131), test scripts and her pull request descriptions.
- **How she checked it:** answered design questions before anything was built; read the diffs, test results and "not tested" lists before each merge; tested on her phone and the live site.
- **Where it got it wrong:** the ERD showed 26 of 27 tables after #111 added `security_alert_windows`. She asked whether it was complete; it was regenerated and she merged the fix (#113).

**CHECK (Megan):** Codex also drafted a normalization workbook. Was it only a reference? If so, remove it.

### Brook Yeomans (Scrum Master, Claude Code)

- **Decided or designed:** the look of the public site and every photo; full-screen sections with text in the hero (#96); a different Solomon Islands photo on each page, no repeats (#112, #116, #117); the Contact layout with the children's cut-out (#116); "SR&C" instead of "SRCA" (#102); simpler colours and one style across pages (#127); donations by area on the Accountability dashboard (#118, #119); a full-screen Impact Map that zooms to a place (#116, #126); flip-card partners on Our Mission (#117); the University page changes (#120).
- **Without AI:** found and chose the photos. **CHECK (Brook):** add the rest, for example talks with SR&C, sketches, Trello, FigJam, hand testing.
- **What Claude Code did:** wrote the code and pull request text for her 30 merged pull requests, ran accessibility and layout checks, and drafted the FigJam testing answers, the IS 404 PDF and the Thursday feature table, which she reviewed.
- **How she checked it:** looked at every change in a local preview and in screenshots at phone and desktop size, and asked for fixes before merging. She declined when Claude offered to run database migrations on her machine.
- **Where it got it wrong:** it cropped a person's face in a full-screen hero and set the text too high; it moved the Impact Map wave too far; it made card borders too thick twice. She caught each one. #112 merged before its last commit was pushed, so she opened #116 to finish it.

**CHECK (Brook):** did you come up with the three-step Contact form (#19) and the face in the "O" of "home" (#38)? Did a teammate review any of your pull requests?

### Jordan Harris (Developer, Claude Code)

**CHECK (Jordan):** written by Jordan's agent from this week's work. Correct every line.

- **Decided or designed:** the field app as an offline-first web app that can later go to the Play Store as the same code, with one sign-in set by an admin and reports that send themselves when signal returns; the drag-and-drop page builder with preview and publish; combining Media and Consent into one screen; a shorter Contact form; removing text that explains the software instead of helping the reader.
- **Without AI:** tested the field app on a real phone in airplane mode and on slow 3G; signed in to AWS and approved each change himself; created the live staff accounts; kept the Android signing key off the repo.
- **What Claude Code did:** wrote the field app, the page builder, the admin redesign (#133) and many fixes; reviewed the code and the public site; ran AWS commands in a separate session, one approved step at a time; drafted the IS 404 email handoff and this statement.
- **How he checked it:** read each pull request, ran it locally, walked the live admin, and tested on his phone.
- **Where it got it wrong:** the Media page's "off" switch said it had saved but did nothing for site photos. Jordan found it walking the live admin, and the fix is in #137. It also filled admin pages with helper text describing how the software works; Jordan had it removed (#134, #135).

## AI inside the product

The site uses Google's Gemini API, free tier, in two places:

1. **Chat guide on the public site** (`services/publicChatbot.js`). It answers questions about SR&C from public facts only, refuses unrelated questions, and is capped at 300 questions a day. Visitor questions go to Google and are not stored by SR&C. The site tells visitors this.
2. **"Draft with AI" on inquiry replies** (`services/replyDraft.js`). Staff press a button to get a first draft. Email addresses and phone numbers are removed before the text is sent. A staff member edits every draft and chooses to send it.

AI inquiry triage and the AI donor update were not built.

Rules we followed for AI in the product:

- A person approves every AI output before it leaves SR&C. Nothing sends itself.
- No beneficiary personal information, and no photo without recorded consent, is sent to an AI service.
- If the AI service is down, the site still works.

## AI-made images, diagrams and copy

- **Images:** the SR&C logos (Kyle, with AI). The children's cut-out on the Contact page is a real photo Brook edited with ChatGPT image editing (#116). The money-flow graphic on Our Mission was made by Claude (#117). All other photos are real photos from SR&C, used with permission. No stock photos.
- **Diagrams:** the ERD, the data flow diagram (#35), the visual version of Megan's architecture, the STRIDE notes and `ARCHITECTURE.md`. **CHECK:** say which of these appear in the slides.
- **Copy on the live site:** the chat box wording, the privacy page's data-retention paragraph, `security.txt`, admin staff-page wording, and two partner descriptions on Our Mission ("Local Church Leaders and Volunteers", "Families and Community Members", #117), which SR&C still needs to confirm. The written style guide was drafted with AI.
- **Made at run time:** Gemini writes the chat answers and the reply drafts.
- **None:** no blog posts. The field app's QR code comes from a code library, not AI.

## Where AI fell short, and what we did

- **Merge conflicts in shared files.** Several AI tools edited the same stylesheet, and one merge left a style block unclosed, which broke the phone layout (#82). We found it by testing at phone width and fixed it.
- **Deploy settings.** A server config file the host already handled took the site down on 1 Dec (#52), and a missing required setting stopped the app from starting (#54). Now we check every new setting and server file by hand before a deploy.
- **Agents could not see each other's decisions.** Four AI tools in one repo repeated work and contradicted each other. Each tool wrote up what it knew, the four of us settled the disagreements together, and one agreed update went back to every tool.
- **Each person's own example** is under their name above.
