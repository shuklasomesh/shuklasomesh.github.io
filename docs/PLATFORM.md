# The platform plan: one account, a few coworkers

aicoworkerr.si is one platform: one login, one resume and profile, one place where anything that leaves waits for you. Each feature is a **coworker** with one job, an on/off switch, and a plain-words log of what it did (`GET /api/activity`, the Coworkers sheet in the app). The job coworker is called **Orbit** and it leads the home page, because it is the painkiller.

## Coworkers

| Coworker | For | What it does on its own | Where in the app |
|---|---|---|---|
| **Orbit** (jobs) | job seekers | 7 am: reads company career pages (Greenhouse, Lever, Ashby, SmartRecruiters), keeps roles that fit your roles, places and level, scores each with an explained ATS check, notifies "N new jobs you fit". Save makes a job card; apply kit, form answers, follow-ups, interview prep. Never applies. | Jobs tab: "New roles for you" above the board |
| **Radar** | freelancers and products | Two modes. *For my skills*: posts where someone needs what you do, reply + blog draft. *For my product* (was Outreach): people with the problem your product solves, help-first messages, email only on Send. | Radar tab, mode switch at the top |
| **Inbox** | everyone | Morning brief, reminders, starred Gmail to tasks, reply drafts, follow-up drafts for quiet applications | Today, Inbox |
| **Writer** | everyone with a page | One blog draft a week from what Radar found; you publish | Radar cards, Publish |

Also on the account: the **workspace** (save links, reels, voice notes; Library, Ideas, Decisions, Ask, plans, Idea Studio) and **your page** (`<name>.aicoworkerr.si`, from the resume).

Rules for the ATS check (`orbit-server/ats.mjs`): rule-based, every point shown, soft skills never listed as missing, a post whose must-haves it cannot read gets half marks and low confidence, a missing skill is named but never added for the person. Remote roles locked to another country are left out (`placeOk` in `jobs.mjs`), duplicate postings are shown once, and titles of a different specialty (support, security, solutions, SRE, data...) count half unless the person's roles include that word.

Later: bring-your-own agent (Hermes/OpenClaw send events by webhook and show on a page and feed), a request-an-agent service, a marketplace once there are 30 to 50 real "Open to work" pages. Platform name: still open; the domain says aicoworkerr.si.

The landing page lists only features that work in Orbit today. Telegram capture exists in code but is not switched on live, so the page does not mention it.

## The addresses

| Address | What it is |
|---|---|
| `aicoworkerr.si/` | the home page, led by Orbit the job coworker (`src/landing.template.html`) |
| `aicoworkerr.si/orbit/` | the Orbit app |
| `aicoworkerr.si/somesh/` | Somesh's hand-made portfolio, moved from `/` |
| `somesh.aicoworkerr.si` | the same portfolio at a personal address (after the DNS step below) |
| `<name>.aicoworkerr.si` | anyone's page |
| `aicoworkerr.si/blog/` | the writing, unchanged addresses |

Old links still work: `aicoworkerr.si/#work`, `#contact`, `#match` and the other portfolio sections forward to `/somesh/` with the same section.

The domain name does not match the brand. `aicoworkerr.si` stays for now (pages and links already use it); an Orbit domain can come later, and the Worker reads the page domain from `ORBIT_PAGE_DOMAIN`, so moving pages is a setting plus DNS.

## Why subdomains, not paths, for people

- `riya.aicoworkerr.si` reads as Riya's own site; `aicoworkerr.si/riya` reads as a page inside ours.
- Every published page links back ("Made with Orbit. Make your own page, free."), so each page brings the next user.
- The single-r name `aicoworker.si` is registered by someone else, so the product stays on `aicoworkerr.si`.

## Pages: rules

- Built from the master resume in Orbit. Change the resume and the page follows.
- Nothing is public until **Published** is ticked. Unticking takes it down at once.
- **Price: ₹100, once** (`ORBIT_PAGE_PRICE`, in rupees; `0` makes pages free). The owner account never pays. Editing is free after that. If someone ticks Published before paying, the changes and the name are saved and the API answers 402.
- Extras: a photo (https link) and up to 6 "Selected work" items (title, link, one line, picture), shown above Experience. With **Open to work** the page also says which roles they want (from Jobs → What I want).
- **Linked to applications:** on a job card, **Form answers** gives a link like `<name>.aicoworkerr.si/?via=abc123` for that one application. When a person (not a link-preview bot) opens it, the card shows "Your page was opened N times from this application" (one count per 30 minutes per card). The published page is also filled in as the "Portfolio" answer on job forms.
- Visits are counted per day (last 60 days kept); My page shows the last 30 days. No cookies, no IPs stored.
- Phone numbers in the resume are never shown. Email only with **Show my email**, and only the address typed there.
- Names: 3 to 30 letters, numbers or dashes; one person per name; names like `www`, `api`, `app`, `orbit`, `admin`, `blog`, `mail` are kept for the site.
- Every value is escaped; the page sends a strict Content-Security-Policy (no scripts at all).
- Before the DNS step, a page is reachable at `https://orbit.orbit-server.workers.dev/p/<name>` (marked noindex). The canonical address is always `https://<name>.aicoworkerr.si/`.

## Turning on `*.aicoworkerr.si` (one-time, needs the domain owner)

The domain's DNS is at Hostinger today (`dns-parking.com`). GitHub Pages cannot serve many subdomains, so the subdomains go to the Orbit Worker on Cloudflare, and the main site stays on GitHub Pages.

1. **Cloudflare → Add a site → `aicoworkerr.si` → Free plan.** Cloudflare copies the current records. Check that these exist, all **DNS only** (grey cloud):
   - `A @ 185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (GitHub Pages)
   - `CNAME www shuklasomesh.github.io`
   - any mail records you have
2. **Hostinger → Domains → aicoworkerr.si → Nameservers → "Change nameservers"** to the two Cloudflare gives you. Wait until Cloudflare says the site is active (minutes to a few hours).
3. **Cloudflare → DNS → Add record:** `AAAA`, name `*`, value `100::`, **Proxied** (orange cloud).
4. **Cloudflare → Workers & Pages → orbit → Settings → Domains & Routes → Add → Route:** `*.aicoworkerr.si/*`, zone `aicoworkerr.si`.
5. In `orbit-server/wrangler.toml` under `[vars]` add:
   ```toml
   ORBIT_PAGES_LIVE = "1"
   ORBIT_PAGE_PROXY = "somesh=https://aicoworkerr.si/somesh/"
   ```
   then `npx wrangler deploy`. `ORBIT_PAGES_LIVE` makes Orbit link to the real address; `ORBIT_PAGE_PROXY` makes `somesh.aicoworkerr.si` show the hand-made portfolio (other paths, like `/img/...` and `/blog/...`, come from the main site).
6. Check: `https://somesh.aicoworkerr.si/` shows the portfolio; a published test page shows at `https://<name>.aicoworkerr.si/`; `https://aicoworkerr.si/` is still the landing page.

GitHub Pages keeps the apex and `www`; the Worker only sees subdomains. HTTPS for `*.aicoworkerr.si` comes from Cloudflare's free Universal SSL, which covers one level of wildcard.

## Taking ₹100 (Razorpay, one-time setup by the owner)

1. Make a Razorpay account (razorpay.com) and finish KYC. Razorpay asks for a website with **Terms, Privacy, Refunds and Contact pages**; these are not on aicoworkerr.si yet and must be added before activation.
2. Settings → Payment capture → **Automatic** (so payments are not left "authorized").
3. Settings → API keys → generate. Start with **Test mode** keys (`rzp_test_...`).
4. In `orbit-server/`:
   ```
   npx wrangler secret put RAZORPAY_KEY_ID
   npx wrangler secret put RAZORPAY_KEY_SECRET
   ```
   (`ORBIT_PAGE_PRICE` defaults to 100.) Then `npx wrangler deploy`.
5. Try it in test mode with Razorpay's test card or UPI `success@razorpay`, then switch to Live keys the same way.

How it works: the server makes the order (the amount never comes from the browser), Razorpay Checkout opens in the app, and the server checks the payment signature (HMAC-SHA256 of `order_id|payment_id` with the secret). If the tab closes after paying, the next time My page opens the server asks Razorpay about the order and unlocks the page. Without keys, publishing says payments are not switched on; nothing breaks.

## Build order

1. **(built)** Landing at `/`, portfolio at `/somesh/`, old section links forwarded, sitemap and llms.txt updated.
2. **(built)** Pages: `/api/page`, public pages by subdomain and `/p/<name>`, the My page sheet in Orbit, tests.
3. **(needs the owner)** The DNS step above, then `ORBIT_PAGES_LIVE` and `ORBIT_PAGE_PROXY`.
3a. **(built)** Coworkers: Orbit job feed (`jobs.mjs`, `ats.mjs`, migration `0002_jobs.sql`), Radar with skills/product modes, Coworkers sheet with switches and activity log (`/api/activity`). Before deploying: `npx wrangler d1 migrations apply <db> --remote`, then `npx wrangler deploy`.
4. **(built)** ₹100 to publish (Razorpay), photo and Selected work, per-application page links with "opened" notes on job cards, visit counts, page as the portfolio answer. Next, once people use it: a custom domain for a page.
5. **Hire** (the marketplace), only when there are enough real pages to search: a public list of pages marked "Open to work", filtered by skill and city, each linking to the person's page and email. No bidding, payments or escrow at first; companies contact people directly.

## Why the marketplace waits

A two-sided marketplace with nobody on one side is an empty room, and an empty room puts both sides off. The pages come first: they are useful to one person on day one, and each one is a link back to Orbit. When around 30 to 50 people have published "Open to work" pages, the Hire list has something to show a company. Until then the home page does not mention it.

## API

| Method and path | What it does |
|---|---|
| `GET /api/page` | Your page settings, its address, whether you have a resume, whether subdomains are live |
| `PUT /api/page` | Save `{handle, published, open_to_work, show_email, email, bio, links[], theme, photo, work[]}`; 400 for a bad or kept name, 409 if someone has it, 402 if publishing is not paid yet (changes still saved) |
| `POST /api/page/order` | Makes a Razorpay order for the page price; `{paid:true}` if already paid; 503 without keys |
| `POST /api/page/pay` | `{razorpay_order_id, razorpay_payment_id, razorpay_signature}`; checks the signature and marks the page paid |
| `POST /api/page/link` | `{item_id}` of a job card → `{url}`, the page link for that one application (same link every time) |
| `GET /p/<name>` | The public page (any host, noindex) |
| `GET https://<name>.aicoworkerr.si/` | The public page at its real address |
