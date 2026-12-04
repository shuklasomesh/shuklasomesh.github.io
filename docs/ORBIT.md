# Orbit: my second brain, inside aicoworkerr.si

Orbit is part of the portfolio site, at **https://aicoworkerr.si/orbit/**. To open it, use the small **Sign in** button in the site footer. It is `noindex`, and robots.txt blocks it. The old `/desk/` address redirects here.

Paste or share anything into it: a reel, a job link, a LinkedIn post, a WhatsApp forward, or a thought. Orbit decides what it is, files it, and gives you one next action plus a short checklist.

| View | What lands there |
|---|---|
| Today | Anything due today or overdue, priority-1 items and today's reminders |
| Inbox | Everything new. **Keep** accepts the filing. You can also change its type, or archive it. |
| Jobs | A board with Saved, Applied, Interview, Offer and Closed. Each job has **Review & track**: log "I applied", "They replied", "Interview set" and so on. Each step sets the next action and a follow-up date. |
| Library | Reels, videos, articles and tools. Reels and YouTube videos play inside the card. |
| Ideas | Ideas and notes |
| Decisions & views | What I decided and why, what would change my mind, and a date to check whether I was right |
| Radar | Problems people post on Reddit and Hacker News that I could solve (needs the server, see below) |
| All | Everything, with search |

Reminders: type "remind me tomorrow 9am to follow up with Acme". The exact time is set, and the reminder shows in Today. While Orbit is open, it also arrives as a notification.

## On the site: no setup, nothing else deployed

- **Signing in:** the first visit on a device asks you to set a passcode, and later visits ask for it. Use the same one everywhere.
- **Where data lives:** saved items stay on that device. It is private but not synced. Move items between devices with **Export** and **Settings → Import JSON**.
- **What works without the server:**
  - Filing, reminders, the jobs board and tracking, decisions, search, and voice notes (typed out by Chrome's own speech recognition).
  - The **resume page** (Resume, top right). It holds the locked one-page template: edit it in place and download a PDF.

## iPhone and Android

- **iPhone:** open aicoworkerr.si/orbit/ in **Safari**, tap **Share**, then **Add to Home Screen**. Orbit then opens full-screen like an app.
  - iOS does not let web apps appear in the share sheet. To send links from Instagram or LinkedIn, make a Shortcut instead. In the Shortcuts app: new shortcut, turn on **Show in Share Sheet**, add **Open URLs**, and set it to `https://aicoworkerr.si/orbit/?url=` followed by **Shortcut Input**.
- **Android (Chrome):** menu, then **Install app**. Orbit then appears in the share sheet of every app.
- **Desktop:** Settings has a **+ Orbit** bookmarklet.

## The AI features need the Orbit server (optional)

GitHub Pages only serves files, so the parts that need a computer behind them run in `orbit-server/` (Node + SQLite). Nothing is deployed separately right now. To use these features, run the server and point Orbit's **Settings** at it.

| Feature | Needs |
|---|---|
| Sign-in with email and password, the same data on every device | the server |
| Reels and YouTube turned into searchable text (speech, on-screen lists, key points) | the server with `GEMINI_API_KEY` |
| Claude filing every link, **job reviews** against your resume (fit, what to submit, cover note, DM), **tailored resumes** that keep the layout and refuse invented facts, **Ask** ("have I saved anything about…") | the server with `ANTHROPIC_API_KEY` |
| Capturing from Telegram, plus reminders on your phone | the server with `TELEGRAM_BOT_TOKEN` and `TELEGRAM_OWNER_ID` |
| Radar (Reddit and Hacker News) to blog drafts | the server with `ANTHROPIC_API_KEY` (Reddit works better with `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`) |

To run it on a laptop (Node 22.13+):

```powershell
cd orbit-server
npm install
cd ..
npm run orbit
```

Then open http://localhost:8787/orbit/. The first account you create is the only one.

- The default model is `claude-opus-5-5`. Set `ORBIT_MODEL=claude-haiku-5-5` to pay much less per link.
- Tests run without any keys: `npm test` (rules engine) and `npm run test:server` (server, against fake AI services).

## Files

```
site/static/orbit/index.html, app.js, orbit.css   the app
site/static/orbit/triage.js                       the rules that file things without AI
site/static/orbit/resume.html                     the locked resume template and editor
site/static/orbit/manifest.webmanifest, sw.js     install on phones, offline shell
orbit-server/                                     the optional server (accounts, SQLite, AI, Telegram, radar)
test/orbit-triage.test.mjs, orbit-server/test/    tests
```
