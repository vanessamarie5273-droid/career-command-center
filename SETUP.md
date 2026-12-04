# Career Command Center: setup guide

## What you need

| Account | Why | Cost |
|---|---|---|
| GitHub | Holds the private source repository that Render deploys from | Free |
| Render (render.com) | Hosts the web app, the Postgres database, the daily job and the hourly alerts job | About $7 web + $7 database + $1–2 per cron job per month on the plans in `render.yaml` |
| Microsoft (Azure free account), optional | Lets the app read your Outlook job inbox, save follow-up drafts and send your alerts | Free (app registrations cost nothing) |
| Resend (resend.com), optional | Sends email alerts and the 6:00 AM briefing. Not needed once Outlook is connected | Free tier is enough |
| Anthropic Console (console.anthropic.com), optional | Powers the assistant, the tailoring suggestions and the Application Kit | Pay per use (a kit is five Claude calls) |
| SerpApi (serpapi.com), optional | Searches Google Jobs once a day for Phoenix and remote sales roles at employers not on your company list, and, while Workday is limiting the app, for the Workday companies' own sales roles | The daily searches use about 390 a month. Workday companies get only the searches left over (up to 9 a day); the app checks the plan's balance first and never runs the daily searches dry |

The app works without Resend and Anthropic. Without them, briefings are still generated and shown in the app, and the assistant page says it is not configured.

**AI model and credit.** Settings → AI model picks Credit saver (Claude Haiku, about a tenth of the cost) or Full quality (Claude Opus). No Render change is needed to switch. If Anthropic refuses because the credit balance ran out or the key stopped working, the app shows "AI is paused" at the top of every page and on Settings, the AI buttons explain what to do instead of failing, and automatic AI work (briefing fit notes, research of newly added companies) waits, trying again every 6 hours. Job feeds, Outlook sync, alerts and the board keep working. After adding credit, just reload any page: while paused, the app checks Anthropic again on page load (at most every 2 minutes, with a one-token Haiku call) and the banner clears by itself once credit is there. The app uses Full quality (Opus) unless Credit saver is picked.

## Deploy on Render

1. Push this folder to a **private** GitHub repository.
2. In Render, choose **New → Blueprint** and pick the repository. Render reads `render.yaml` and creates:
   - `ccc-db`: Postgres 16 with daily backups.
   - `ccc-web`: the app. On each deploy it runs migrations and the company seed, then serves the app. Its health check is `/api/health`.
   - `ccc-daily`: runs `npm run job:daily` every day at 6:00 AM Arizona time. That job refreshes every company feed, rescores the jobs, reads Outlook, and writes and emails the morning briefing.
   - `ccc-hourly`: runs `npm run job:hourly` every hour from 7 AM to 9 PM Arizona time. It refreshes the feeds, emails any new role scoring at or above your alert threshold right away, and reads Outlook for recruiter replies. An existing Blueprint creates this service on its next sync; give it the same `APP_URL` and Microsoft values as `ccc-daily`.
3. Render asks for a few values. Every one can be left blank and added later under each service's **Environment** tab:
   - `APP_URL` (on `ccc-daily`): the app's address, such as `https://ccc-web.onrender.com`, used for links in the morning email.
   - `RESEND_API_KEY` and `ALERT_FROM_EMAIL` (optional): the sender must be on a domain you have verified in Resend.
   - `ANTHROPIC_API_KEY` (optional).
   - `SESSION_SECRET` and `CRON_SECRET` are generated for you.
4. Create your login. Open **ccc-web → Shell** and run:
   ```
   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-passphrase' npm run user:create
   ```
   The password must be at least 12 characters. Running the command again with the same email resets the password.
5. Sign in. Go to **Command Center → Refresh job feeds** to load live openings now, instead of waiting for 6:00 AM.
6. Optional: add a custom domain in **ccc-web → Settings → Custom Domains**, then update `APP_URL`.

### Add Google Jobs (optional)

Google has no public jobs feed, so the app reads Google Jobs results through SerpApi.

1. Sign up at **serpapi.com** and copy your **API key** from the dashboard.
2. In Render, open **Environment Groups → ccc-shared → Edit**, add a variable named `SERPAPI_API_KEY` with the key as its value, and save. The web app and both cron jobs share this group, so this is the only place it is needed.
3. In the app, click **Refresh job feeds**. **Settings → Integrations → Google Jobs** shows how many roles were found.

The app searches once a day (six searches: enterprise and strategic AE, business development director, sales development manager and regional sales director in the Phoenix area, plus remote enterprise AE). Each result is matched to a company on your list, or the employer is added under "Found on Google Jobs". Staffing-agency posts are skipped. The employer's own apply link is used when Google has one. A role the employer's job board already lists keeps the employer's posting.

**While Workday is limiting the app.** Workday has answered the app's server with "too many requests" since mid-November, so its 18 companies are paused. During a pause the app searches Google Jobs for each paused Workday company by name instead (up to 3 companies per refresh, 9 a day, each about every 2 days, taking turns between account executive, sales director and business development searches). Only that company's sales roles that fit your location rules are saved, with the company's own Workday link when Google has it, and a role the app already has counts as the same job. Before searching, the app reads the SerpApi balance (free, not counted) and keeps enough for the daily searches until the plan renews. Settings shows the line **Workday companies via Google Jobs** while this is running. When Workday answers again, the Workday boards take over and these searches stop.

### Other hosts

The app is a standard Next.js app with a `DATABASE_URL`. Hosts with an HTTP scheduler (Vercel Cron, GitHub Actions, cron-job.org) can call `POST /api/cron/daily` with the header `Authorization: Bearer $CRON_SECRET`, in place of the cron service.

## Run locally

```
cp .env.example .env              # set DATABASE_URL and SESSION_SECRET
npm install
npx prisma migrate deploy
npm run db:seed
ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run user:create
npm run dev                       # http://localhost:3000
npm test                          # uses a separate ccc_test database (TEST_DATABASE_URL)
```

## Commands

| Command | What it does |
|---|---|
| `npm run job:daily` | Seed check, feed refresh, rescore and briefing (the scheduled job) |
| `npm run job:hourly` | Feed refresh, rescore, instant alerts and Outlook check (the hourly job) |
| `npm run job:ingest` | Feed refresh only |
| `npm run job:briefing` | Briefing only |
| `npm run db:seed` | Adds missing seed companies and fills only empty fields; never overwrites your edits |
| `npm run user:create` | Creates or resets a login (`ADMIN_ROLE` can be ADMIN, EDITOR or VIEWER) |

## Backups and restore

- **Render:** the paid Postgres plan keeps daily backups. Restore them from the database's **Recovery** tab.
- **In the app:** go to **Settings → Download full backup (JSON)** to get one file with all records and uploaded documents.
  - **Restore** with "Merge: add missing records" adds records that are missing.
  - **Restore** with "Replace everything" wipes the database and loads the file. It is admin-only.
  - CSV exports for applications, jobs, companies and contacts are on the same page.

## Connect Outlook

The app reads your Outlook inbox (and Junk folder) for email from companies you have an application with, and moves each application: a confirmation marks it Applied, a recruiter reply or interview request moves it to Recruiter contact or Interviewing, an offer to Offer, a rejection to Rejected. Each move shows under **Command Center → Inbox updates** with an Undo. Follow-ups you write from an application are saved to your Outlook **Drafts**; nothing is sent for you. Your alerts and the morning briefing are sent from your Outlook to you, so Resend is optional.

Microsoft only lets apps sign in once they are registered in a directory, so this is a one-time setup of about ten minutes.

1. **Get a free directory.** Sign up for a free Azure account at azure.microsoft.com/free with your Outlook address. Microsoft asks for a phone number and a card to verify you; registering an app is free and nothing in these steps is billed.
2. **Register the app.** In portal.azure.com (or entra.microsoft.com), search **App registrations** → **New registration**. You don't need to start the Azure free trial: the "Default Directory" your account comes with is enough.
   - Name: `Career Command Center`.
   - Supported account types: **Any Entra ID Tenant + Personal Microsoft accounts** (older screens call it "Accounts in any organizational directory and personal Microsoft accounts"). Not "Personal accounts only": the app signs in through Microsoft's shared `common` endpoint, which needs this choice.
   - Redirect URI: platform **Web**, address `https://<your app address>/api/mail/callback`, for example `https://ccc-web.onrender.com/api/mail/callback`. Use the address you open the app at. If you also use a custom domain, add a second redirect URI for it under **Authentication**.
3. **Copy the client ID.** On the app's **Overview**, copy **Application (client) ID**.
4. **Create a secret.** **Certificates & secrets → Client secrets → New client secret**, expiry 24 months. Copy the **Value** (not the Secret ID) right away; it is shown once.
5. **Permissions.** **API permissions → Add a permission → Microsoft Graph → Delegated**: add `Mail.ReadWrite`, `Mail.Send`, `User.Read` and `offline_access`. No admin consent is needed for a personal account.
6. **Add the values to Render.** On **ccc-web**, **ccc-daily** and **ccc-hourly** → **Environment**, add `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`. Save; the services redeploy.
7. **Connect.** In the app, open **Settings → Outlook → Connect Outlook**, sign in with your Outlook address and accept. The app reads the last three weeks right away, then checks every hour.

When the secret expires (step 4), create a new one, update both values in Render and click **Reconnect**. To remove the app's access, use **Disconnect** in Settings, and remove it at account.live.com/consent/Manage.

## Instant alerts

New roles scoring at or above **Settings → Alerts → Alert me for new jobs scoring at least** are emailed within the hour from 7 AM to 9 PM Arizona, one email per check. Roles found overnight are in the 6:00 AM briefing. Turn instant alerts off with the checkbox on the same card. Alerts go to the briefing and alert address in Settings, or to your connected Outlook address when that is blank.

## LinkedIn

LinkedIn does not offer an API for personal connections, messages or job applications. This app does not scrape LinkedIn or sign in as you. What it does instead:

- **Connections:** on LinkedIn, go to **Settings → Data privacy → Get a copy of your data → Connections**. Upload the `Connections.csv` file on **Network & Contacts**. Contacts are matched to companies by employer name.
- **Search links:** every company and job links out to the matching LinkedIn people and jobs search, which you open while signed in.
- **Outreach:** drafts are written in the app. You send them yourself on LinkedIn, then log the touch.

## How the data stays honest

- **Openings** come only from employers' public job boards: Greenhouse, Lever, Ashby, SmartRecruiters and Workday. Each one keeps a direct link to the posting, and its first-seen, last-verified and closed dates.
  - A job is closed only when a successful refresh no longer lists it. A failed refresh never closes anything; it raises an alert and shows on **Settings → Integrations**.
  - Companies with no supported public board show "not found" or "manual" in the Feed column, and their careers site is linked.
- **Company profiles** start out as AI-compiled summaries, labelled **AI assessment** and "not yet verified". No revenue, funding or valuation figures are seeded. You add figures with a source and mark them **Confirmed** or **Estimate**.
- **Compensation** is shown only when the posting publishes it, or when you enter it with a source and type.
- **Scores** are the app's own assessment. Your overrides are stored alongside the original score, which is never replaced.
