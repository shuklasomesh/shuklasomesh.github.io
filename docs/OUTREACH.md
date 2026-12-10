# Orbit Outreach: find the people a product helps, start a real conversation, then recommend it

Outreach is a tab in Orbit. You give it a product (for example MSG91). It finds people who describe a problem that the product solves, on LinkedIn, X, Reddit, Hacker News, forums and GitHub. It then writes a first message that only helps. A second message, which recommends the product, comes only after they reply.

You approve every message. Orbit never posts a comment or sends a DM by itself. It sends an email only when you press **Send** on that email.

## The flow

| Stage | What happens | Who acts |
|---|---|---|
| **Found** | Orbit found a post where someone describes the problem. The card shows their pain in one line, why the product fits, and a fit score from 1 to 3. | Orbit |
| **Start the conversation** | Choose comment, DM or email. Orbit reads the post and writes a short first message. It answers the person's problem or asks a real question. It does not name the product and has no link. | You check it, then post or send it |
| **Contacted** | Logged once you post or send it. If they do not reply, a follow-up draft is ready after 5 days (one only). | You |
| **Replied** | Their reply is saved. For an email, Orbit notices the reply in Gmail on its own. For a comment or DM, paste the reply in. Orbit then writes the recommendation. | Orbit drafts, you send |
| **Recommended** | The second message answers what they said, then suggests the product. It says plainly that you work on it, and has one link. | You |
| **Won / Not interested** | Close the lead. "Not interested" adds them to the do-not-contact list, so Orbit never writes to them again. | You |

## Why each message is written this way

- **The first message only helps.** People reply to someone who understood their problem. A pitch in the first line gets ignored or reported, and it gets accounts limited on LinkedIn and Reddit.
- **The recommendation says who you are.** "Full disclosure, I work on MSG91" is in every recommendation. Reddit and Hacker News ban hidden self-promotion. India's advertising code (ASCI) and the FTC also expect the link to be disclosed. A disclosed, useful suggestion still reads as a normal conversation.
- **Every cold email has a one-line opt-out.** For example: "If this isn't useful, just say so and I won't write again." A reply like that puts the address on the do-not-contact list.
- **Orbit sends no comment or DM itself.** LinkedIn and X do not allow automated messaging. Orbit copies the text and opens the post or profile. You paste it and send it. That takes about ten seconds and keeps the account safe.

## Setting it up

1. **Outreach → Set up.** Enter the product's website and press **Read it**. Orbit fills in what it solves, who it is for, and the words people use when they have that problem. Then add:
   - your name and role ("Somesh, product team at MSG91");
   - the disclosure line;
   - the email signature;
   - the most cold emails Orbit may send in a day (default 20, at most 50).
2. **Gmail** (only for email): Connections → Gmail → Connect. Sending needs Gmail's **send** permission. If Gmail was connected before this feature, connect it again once. Without that permission, emails still go to Gmail Drafts.
3. **Find people.** Each search reads public posts through Google search, with the product's phrases, on LinkedIn, X, Reddit and forums. Up to 15 people per search.
4. **Add a post yourself.** Paste a LinkedIn post, a tweet or any thread link, plus an email address if you have one. Orbit reads the post and makes it a lead.

## Limits Orbit keeps

| Limit | Default |
|---|---|
| Cold emails per day (rolling 24 hours) | 20, can be set from 1 to 50 |
| First emails to the same address | 1. It is never sent twice. |
| Follow-ups per lead | 1, after 5 days without a reply |
| Do-not-contact list | Checked before every draft and every send |
| Searches per hour | 6 |

## What Orbit does not do (and why)

- **No automatic comments or DMs** on LinkedIn or X. It is against their rules, and accounts get restricted.
- **No email finder.** Orbit uses an email only when it is public in the post, or when you type it in. A paid finder such as Hunter or Apollo could be added later, and that needs an API key.
- **No scraping behind a login.** Orbit reads only public pages and Google results.

## Plan, in build order

1. **Outreach profile:** product, website, offering, audience, phrases, sender, disclosure, signature, daily cap. It can be filled from the website. *(built)*
2. **Find people:** Google search through Gemini for LinkedIn, X, Reddit and forum posts. Only addresses Google actually returned are kept. The AI judges fit, writes the pain and the reason, and picks up a public email if there is one. *(built)*
3. **Add a post by link,** and **make a lead from a radar find**. *(built)*
4. **Drafts in two steps:** open, then recommend, plus one follow-up, for comment, DM and email. Each draft reads the post first. *(built)*
5. **Send:** copy and open for comments and DMs, Gmail Drafts or Send for email. Checked against the daily cap, the once-per-address rule and the do-not-contact list. *(built)*
6. **Replies:** Gmail threads are checked every 10 minutes. A reply moves the lead to Replied, the recommendation is drafted, and a notification arrives. *(built)*
7. **Outreach tab:** stage chips, lead cards and the message sheet. *(built)*
8. **Later:** an email finder (Hunter or Apollo key), a team workspace (several sellers sharing one product and one do-not-contact list), reply-rate stats per channel, and A/B tests of first messages.

## API (signed in)

| Method and path | What it does |
|---|---|
| `GET /api/outreach/profile` · `PUT` | Read or save the outreach profile |
| `POST /api/outreach/profile/from-site` | `{ website }` → a filled-in profile |
| `POST /api/outreach/find` | Search for new leads |
| `POST /api/outreach/add` | `{ url, email?, name? }` → a lead from one post |
| `POST /api/items/:id/outreach` | Turn a radar find into a lead |
| `POST /api/items/:id/outreach/draft` | `{ step: open\|recommend\|followup, channel: comment\|dm\|email, their_reply? }` |
| `POST /api/items/:id/outreach/log` | `{ event: sent\|replied\|won\|not_interested, channel?, text? }` |
| `POST /api/items/:id/outreach/email` | `{ step, mode: draft\|send, to?, subject?, body? }` → Gmail |
| `GET /api/outreach/stats` | Counts by stage, and emails sent today against the cap |
