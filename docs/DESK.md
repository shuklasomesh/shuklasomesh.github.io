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

### 2. Synced and AI (Supabase + Claude)
This mode gives you a real account, the same data on phone and laptop, and the Claude triage agent. The agent reads the page behind a link, then writes the title, a one-line summary, the next action, and, for jobs, a fit score against my profile.

**One-time setup (about 15 minutes):**

1. Create a free project at [supabase.com](https://supabase.com). Its region can be Mumbai.
2. **SQL editor:** paste in `supabase/schema.sql` and run it. This creates the `desk_items` table with row-level security, so each user sees only their own rows.
3. **Authentication → Providers → Email:** keep it on. Optionally turn off "Confirm email" so the first sign-up logs straight in.
4. Open `https://aicoworkerr.si/desk/`, then **Sync settings**. Paste in:
   - the Project URL, `https://xxxx.supabase.co`
   - the **anon public** key, from Project Settings → API. Never paste the service_role key.
5. Create your account on the Desk sign-in screen.
6. **Authentication → Sign In / Providers:** turn off **Allow new users to sign up**. Desk then has exactly one account: yours.
7. **Claude agent (optional):**
   ```powershell
   npm i -g supabase
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set ANTHROPIC_API_KEY=<key from console.anthropic.com> DESK_OWNER_EMAIL=<your login email>
   supabase functions deploy triage
   ```
   Then tick **Use the Claude triage agent** in Desk's Settings.

   - The function is in `supabase/functions/triage/index.ts`. It uses the official Anthropic TypeScript SDK with structured JSON output.
   - The default model is `claude-opus-5-5` at low effort. To pay less per link, set `DESK_MODEL=claude-haiku-5-5`.
   - `DESK_OWNER_EMAIL` stops anyone else's account from spending your API credits.
   - The function only fetches public http(s) pages, never internal addresses.
   - If the agent fails or is off, the rule engine's answer stays. Nothing is lost.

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
supabase/schema.sql                  table + row-level security
supabase/functions/triage/index.ts   Claude triage agent (Edge Function)
test/desk-triage.test.mjs            tests for the rule engine (npm test)
```
