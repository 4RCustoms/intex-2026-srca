# Handoff sign-off

The project brief sets one test for the handoff: **an SR&C staff member, with no developer help, publishes an update, approves a field entry and exports the CRM.** This sheet is that test.

## How to run it

- The person doing the test is an SR&C staff member with an **admin** account. Approving field entries and exporting the CRM are admin-only.
- They use only this sheet and the [admin guide](ADMIN_GUIDE.md). A developer may watch but does not touch the keyboard, point at the screen or answer questions. If the person gets stuck, write down where, and the step fails.
- Use the live site, `https://solomonrise.org`, on an ordinary computer.
- Allow about 20 minutes.

**Before the test, a developer or a field employee prepares two things,** so there is something to approve and something to export:

1. A field employee records one visit in the field app (`https://solomonrise.org/field/`, then **Visit a project**, then **Save**) and checks that **To send** says "Nothing is waiting. Everything on this phone has been sent." If a photo was added, wait until it has gone too before Task 2: a photo that arrives after the report is approved is refused.
2. Someone sends one message through the public Contact page.

## The three tasks

### Sign in

1. Go to `https://solomonrise.org/login`.
2. Type your email and password.
3. Type the six-digit code from the authenticator app on your phone. Press **Sign in**.
4. You land on **Today**.

![Today, the first page after signing in](img/01-today.png)

### Task 1. Publish an update

1. In the menu on the left, under **Website**, press **Blog posts**.
2. Press **Add post**.
3. Type a title, for example "Rain tanks are full at Fiu". Press **Create post**.
4. The editor opens. On the left, under **Basic**, press **Text**. A text box appears on the page with the words "Add your text here."
5. Select those words in the box on the left and type your update over them. Two or three sentences is enough.
6. Press **Save** at the top. The top bar shows "Saved" and the time. The badge next to the title still says **Draft**: nobody outside can see it yet.
7. Press **Preview** at the top to see it as a visitor will. Press **Design** to go back.
8. Press **Publish**. The message "Published. Visitors can now see this." appears, and the badge changes to **Published**.
9. Open `https://solomonrise.org/blog` in a new tab. Your update is at the top.

![The editor with a saved draft](img/03-editor-draft.png)

![After pressing Publish](img/04-published.png)

### Task 2. Approve a field entry

1. In the menu, under **Field Work**, press **Review Queue**. The number next to it is how many reports are waiting.
2. The **Waiting for review** tab lists them, oldest first. Find the report the field employee sent. Scroll down if needed.
3. Read it: the project, the date, what it says, any photos.
4. Press **Approve** on that report.
5. The message "Report approved. Public numbers now include it." appears, and the report leaves the waiting list. It is now on the **Approved** tab.

![The Review Queue](img/06-review-queue.png)

### Task 3. Export the CRM

1. In the menu, under **People**, press **Inquiries**.
2. Press **Export CSV**.
3. If the site asks you to confirm your password, type it and press **Confirm and continue**. It asks only when you have not typed your password in the last 10 minutes.
4. A file called `srca-inquiries.csv` downloads. Open it in Excel or Google Sheets. It lists every inquiry with its contact details, one row each.
5. The file holds people's names and email addresses. Keep it private and delete it when you are done.

![Inquiries, with the Export CSV button](img/08-inquiries.png)

### Check the record

1. In the menu, under **Admin**, press **Security**, then the **Audit log** tab.
2. Near the top, rows with your name show "Published a page or post", "Approved a field entry" and "Exported inquiries to CSV". Rows saying you opened a staff page sit between them; that is normal.

![The audit log after the three tasks](img/09-audit-log.png)

### Clean up

- Unpublish the test post, or leave it if it was a real update: open it from **Blog posts**, press the **⋯** (More actions) button at the top right, then **Unpublish**.
- If the field report was a practice one, press **Move back to review** on the **Approved** tab, then **Reject**.
- Delete the downloaded CSV file.

## Record

Fill this in on the day. Each task passes only if the staff member finished it alone.

| | Result | Notes (where they hesitated, what was unclear) |
|---|---|---|
| Signed in | ☐ Pass ☐ Fail | |
| Task 1. Published an update | ☐ Pass ☐ Fail | |
| Task 2. Approved a field entry | ☐ Pass ☐ Fail | |
| Task 3. Exported the CRM | ☐ Pass ☐ Fail | |
| Audit log shows all three | ☐ Yes ☐ No | |

| | |
|---|---|
| SR&C staff member (name and role) | |
| Date and time | |
| Watched by (name) | |
| Computer and browser | |
| Signature, SR&C | |
| Signature, developer | |

Anything that failed is fixed, in the site or in the admin guide, and that task is run again.

## Dry run by the team

On 3 December 2026 the student team ran these steps on a copy of the site on a developer's computer, with sample data, an admin account and an automated browser that used only the screens. All 15 checks passed: the sample inquiry and field report arrived, the post was saved, published and shown on the public Blog page, the report was approved and left the waiting list, the CSV downloaded with the inquiry in it, and the audit log named all three actions. The screenshots above come from that run.

That shows the steps work. It does not replace the test above, which must be done by an SR&C staff member on the live site.

One thing the dry run found: the Text element starts with the words "Add your text here.", which stay on the page unless they are replaced. Step 5 of Task 1 says to type over them.
