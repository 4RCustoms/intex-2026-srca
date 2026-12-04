# Documents

Every document in this repository, by who it is for. The [README](../README.md) at the top of the repository is the introduction; start there if you are new.

## Running the site: start here

Written for SR&C and for whoever looks after the site next. All of it is in [handoff/](handoff/README.md).

| Document | For | What it covers |
|---|---|---|
| [Admin guide](handoff/ADMIN_GUIDE.md) | Office staff | Every admin screen, step by step |
| [Field app guide](handoff/FIELD_APP_GUIDE.md) | Field staff | Recording visits, people served and business numbers on a phone |
| [Runbook](handoff/RUNBOOK.md) | Office staff and the developer | Routine jobs: add or reset staff, a lost phone, deploy, roll back, restore a backup |
| [Technical README](handoff/TECHNICAL_README.md) | The developer | Hosting, settings, the accounts SR&C must own, what is not finished |
| [Sign-off sheet](handoff/SIGN_OFF.md) | SR&C and the team | The handoff test SR&C completes and signs |
| [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md) | Anyone on staff | What to do in the first 15 minutes when something looks wrong |

## How it works

For a developer who needs to change the code.

| Document | What it answers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How a request travels through the code and the AWS services |
| [INTEGRATION.md](INTEGRATION.md) | What is built, every table and setting, and where a new feature connects |
| [ERD.md](ERD.md) | Every table, column and relationship, as a diagram |
| [FIELD_APP.md](FIELD_APP.md) | How the field app saves reports on the phone and sends them later |
| [DONATIONS.md](DONATIONS.md) | Online giving through Stripe, and why it is switched off |
| [THREAT_MODEL.md](THREAT_MODEL.md) | What could go wrong with security, and what stops it |
| [infra/README.md](../infra/README.md) | The AWS network the live site runs on |
| [BRAND_GUIDE.md](../BRAND_GUIDE.md) | Colors, fonts, spacing and tone of voice |

## Build specifications

The team wrote these before building a feature, so that several people could build its parts at the same time. Comments in the code point to their section letters. Where a specification and the code differ, the code is what runs.

| Document | Feature |
|---|---|
| [CMS_SPEC.md](CMS_SPEC.md) | The page and blog editor |
| [FIELD_APP_V2.md](FIELD_APP_V2.md) | The field app's records, sending and corrections |

## The student project

| Document | What it is |
|---|---|
| [PLAN.md](PLAN.md) | The team's decisions, build order and open questions |
| [PROJECT_BRIEF.md](PROJECT_BRIEF.md) | The class assignment and the team's rules |
| [AI_DISCLOSURE.md](AI_DISCLOSURE.md) | What AI tools did and what the team did |
| [AGENTS.md](../AGENTS.md) | Rules for AI tools working in this repository |
| [data-flow-diagram.png](data-flow-diagram.png) | Level 1 data flow diagram ([SVG](data-flow-diagram.svg)) |
| [blog-drafts/](blog-drafts/) | Two blog posts drafted for SR&C staff to check and paste into admin |
| [archive/](archive/README.md) | Old planning notes. Kept for the record, not kept up to date |
