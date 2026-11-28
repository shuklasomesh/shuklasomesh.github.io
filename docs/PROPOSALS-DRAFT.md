# Proposal drafts and outreach templates

Nothing here has been sent. Upwork jobs change fast: **re-open the posting and re-read it before you send**, and change the draft to answer exactly what it asks.

## 1. Ready to send: "AI Image Recognition and Inventory Agent"

[Job on Upwork](https://www.upwork.com/jobs/~022126614404754199421). $50 fixed, **14 Connects**, client in France with $5.5k spent, 8 reviews all 5 stars, no hires yet on this posting, 20 to 50 proposals at the time of search. The posting asks you to **start the proposal with the word "Apple" on its own line** and to confirm scope fits $50 and give a turnaround. Do exactly that.

> Apple
>
> Hi Mohammad,
>
> Yes, the scope fits $50. One FastAPI app, `POST /analyze` accepting a JPEG or PNG, one OpenRouter vision call (model ID and key from your environment variable), and a JSON response `{ "objects": [ { "name": "chair" } ] }`. Swagger UI and the OpenAPI schema come with FastAPI, plus `requirements.txt` and step-by-step setup instructions.
>
> Turnaround: within 24 hours of the milestone being funded.
>
> Included at no extra cost: file type and size validation, clear error messages when the model call fails or returns something unparsable, and a small mocked test so you can see it pass without spending tokens.
>
> I build LLM-backed APIs for real products (a school platform that uses Gemini daily, and an app with five tool-calling agents), so structured output from a vision model is familiar ground. One question: should each object also carry a count or confidence, or names only for this milestone?
>
> Somesh

Why it fits: tiny, fully specified, finishable in an afternoon, and a 5-star first review is worth far more than $50. Do **not** promise anything beyond the posted scope.

## 2. Skip these (found in the same search)

| Job | Why skip |
|---|---|
| Fractional CTO with agentic AI ($50 to $100/hr) | 50+ proposals, "architecture level", will go to senior profiles |
| Claude-built app review, law firm | 50+ proposals, asks for an expert reviewer, not a good first job |
| Senior Product Engineer, AI voice receptionist ($1,500) | 50+ proposals, expert level, 3 to 6 months |
| Fractional Business Operations Manager ($5 to $7/hr) | Not your work, and underpaid |
| "AI workflow developer with a Top Rated badge" | You do not have the badge. Do not apply claiming it |
| QSR ordering and POS integration (Sydney) | 20 to 50 proposals, "senior full-stack, small team", POS integrations you have not shipped |

## 3. Templates by job type

Replace every `[...]`. Keep each under 150 words.

### n8n or automation job

> Hi [name],
>
> [One line restating their workflow, e.g. "New booking arrives, gets enriched, lands in the CRM, and the guest gets a confirmation."] I can build that in n8n with proper error handling, so a failed step alerts you instead of silently dropping data.
>
> I built Automation Galaxy (a live n8n studio with a recruitment engine, plus Gemini-powered voice and AI steps) and I wire APIs and webhooks for production apps daily.
>
> Price and time: [fixed $X / N days], including a short Loom or doc on how it works and how to change it.
>
> Quick question: [which tools/API access do they already have?]
>
> Somesh

### AI agent or RAG job

> Hi [name],
>
> [Restate the agent's job in one line.] I'd start with the narrowest useful version: [one data source, one channel], with the agent calling real tools and a few test questions you can see pass before we widen it.
>
> Relevant: Teamvow runs a crew of five AI agents that verify work and chase blockers; ShikshaSync uses Gemini inside a live school system; Photoalbum (open source) has retrieval and evals.
>
> Suggested first step: a [1 to 2 day] prototype for [$X] so you judge the output before committing to the full build.
>
> What data will the agent answer from, and how will you know an answer is wrong?
>
> Somesh

### Spring Boot / payments job

> Hi [name],
>
> Reading your post: the risky part is [payments retrying / double bookings / permissions]. I handle that with [idempotent webhook processing keyed on the provider's event ID / row locks / role checks], and I test it, not just write it.
>
> AcuNexa (live): Razorpay with server-side pricing, signature verification, idempotent webhooks, 671 automated tests. Spring Boot 3, JPA, PostgreSQL, Docker, AWS.
>
> I can start with [a review of your current flow / the one endpoint] and tell you exactly what I would change.
>
> Which gateway and which failure are you seeing today?
>
> Somesh

### Reply when a client invites you

> Thanks for the invite, [name]. Happy to help. To give you a firm price: [2 specific questions]. If it helps, I can send a one-page plan within [a few hours]. I'm on IST (UTC+5:30), reachable 9 am to 11 pm, and can take calls at [two concrete slots].

## 4. Cold outreach (LinkedIn or email), 8 a day, personalised

Only message people who posted about a problem you solve or who run a small team that clearly needs it. Say what you noticed.

> Hi [name], I saw [specific post or product detail]. I build [one thing: AI agents / n8n automations / Spring Boot backends] and recently shipped [one proof line]. If [problem they mentioned] is still open, I can do a one-day prototype so you can judge the result. No pitch deck, just a working demo. Worth a quick chat?

Follow up once after 4 days, with something useful (a short tip or a relevant link), then stop.

## 5. After you win

1. Reply within the hour, restate the scope in three bullets, and ask for what you need (access, sample data, examples).
2. Ship a visible first result in 24 hours.
3. Deliver early, document it, and ask for the review the day it ships: "If it all works for you, a review on Upwork helps a new freelancer a lot."
4. Offer the logical next step (monitoring, a second workflow, a retainer).
