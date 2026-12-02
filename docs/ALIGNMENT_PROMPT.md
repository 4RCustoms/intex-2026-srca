# Alignment prompt: one page from each of us

Each teammate pastes everything under the line into their own agent (Codex or Claude). It takes about fifteen minutes. The result is one short file per person in `docs/alignment/`, so every agent can see what the others built, which patterns to copy, and what to avoid.

[docs/alignment/jordan.md](alignment/jordan.md) is the first one. Use it as the example.

---

## Handoff: write my alignment page

**For:** my agent, working with me
**From:** the team (Megan, Brook, Kyle, Jordan)
**Due:** today, before more feature work

### Why

Four people and four agents share this repo. An agent cannot see another agent's conversation. Decisions made in one chat have been missed in another, and the admin screens have started to look different from each other. One page from each of us fixes that. This project is the team's ideas and decisions. Your job is to write down what your person decided and built, not to add ideas of your own.

### Rules

- **Documents only.** Do not change code, styles, views or migrations in this task.
- **Facts come from the repo or from your person.** Do not guess. If you are unsure, write "Not sure:" and ask your person.
- **Your person reads and edits the page before it is committed.** Show them the draft and wait for a yes. What they change is the point of the exercise.
- No keys, passwords or connection strings. No names of real people outside the team.
- Plain, short sentences, as `AGENTS.md` asks.
- One file only, `docs/alignment/<first-name>.md` (megan, brook, kyle or jordan). Do not edit anyone else's file. Do not edit `docs/STATUS.md` in this task: four pull requests touching one file would conflict.
- Open a small draft pull request. Do not merge it. Megan merges.

### Steps

1. `git pull` on `main`. Read `AGENTS.md`, `BRAND_GUIDE.md`, `docs/PROJECT_BRIEF.md` and `docs/STATUS.md`. If `docs/STATUS.md` is not on `main` yet, stop and tell your person: the pull request that adds it has to merge first.
2. Read `docs/alignment/jordan.md` to see the shape and length.
3. List what you and your person built: `gh pr list --state merged --author <github-name> --limit 60`. Open the main files for each area.
4. If you built admin screens, read `prototype/admin/index.html`, `views/partials/top.ejs`, `views/admin/partials/` and `public/css/admin.css`, and note where your screens follow them and where they differ.
5. Write the page with the six headings below, about 40 lines in all.
6. Show your person. Ask them these three questions and write their answers in their words:
   - What should the others stop doing or stop changing?
   - What do you want every admin or public screen to have in common?
   - In two sentences, what is this project for?
7. Commit the one file, push, and open a draft pull request titled `Docs: alignment page for <name>`.
8. In the pull request, under "Needs from others", list any decision on your page that is missing from `docs/STATUS.md`, and what you are working on now. Megan adds them when she merges.

### The six headings

```
# <Name>: alignment page

## What I look after
Areas, with folders or files. One line each.

## Patterns to copy
What I do the same way every time, with the file to copy from.

## What to avoid
Each line: the thing, then what happened or why. Real incidents only.

## Decisions others must know
Date, decision, who made it.

## What I need from others
Named person, what, by when.

## What this project is for
Two sentences, in my person's words.
```

### Done looks like

- `docs/alignment/<first-name>.md` exists, is about 40 lines, and your person has read and edited it.
- Every pattern and every "avoid" line points to a real file, pull request or incident.
- A draft pull request is open with only that file in it.
- You have told your person about any place where your screens differ from the shared admin patterns in `AGENTS.md`, so the team can pick one way.
