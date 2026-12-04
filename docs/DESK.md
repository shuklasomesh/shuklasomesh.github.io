# Desk: my private link-triage tool

Desk lives at **https://aicoworkerr.si/desk/**. It is not linked from the portfolio, it is `noindex`, and robots.txt blocks it.

You paste or share anything into it: a job link, a LinkedIn post, an Instagram reel, a WhatsApp forward, a GitHub repo, or a plain thought. Desk works out what it is, files it, and gives one next action plus a short checklist.

| View | What lands there |
|---|---|
| Today | Anything due today or overdue, plus everything marked priority 1 |
| Inbox | Everything new. **Keep** accepts the triage. You can also change the type, or archive it. |
| Jobs | A board: Saved, Applied, Interview, Offer, Closed. Drag cards between columns or use the select. Moving a card to Applied logs the date and sets a follow-up 5 days out. |
| Learn | Reels, videos, articles and tools |
| Ideas | Ideas and notes |
| Decisions & views | What I decided and why, what would change my mind, and a date to check whether it was right |
| All | Everything, with search |

One message with three links becomes three items. Each link is judged by its own line.

## It works in two modes

### 1. Local (no setup)
Open `/desk/` and set a passcode. Items stay in this browser's storage.

- The passcode keeps casual eyes out. It is **not** real security, because anyone with the device and the browser's dev tools can read local storage.
- Use **Export** to back up, and **Settings → Import JSON** to restore.
- Triage uses the rule engine in `site/static/desk/triage.js`, which is covered by tests in `test/desk-triage.test.mjs`.

### 2. Your own server (Node + SQLite, no third-party service)
This mode gives you a real account, the same data on phone and laptop, and the optional Claude triage agent. The server is `desk-server/server.mjs`: plain Node and its built-in SQLite database, with no npm packages unless you switch the AI agent on.

**Try it on your laptop (Node 22.13 or newer):**

```powershell
npm run desk
```

Then open http://localhost:8787/desk/. The page detects its own server and shows the sign-in screen. The first account you create is the only one; sign-ups close after it.

**What it does**
- **Accounts:** email and password. Passwords are hashed with scrypt, and signing in gives a signed token that lasts 30 days.
- **Database:** one file, `desk-server/data/desk.db`, which git ignores. To back it up, copy the file.
- **Privacy:** each account sees only its own items. The tests check this.
- **Safety:** login is rate limited and request sizes are capped. Only the sites in `DESK_ORIGINS` can call it from a browser.
- **Moving from local mode:** the first time you sign in to a server, the items saved in that browser are copied up to it.

**Put it online so your phone can reach it.** Any always-on host that runs Node works: an Oracle Cloud free VM, any VPS with Nginx, or Railway, Render or Fly.io with a persistent disk. The database must live on a persistent disk.
1. Deploy this repo and start the server with `node desk-server/server.mjs`.
   - Set `DESK_DATA` to a folder on the persistent disk.
   - Set `TRUST_PROXY=1` if it runs behind a proxy.
   - Serve it over HTTPS (for example with Nginx and Let's Encrypt).
2. On https://aicoworkerr.si/desk/, open **Settings** and enter the server address, for example `https://desk.yourdomain.com`. Save, then sign in.

**Claude agent (optional)**
```powershell
cd desk-server
npm install
```
Start the server with `ANTHROPIC_API_KEY` set; get a key from console.anthropic.com. For each link, the agent reads the page and writes a title, a one-line summary and the next action. For jobs, it also gives a fit score against my profile.
- The default model is `claude-opus-5-5` at low effort. To pay less per link, set `DESK_MODEL=claude-haiku-5-5`.
- It only fetches public pages, and refuses internal addresses even after redirects.
- It is limited to 60 calls an hour.
- If it is off or fails, the rule engine's answer stays.

**Tests:** `npm run test:server` runs 15 tests. The AI path is tested against a fake Claude API.

| Setting | Default | What it does |
|---|---|---|
| `PORT` | 8787 | Port the server listens on |
| `DESK_DATA` | `desk-server/data` | Folder for `desk.db` and `secret.key` |
| `DESK_ORIGINS` | `https://aicoworkerr.si,http://localhost:4321` | Sites allowed to call the API from a browser |
| `ALLOW_SIGNUP` | off | `true` lets more than one account register |
| `TRUST_PROXY` | off | `1` behind Nginx or a platform proxy |
| `ANTHROPIC_API_KEY` | none | Turns on the Claude agent |
| `DESK_MODEL` | `claude-opus-5-5` | Model the agent uses |

## Sharing links straight into Desk

- **Android (Chrome):** open `/desk/`, then menu → **Install app** / **Add to Home screen**. After that, "Desk" appears in the share sheet of Instagram, LinkedIn, WhatsApp, YouTube and Chrome.
- **Desktop:** Settings has a **+ Desk** bookmarklet. Drag it to the bookmarks bar, then click it on any job page.
- **iPhone:** Safari has no share target for web apps. Copy the link and paste it into Desk, or make a Shortcut that opens `https://aicoworkerr.si/desk/?url=<link>`.

## Files

```
site/static/desk/index.html          the app (sign-in, views, board, settings)
site/static/desk/triage.js           rule-based triage agent
site/static/desk/manifest.webmanifest  install + Android share target
site/static/desk/sw.js               offline shell
desk-server/server.mjs               the backend: accounts, SQLite, Claude agent
desk-server/test/server.test.mjs     backend tests (npm run test:server)
test/desk-triage.test.mjs            tests for the rule engine (npm test)
```
