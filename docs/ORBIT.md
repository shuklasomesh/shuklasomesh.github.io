# Orbit: my second brain, inside aicoworkerr.si

Orbit is part of the portfolio site, at **https://aicoworkerr.si/orbit/**. To open it, tap the small **orbit icon** (a ring with a dot) at the top-right of the site, next to the light/dark button. Three quick taps on the **ss_** logo also work on desktop. It is `noindex`, and robots.txt blocks it. The old `/desk/` address redirects here.

Paste or share anything into it: a reel, a job link, a LinkedIn post, a WhatsApp forward, or a thought. Orbit decides what it is, files it, and gives you one next action plus a short checklist.

| View | What lands there |
|---|---|
| Today | Anything due today or overdue, priority-1 items and today's reminders |
| Inbox | Everything new. **Keep** accepts the filing. You can also change its type, or archive it. |
| Jobs | A board with Saved, Applied, Interview, Offer and Closed. Each job has **Review & track**: log "I applied", "They replied", "Interview set" and so on. Each step sets the next action and a follow-up date. |
| Library | Reels, videos, articles and tools. Reels and YouTube videos play inside the card. |
| Ideas | Ideas and notes |
| Decisions & views | What I decided and why, what would change my mind, and a date to check whether I was right |
| Radar | Problems people post on Reddit, Hacker News, Stack Exchange (softwarerecs, webapps, superuser) and DEV that I could solve. Up to 60 posts per scan; each finding can become a blog draft (needs the server, see below) |
| Outreach | People who have the problem a product solves (LinkedIn, X, Reddit, forums). A helpful first message, then a recommendation, with a disclosure, only after they reply. You approve every message. See [OUTREACH.md](OUTREACH.md). |
| All | Everything, with search |

Reminders: type "remind me tomorrow 9am to follow up with Acme". The exact time is set, and the reminder shows in Today. While Orbit is open, it also arrives as a notification.

### Do it: items become steps

Tools, tasks, jobs, leads, and reels or articles with real content get a **plan** automatically; any other card has a **Do it** button. A plan is a short checklist of steps you can act on at once:

- **Open**: a sign-up or product link. Orbit checks each link first; a dead one is replaced with a search.
- **Copy**: ready text, such as a profile bio, a DM or an application answer.
- **Email draft**: goes to Gmail as a draft (if connected), or opens your mail app. Orbit never sends email itself.
- **Remind** and **to-do** steps.

Orbit cannot create accounts or sign in for you. It does the reading and writing so that each sign-up takes a minute.

### Gmail

Menu → **Your accounts** → Gmail → **Connect** → choose the account → **Allow**. That is all a user ever does.

- Users are asked for one Gmail permission: sending (`gmail.send`). Emails their team writes have a **Send it** button, one press per email. The app cannot read their mail.
- The owner's own account is also asked for reading and drafts. There, emails you **star** or label **orbit** come in every 10 minutes, and written emails go into **Drafts**.
- Without Gmail, every written email has **Open as email**, which opens the person's own mail app.
- **Forward an email**: every user has a private address (`todo+…@in.aicoworkerr.si`). What they forward to it becomes a task. It appears once `ORBIT_MAIL_DOMAIN` is set.
- Disconnecting removes the access at Google too.

### Opening a platform for everybody (owner, once each)

Google, GitHub, Discord and the others want every app registered once by the person who makes it. Menu → **Your accounts** → **Only you see this** lists what is open and has an **Open it** button for each. Users never see the steps, only what is ready.

- **GitHub**: one press. GitHub makes the app itself.
- **Gmail**: about ten minutes at Google, then its check. Redirect address: `https://api.aicoworkerr.si/api/google/callback`. Google also wants the [privacy](https://aicoworkerr.si/privacy/) and [terms](https://aicoworkerr.si/terms/) pages, the domain confirmed in Search Console, and a short video. Until it says yes, people see a warning and only 100 can connect.
- **Forward an email**: Email Routing for `in.aicoworkerr.si` in Cloudflare with subaddressing on, one rule from `todo@in.aicoworkerr.si` to the Worker `orbit`, then `ORBIT_MAIL_DOMAIN` in `wrangler.toml`.
- `ORBIT_GOOGLE_CHECKED=1` hides the note about Google's warning. Set `ORBIT_GOOGLE_READ=1` only after Google allowed reading for everybody; that needs a yearly security check.

### Deleting an account

Settings → **Delete my account**. It ends the connections and removes everything of that person. The owner's account cannot be deleted there.

### Saving from your phone without opening Orbit

Menu → **Phone shortcuts** gives you an address and your key, with the steps:

- **Save to Orbit** in the iPhone share sheet: share a reel and it is saved in the background. You stay in Instagram.
- **Orbit note** for Siri: say "Hey Siri, Orbit note", then speak in Hindi or English.
- Put **Orbit note** on **Back Tap** (Settings → Accessibility → Touch) or the **Action button**.
- Inside Orbit, **hold the + button** to record a voice note, and let go to save it. Slide up to cancel.
- Android and desktop: long-press the installed Orbit icon for **New note**, **Ask**, **Jobs** and **Voice note**. iPhone does not offer these for web apps, which is why the Shortcuts exist.

The key can only save into Orbit. **New key** stops the old key everywhere.

### Autopilot and notifications

Menu → **Autopilot and notifications**. Turn on notifications once on each device. On iPhone, this works when Orbit is opened from the Home Screen.

- **Reminders** arrive on time, even with Orbit closed.
- **Morning brief** at 9:00 (you choose the time): today's top 3, follow-ups, interviews and new radar finds.
- **Follow-ups:** when an application or DM has had no reply for 5 days, Orbit writes a short follow-up and puts it in Gmail Drafts (or on the card). It does this once for each application.
- **Radar on its own:** a scan twice a week.
- **A blog draft every week** from the best radar find. Publishing it waits for you, unless you switch on "Publish without asking me".

### Apply kit

Every job card has **Apply kit**. One tap gives you:

- the review against your resume;
- a tailored resume in your locked layout, as a PDF;
- the DM and cover note, each with a Copy button;
- what to send, and questions to expect.

Press **I applied**. Orbit tracks it from there and drafts the follow-up if there is no reply.

### Blog posts on your Writing page

Any card can become a post: **blog** on desktop, or ⋯ → **Write a blog post about this** on the phone. Radar finds have **Draft blog post**.

1. The editor opens with the draft. Edit it, or ask for a rewrite ("shorter, add a code sample").
2. Press **Publish to my site**. Orbit commits `site/posts/<slug>.md` to this repository, and the site rebuilds in about a minute.

Before committing, Orbit checks the post the same way the build does, and it never overwrites a post it did not write. Publishing again updates the same post.

**One-time setup:** create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) for this repository only, with **Contents: Read and write**. Then run `npx wrangler secret put GITHUB_TOKEN` in `orbit-server` and paste it.

Job review and tailoring use your master resume from the Resume page. Until you save one, Orbit uses the starter resume built into the backend.

## Signing in

Only **someshshukla263@gmail.com** can sign in. The first time, Orbit asks you to choose a password, which creates your one account. After that, sign in with the same email and password on any device, and your data is the same everywhere.

- Your password is never stored in this repository. The backend keeps only a keyed hash of it.
- Sign-in attempts are rate limited.

## iPhone and Android

- **iPhone:** open aicoworkerr.si/orbit/ in **Safari**, tap **Share**, then **Add to Home Screen**. Orbit then opens full-screen like an app.
  - iOS does not let web apps appear in the share sheet. To send links from Instagram or LinkedIn, make a Shortcut instead:
    1. In the Shortcuts app, create a new shortcut and turn on **Show in Share Sheet**.
    2. Add **Open URLs**.
    3. Set it to `https://aicoworkerr.si/orbit/?url=` followed by **Shortcut Input**.
- **Android (Chrome):** menu, then **Install app**. Orbit then appears in the share sheet of every app.
- **Desktop:** Settings has a **+ Orbit** bookmarklet.

## The backend: Cloudflare (live)

The app is served from aicoworkerr.si (GitHub Pages). Its backend is a Cloudflare Worker at **https://api.aicoworkerr.si** (also reachable at `orbit.orbit-server.workers.dev`), and the app finds it through `site/static/orbit/config.json`. Everything lives in `orbit-server/`:

| Part | What it does |
|---|---|
| `worker.mjs` | The API: sign-in, items, search, Ask, resume, radar, Telegram webhook |
| D1 database `orbit` | Your data, in SQLite, with full-text search |
| Workflow `orbit-enrich` | The slow work, one durable step at a time: read the link, transcribe the reel, the AI files it, the AI reviews the job |
| Cron every 5 minutes | Sends reminders over Telegram |

### Turning on the AI (one key: Gemini)

All the AI runs on your Gemini key (free, from aistudio.google.com). Run this in a terminal inside `orbit-server`. It asks you to paste the key, and the key goes straight to Cloudflare.

```powershell
npx wrangler secret put GEMINI_API_KEY
```

- **Gemini Flash** (the newest one, picked automatically) files links and reels, answers Ask, scans the radar, and turns reels and voice notes into text.
- **Gemini Pro** writes job reviews, tailored resumes and blog drafts. If your key has no Pro access or runs out of Pro quota, the same request finishes on Flash.
- Claude is optional: if `ANTHROPIC_API_KEY` is ever set, Claude does the thinking and Gemini keeps video and voice.
- **Optional:**
  - Telegram (capture from your phone, plus reminders): set `TELEGRAM_BOT_TOKEN` (from @BotFather) and `TELEGRAM_OWNER_ID`, then press **Connect Telegram** in Settings.
  - Reddit for the radar: set `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`.

Without the keys, sign-in, sync, search, the jobs board, reminders in the app and the resume page all still work.

### Updating the backend

```powershell
cd orbit-server
npx wrangler deploy
```

- Cloudflare's free plan gives each request 10 ms of CPU. Orbit is built to stay inside that. If heavy steps start failing, the fix is Cloudflare's Workers Paid plan ($5/month).
- The Node version (`npm run orbit`, http://localhost:8787/orbit/) still works for running everything on a laptop.
- Tests need no keys:
  - `npm test` runs the rules engine.
  - `npm run test:server` runs the Node server tests.
  - `npm run test:worker` runs the Cloudflare Worker under Node, against a D1 stand-in.

## Files

```
site/static/orbit/index.html, app.js, orbit.css   the app
site/static/orbit/triage.js                       the rules that file things without AI
site/static/orbit/resume.html                     the locked resume template and editor
site/static/orbit/manifest.webmanifest, sw.js     install on phones, offline shell
orbit-server/worker.mjs, wrangler.toml, migrations/  the live backend on Cloudflare
orbit-server/server.mjs                           the same backend for Node (laptop)
test/orbit-triage.test.mjs, orbit-server/test/    tests
```
