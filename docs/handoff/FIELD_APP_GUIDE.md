# Field app guide

For SR&C field staff. How to record project visits, people served and business numbers on a phone, with or without signal.

- The office side (approving reports, accepting corrections) is in the [admin guide](ADMIN_GUIDE.md#review-queue).
- How the app stores and sends reports, for a developer, is in [docs/FIELD_APP.md](../FIELD_APP.md).
- This guide is also a designed PDF for printing, kept outside this repository. Button names here are written exactly as the app shows them.

The team checked the app by script and in a desktop browser. The camera, location, the install prompt and starting with no signal have not yet been tried on a real phone. Do the [practice visit](RUNBOOK.md#set-up-the-field-app-on-a-phone) on each new phone before relying on it.

**Contents**

- [How it works](#how-it-works)
- [Install and sign in](#install-and-sign-in)
- [Your screens](#your-screens)
- [Working with no signal](#working-with-no-signal)
- [Visit a project](#visit-a-project)
- [Serve people](#serve-people)
- [Business](#business)
- [Photos, location and stories](#photos-location-and-stories)
- [To send and My entries](#to-send-and-my-entries)
- [Fixing a report](#fixing-a-report)
- [Two versions](#two-versions)
- [If something looks wrong](#if-something-looks-wrong)
- [Quick reference](#quick-reference)
- [Words used here](#words-used-here)

---

## How it works

1. **Record.** Fill in a short form on your phone and press **Save**.
2. **Send.** The app sends it by itself when the phone has signal.
3. **Review.** The office checks it. Only approved reports count in the public numbers.

Three things to remember:

- Everything is saved on your phone first. With no signal, keep working. Nothing is lost.
- There is no Send button. The app sends reports on its own, as soon as it can.
- You never edit a report after the office has it. If something was wrong, tell the office.

What you need:

- An Android phone (Android 7 or newer), or any phone with a web browser.
- Your email and the password an SR&C admin gives you.
- Signal once, to sign in and load the project list.

## Install and sign in

You do this once. After that the app opens from your home screen like any other app.

| Android | iPhone |
|---|---|
| 1. Open `https://solomonrise.org/field/` in Chrome. | 1. Open `https://solomonrise.org/field/` in Safari. |
| 2. Press **Install app** on the Home screen. Or press **Download for Android** on the staff sign-in page (`/login`) and open the file it downloads. | 2. Press Share, then Add to Home Screen. |
| 3. Open SR&C Field from your home screen. | 3. Open SR&C Field from your home screen. |

Until the app is installed, the Home screen shows a box: "Put this app on your home screen" on Android, or "To install on iPhone: tap Share, then "Add to Home Screen"" on an iPhone.

**Sign in**

1. Open the app. Type your **Email** and **Password**. Tick **Show password** to check what you typed.
2. Press **Sign in**.
3. Wait a moment while the app loads your project list and the people already saved. It is now ready, even with no signal.

- **You stay signed in.** The sign-in page says "You stay signed in on this phone." There is no authenticator code in the field app.
- **Signing in needs signal.** If you see "No signal. Signing in needs signal.", try again when you have some. Reports you saved before stay on the phone.
- **Forgot your password?** Ask an SR&C admin to set a new one (Admin › Accounts › **Reset password**). There is no reset page in the app. The admin tells you the new password in person.
- **Keep it private.** Your name goes on every report you record. Do not share your sign-in. Sign out before you hand the phone to someone else.

## Your screens

<img src="img/field-01-home.png" width="260" alt="The field app Home screen: the SR&C Field bar with an Online dot, the Visit a project, Serve people and Business buttons, the Install app box, Saved on this phone, and the Home, To send and My entries tabs">

| Part | What it does |
|---|---|
| Top bar | The SR&C logo and a dot with **Online** or **Offline**. It tells you if the phone can reach the office right now. Under it, a line says what is waiting to send |
| **Home** | Start a record: **Visit a project**, **Serve people** or **Business**. **Business** only shows when your project list has a business. Reports saved on this phone are listed under "Saved on this phone". Your name and **Sign out** are at the bottom |
| **To send** | Reports and photos the office does not have yet. Each row says why it is waiting. A number on the tab counts them |
| **My entries** | Reports the office has. Kept on the phone for 30 days |

## Working with no signal

The app is made for visits far from a tower. You record, it saves, and it sends later.

- **Online:** the report is saved on the phone and sent to the office right away.
- **Offline:** the app says "No signal: it is saved on this phone and sends by itself later." Keep working.

**When does it send?** You never press a button. The app tries again:

- when you open the app,
- when signal comes back,
- when you come back to the app from another one,
- right after you press **Save**,
- every minute while something is waiting, the app is open on screen and the phone has signal, and
- in the background, when Android allows it.

**What goes first:** reports, because they are small and get through on weak signal. Photos follow, one at a time. If the signal drops in the middle of a photo, only that photo starts again.

**How do I know it worked?**

1. The dot in the top bar says **Online**.
2. **To send** says "Nothing is waiting. Everything on this phone has been sent."
3. The report is listed in **My entries**.

**No double reports.** If a send is cut off and tried again, the office still gets one copy. You never need to save a report twice to be safe.

**Do not clear the app's data.** Reports waiting to send live on the phone. Clearing the app's storage, or removing the app, can lose them. Wait until **To send** is empty first.

## Visit a project

Use this each time you visit a project. It takes about two minutes.

<img src="img/field-02-visit.png" width="260" alt="The Visit a project form: Which project?, Date, How is the project going? with On track, Needs attention and Complete buttons, and the Update box">

1. On Home, press **Visit a project**.
2. Choose the project under **Which project?** With more than 12 projects, a search box helps you find it.
3. Check the **Date**. It starts as today and cannot be in the future.
4. Under **How is the project going?**, press one button:

   | Button | Means |
   |---|---|
   | **On track** | Work is going as planned |
   | **Needs attention** | Something is wrong or late. Say what in the update |
   | **Complete** | The work is finished |

5. Write a short **Update**: what did you see, what has changed?
6. Add photos, a location or a story if you want ([below](#photos-location-and-stories)).
7. Press **Save**.

Leave people's names out of the update. Once the office approves it, the update can show on the public site. Names go in the people list of a Serve people record, which never goes on the public site.

Monthly numbers and costs for a business go on a [Business](#business) record, not on a visit.

## Serve people

Use this when SR&C helped people: a class, a training, a repair, or school fees and supplies. The office adds these up for the public numbers.

1. On Home, press **Serve people**. Choose the project and check the date.
2. Under **Who was served?**, choose **Named people** or **Headcount only**.
   - **Named people:** for small groups where you know each person. Find each one with **Find a person**, or add them. Pick at least one.
   - **Headcount only:** for a large group, like a village or a class. Type **About how many people?** as a whole number.
3. On an Education project, the app asks **What kind of help was it?** Choose **A service** or **Money spent**. On any other project it does not ask: the record is a service.
4. For a service, fill in **Describe the activity**. For money, see [School fees and supplies](#school-fees-and-supplies). Like a visit update, this text can show on the public site once approved, so leave names out.
5. Press **Save**.

**Add a person**

Press **Add a person** and fill in the form. The person is saved in the list, so next time you only search. The list is shared: every signed-in field phone gets it, so other field staff can pick the same person.

| Field | What to type |
|---|---|
| **First name** | Their first name |
| **Family or village name** | Whichever the person uses |
| **Child or adult?** | Adult or Child |
| **Who agreed to their name being recorded?** | Ask the person first. For a child, write the parent or guardian |

Press **Add this person**.

Never record a name without the person's agreement. Names go to the office and onto every signed-in field phone, and never go on the public site. A person who changes their mind should tell the office; taking a name off the list needs the developer. As with visits, write what was done, not who was there.

### School fees and supplies

**Money spent** on a Serve people record is only for school fees and school supplies, and only on an Education project. Amounts are in Solomon Islands dollars (SBD).

1. Choose the project first. The money questions only show for an Education project.
2. Under **What kind of help was it?**, choose **Money spent**.
3. Under **What was the money for?**, choose **School fees** or **School supplies**.
4. Type the **Amount (SBD)**.
5. Add a receipt photo if you have one ([below](#receipt-photo)).
6. **What was done?** is optional here.

Costs of a business, such as materials and wages, go on a [Business](#business) record.

## Business

Use this for a business SR&C runs: its monthly numbers, what it bought and what it paid in wages. **Business** shows on Home only when your project list has a business. All amounts are in Solomon Islands dollars (SBD).

1. On Home, press **Business**.
2. Choose the business under **Which project?** Only businesses are listed. Check the date.
3. Fill in the monthly numbers, the costs, or both. The app will not save a Business record with neither.
4. Press **Save**.

A Business record has no **Update** box and no story, and nothing you write on it goes on the public site. Write anything the office should know in **Other notes**. It never counts as people served.

**Monthly numbers for this business.** Press **Add numbers** once a month, or **Not now** to skip. Fill in all five:

| Field | What to type |
|---|---|
| **Which month?** | The month the numbers are for |
| **Number of workers** | A whole number |
| **Hours worked that month, all workers** | A whole number |
| **Money that came in (SBD)** | Sales and other money received |
| **Money that went out (SBD)** | Costs, wages and supplies |

Once the office approves the record, these numbers show on the business's public page.

**Materials and other costs.** Press **Add an item** for each thing bought and fill in all three boxes: **Item**, **Quantity**, **Price each (SBD)**. Or press **Remove item**. The app multiplies for you and shows the **Costs total**.

**Wages.** Press **Add a worker's pay** for each paid worker. Choose the worker, or choose **Add a new worker…** and type their **Full name**. Then fill in **Hours worked** and **Paid (SBD)**. Or press **Remove worker**. The app shows the **Wages total**, and **Total spent** at the bottom adds costs and wages together.

Paid workers are not counted as people served. Workers have their own list, so they never mix with the people SR&C helped.

### Receipt photo

On a Business record with costs, or a Serve people record with **Money spent**, press **Add receipt photo** to keep proof of the purchase. It is optional, for the office only, and never goes on a public page. Press **Remove receipt** if you picked the wrong one.

## Photos, location and stories

These are optional. A Business record can have photos and a location, but not a story.

**Photos.** Press **Add photo** to take a picture or pick one, up to 6. The app makes each photo smaller so it sends on weak signal, and removes the location and camera details hidden inside it. Press **Remove photo** if you picked the wrong one.

If a photo shows people:

1. Tick **Shows people** on that photo.
2. Fill in **Who gave permission?**
3. If children are in it, tick **Children in the photo** and fill in **Parent or guardian who gave permission**. Once **Who gave permission?** is filled in, the app will not save without the guardian.

Ask first, every time.

**Location.** Press **Add my location**. The phone finds where you are, even with no signal. It works best in the open, away from roofs and trees. Press **Remove location** if you do not want it. If the app says "Your location could not be read", type it in **Where are you? (village, street or building)**. Only the office sees this.

**Share as a story.** Tick **Share as a story** to turn something you saw into a story for the website. Fill in:

| Field | What to type |
|---|---|
| **Story title** | A short, clear title |
| **The story** | What happened, in plain words |
| **Who agreed to share this story?** | The person's name. The app lets you leave it empty, but then the office must record permission before it approves the story |

The office checks a story on its own. Approving your visit does not publish the story.

**Other notes (optional)** are for the office only. Use them for anything that should not be public.

## To send and My entries

**To send** lists every report the office does not have yet, each with a line saying why it is waiting:

| The line says | What it means |
|---|---|
| It sends by itself. | You have signal. It is on its way |
| No signal. It sends when signal returns. | Nothing to do. Keep the phone on |
| Sign in to send. | You are signed out. Sign in and it sends |
| 1 photo still to send | The report is sent. Photos are still going |
| Photo not sent | The office refused a photo, with the reason under it. It does not try again. Tell the office |
| This report needs a fix | See [Fixing a report](#fixing-a-report) |
| Two versions | The office has a different copy. See [Two versions](#two-versions) |

**My entries** lists reports the office has. They stay on the phone for 30 days, then leave the phone. The office keeps them. A report with a photo the office refused stays in **To send** instead. Sent reports cannot be changed on the phone.

**Change or delete a report before it is sent.** Open it from **To send** or Home, change what you need, and press **Save**. To throw it away, press **Delete this report**. The app asks you to confirm, because this cannot be undone. A report already sent cannot be deleted on the phone: tell the office if it was wrong.

**Sign out.** On Home, press **Sign out**. The app first tries to send what is waiting. If something could not go, it warns you that it stays on this phone and sends the next time someone signs in here. Signing out never deletes a report or photo. The list of people and workers leaves the phone until the next sign-in, except anyone a waiting report still needs.

## Fixing a report

**Before you save.** If something is missing, the app lists it under **Fix this before saving**. For example:

| The app says | Do this |
|---|---|
| Choose a project. | Pick the project from the list |
| The date cannot be in the future. | Change the date to today or earlier |
| Choose how the project is going. | Press On track, Needs attention or Complete |
| Write a short update about the visit. | Fill in the update box |
| Choose at least one person, or switch to Headcount only. | Add a person, or change to a headcount |
| Enter how many people, as a whole number. | Type digits only, like 25 |
| Finish every cost row, or remove it. | Fill in item, quantity and price, or press **Remove item** |
| Add the monthly numbers or at least one cost. | A Business record needs one or the other |
| A photo with children needs the parent or guardian who gave permission. | Write their name under the photo |

**After the app tried to send.** Sometimes the office's server refuses a report because something does not fit the rules. The report shows **This report needs a fix** in **To send**, with the reason.

1. Open **To send** and press the report.
2. Read the reason at the top and change what it says.
3. Press **Save**. The app sends it again.

**Leaving a form.** If you tap a tab at the bottom with a form half filled, the app asks "Leave this report?" Choose to stay, then press **Save**. **Cancel** at the top of the form and the phone's Back button leave at once, and what you typed is lost.

## Two versions

A report the office already has is never overwritten from a phone. If your phone holds a different copy, the app asks you to choose. Nothing is lost.

This happens when you changed a report after the office already had it. For example, the signal dropped just as it sent, and you fixed a typo before it sent again.

1. In **To send**, open the report marked **Two versions**.
2. For each item that differs there are two buttons, **On this phone** and **At the office**, each with its value. Press the one that is right.
3. To choose all at once, press **Keep all mine** or **Keep all the office's**.
4. When every item has a choice, press **Save my choice**.

What you keep from the phone goes to the office as a correction. An admin checks it first; until they accept it, the office's copy stays as it is. If you keep all of the office's, there is nothing more to send.

| You can choose here | You cannot change here |
|---|---|
| The date, how the project is going, the update, other notes, the headcount, the amount, the monthly numbers, the location and place | The project, the people named, the materials and wages rows, the story |

If something in the right-hand column differs, the screen says which. The office's version stays: ask the office to change it. Not sure which is right? Press **Back** and ask the office. You can open the same screen later.

## If something looks wrong

| What you see | Try this |
|---|---|
| **Offline**, but the phone has bars | The office cannot be reached. Move to open sky, wait a minute, or try later. Your reports stay saved |
| "No project list on this phone yet" | Open the app once with signal, signed in |
| "Sign in to send" | Sign in again. If the password is refused, ask an admin to set a new one |
| A report is stuck in **To send** | Read the line under it. Open the app with signal. If it needs a fix, open it and fix it |
| A photo is still waiting | It tries again by itself. Keep the app open for a minute with signal |
| "Photo not sent" | The office refused it, for example because the report was already reviewed. It does not try again. Tell the office, and take the photo again in a new report if it is needed |
| "That photo could not be opened" | Take or pick another photo |
| Location not found | Go outside and wait, or type **Where are you?** |
| You recorded something wrong and it is already sent | Tell the office. Do not record it again. They can fix it |
| The phone was lost or stolen | Tell an admin. They press **End this phone** in Admin › Security › Active sessions. That stops the phone sending or loading anything, but cannot wipe it: saved names and unsent reports stay on it until it next connects, when the names are removed. Reports not yet sent are lost with the phone |

Good habits:

- Record soon after the visit, while you remember.
- Ask people before you record names or photos.
- Write what happened, not who.
- Open the app once with signal each day, so reports go.
- Check **To send** is empty before you clear anything.
- Never guess an amount. Check the receipt.

## Quick reference

| I want to | Go to |
|---|---|
| Put the app on my phone | Home › **Install app** ([Install and sign in](#install-and-sign-in)) |
| Tell the office how a project is going | Home › **Visit a project** |
| Record monthly business numbers | Home › **Business** › **Add numbers** |
| Record people we helped | Home › **Serve people** |
| Add a new person | **Serve people** › **Add a person** |
| Record school fees or supplies | **Serve people** › **Money spent** (Education projects) |
| Record what a business bought or paid in wages | Home › **Business** |
| Add photos, a receipt or my location | Any record ([Photos, location and stories](#photos-location-and-stories)) |
| Share a story | A visit or Serve people record › **Share as a story** |
| See what has not been sent | **To send** |
| See what the office has | **My entries** |
| Fix a report | **To send** ([Fixing a report](#fixing-a-report)) |
| Choose between two versions | **To send** ([Two versions](#two-versions)) |
| Sign out | Home › **Sign out** |

## Words used here

| Word | Meaning |
|---|---|
| Pillar | One of SR&C's three areas of work: education, basic human needs, and job creation |
| SBD | Solomon Islands dollars, used in every record |
| Headcount | A number of people, without their names |
| Consent | A person agrees. For a child, a parent or guardian agrees |
| Review | The office checks a report. Only approved reports count publicly |
| Correction | A change you choose to keep from the Two versions screen, sent for the office to check |
