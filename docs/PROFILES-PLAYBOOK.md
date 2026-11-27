# Profiles playbook

How to set up each platform so they all point at this portfolio, and how to turn one article into posts everywhere.

When a profile exists, put its URL in `site/profiles.json` and push. The portfolio's **Find me online** section, the structured data (`sameAs`) and `llms.txt` all update on their own.

## Rules that apply everywhere

1. **One name, one photo, one bio.** Use "Somesh Shukla" and the same photo on every platform. Search engines and AI tools connect profiles that match.
2. **One handle.** Try `shuklasomesh` first (it is your GitHub handle), then `somesh-shukla`. Write down what you got in `profiles.json`.
3. **Every bio links to the portfolio**, and the portfolio links back (the `rel="me"` links already do this).
4. **Use tracking links** so you learn what works: `https://shuklasomesh.github.io/?ref=reddit`, `?ref=x`, `?ref=indiehackers`. Plausible or Umami (both privacy-friendly) can show the `ref` values.
5. **Only claim what the portfolio proves.** Every bio below uses facts from your resume and live sites.

## Bios (edit the voice, keep the facts)

**X (160 characters)**
> Backend + AI agents engineer. Java/Spring Boot, RAG, LangGraph. Built AcuNexa, founded ShikshaSync. Indore, open to freelance.

**Instagram (150 characters)**
> Backend and AI engineer building real products. Spring Boot, AI agents, RAG. Founder of ShikshaSync. Open for freelance. Link below.

**Reddit (profile bio)**
> Backend and AI engineer from Indore. I write about Spring Boot, payments and AI agents.

**Indie Hackers (about)**
> I build ShikshaSync, a school platform used by a government school in India (200+ students, free for government schools, WhatsApp-first). I also work as a backend engineer on a training marketplace and build AI agents. I'll share what I learn building in public.

**Upwork, Fiverr, Contra (overview)** Use the Upwork overview you already published as the base. Keep the project names and numbers identical across all three.

**dev.to, Hashnode** Use your portfolio bio and set the portfolio as your website.

## Platform notes

| Platform | What to do first | What to post | Watch out for |
|---|---|---|---|
| **Upwork** | Add portfolio items, set the rate, buy a Connects pack | Apply early to AI-agent and Spring Boot jobs | Bids cost Connects; skip jobs restricted to other regions |
| **Fiverr** | Two gigs: "Spring Boot REST API with payments" and "AI agent or RAG chatbot for your business", each with Basic / Standard / Premium packages | Gig videos from your demos | Fixed price needs a tight scope; list what is not included |
| **Contra** | Portfolio with the live-site screenshots | Case studies (problem, choice, result) | Commission-free, so link it from everywhere |
| **GitHub** | Pin photoalbum, aegis-fraud-detector, Task-Flow-PRO-APP, shikshasync, teamvow | Commit regularly; a green graph signals you are active | Never push client code or secrets |
| **dev.to / Hashnode** | Connect to the RSS feed or paste posts | Every blog post, with the portfolio URL as the **canonical URL** | Without a canonical URL you split your search ranking |
| **Stack Overflow** | Answer 5 questions in `spring-boot` and `spring-data-jpa` | Complete, tested answers | Low-effort answers get downvoted and hurt you |
| **LinkedIn** | Headline: "Backend and AI Engineer · Spring Boot · AI agents"; link the portfolio in Featured | One post per article, with one diagram | Connect with founders and engineering managers, not only recruiters |
| **X** | Pin a thread about ShikshaSync | Short build-in-public notes, one diagram or screenshot each | Consistency beats volume: 3 posts a week |
| **Reddit** | Spend a week answering questions before posting your own links | Helpful answers in r/SpringBoot, r/java, r/LangChain, r/LocalLLaMA; read each subreddit's rules | Self-promotion rules are strict. Aim for about 9 helpful comments for each post of your own |
| **Indie Hackers** | Create a product page for ShikshaSync | Milestones and numbers (attendance synced, schools onboarded) | Share real numbers only |
| **Product Hunt** | Wait until Teamvow or ShikshaSync is ready for a launch day | A launch with a demo video | Launch once; prepare the first-comment text in advance |
| **Instagram** | Only if you will post regularly | Short demos and carousels of what you built | It rarely brings clients directly; treat it as proof you are real |

## One article, ten posts (repeat for every post)

1. Publish on the portfolio first (that is the canonical copy).
2. dev.to and Hashnode: paste the post, set the canonical URL to the portfolio.
3. LinkedIn: 150 words, one diagram, link in the first comment.
4. X: a 5-tweet thread, link in the last tweet.
5. Reddit: answer a real question that the post solves, then link it as "I wrote this up".
6. Indie Hackers: the product angle (what changed for users).
7. Upwork proposals: link the matching post when a job asks for the same thing.
8. Keep the `llms.txt` and sitemap up to date (the build does this for you).

## First week

- Day 1: Upwork rate, photo, portfolio items. GitHub bio and pins.
- Day 2: LinkedIn headline, Featured section and About.
- Day 3: Fiverr gigs (two) and Contra.
- Day 4: Buy a domain, set it in `site/config.json` (`url`), and add it to Google Search Console and Bing Webmaster Tools.
- Day 5: dev.to, Hashnode, X and Indie Hackers profiles. Fill `profiles.json`.
- Day 6: Publish the first article (flip `draft: false`), cross-post it.
- Day 7: Reddit: answer questions only. No links.
