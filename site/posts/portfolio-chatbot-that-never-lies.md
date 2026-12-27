---
title: I built a portfolio chatbot that refuses to lie about my skills
description: My portfolio chatbot answers only from my real profile, admits what I have not shipped, and turns a chat into a brief. How it works, with no LLM.
date: 2026-12-04
series: ai
tags: chatbot, ai, portfolio, javascript, open source
draft: false
---

Ask a typical AI chatbot on a developer's portfolio "Do you know Go?" and it will happily say yes. It has no idea. It is a language model trained to be helpful, and "yes" sounds helpful.

That is a problem when the person asking is a recruiter or a client deciding whether to hire you. So the assistant on my portfolio does something different: it answers only from my real profile, it says plainly when I have not shipped something, and it never invents experience. It also has no API key, costs nothing per message and answers instantly.

The code is open source: [somesh-bot on GitHub](https://github.com/shuklasomesh/somesh-bot).

## The rule: three honest levels

Every skill on my profile sits at one of three levels, and the bot says the level out loud.

| Level | Meaning | What the bot says |
|---|---|---|
| Production | Shipped and running for real users | "yes, in production", plus the proof |
| Hands-on | Built with it, not run at scale | "yes, hands-on", plus the proof |
| Transferable | Not shipped yet | "not something he has shipped yet", plus what carries over |

Anything that is in none of these lists gets: "I do not see that on his profile, so I will not claim it."

So "Do you know Redis and Kubernetes?" gets "hands-on" for both, with where I used them. "Do you know Go?" gets an honest "not shipped yet", plus a note that backend fundamentals carry over from Java. "Do you know Haskell?" gets a polite refusal to claim it.

## Why no LLM

I build LLM features for a living, so this was a deliberate choice, not a lack of options.

- **Truth.** The whole point is that answers match my profile exactly. A rule engine over a dataset cannot hallucinate. A model can, however carefully you prompt it.
- **Cost and speed.** No API key, no rate limits, no bill if a page goes viral. Answers appear instantly.
- **Testability.** Every behaviour is a function of the input. I can write a test that a transferable skill is never described as shipped, and it either passes or fails.

The engine supports an optional endpoint if I ever want a model to phrase answers more naturally. The facts would still come from the same dataset.

## How a question is answered

The engine is one plain JavaScript function, `createSomeshBot(data)`, that returns `reply(text, state)`. The dataset has four parts: projects and services, skills with level, proof and aliases, transferable skills with a note, and contact details.

A question goes through a fixed order of checks:

1. **Am I in the middle of something?** If the visitor is filling in a hiring brief, the next answer goes to that flow.
2. **Is it a command?** `/projects`, `/skills`, `/gaps`, `/hire` and a few others.
3. **Is it a job description?** Long text, or phrases like "requirements" or "you will", gets matched against every skill and scored.
4. **Is it a follow-up?** "Tell me more" or "what was his role?" uses the last topic.
5. **Is it a known intent?** Availability, rates, location, contact, experience.
6. **Does it name a project?** Each project has aliases, so "embarko" finds Teamvow.
7. **Does it name a skill?** Matched with word boundaries, so "go" inside "good" does not count.
8. **Otherwise,** say it is not covered and give a way to reach me.

Skill matching is deliberately simple. Each alias becomes a regular expression that will not match inside another word:

```js
const aliasRe = a => new RegExp('(?<![a-z0-9])' + escRe(a) + '(?![a-z0-9])', 'i');
```

## Turning a chat into a brief

The most useful feature turned out to be the least clever one. Type "I want to hire you" and the bot asks four short questions: what you need built, when, the rough budget, and how to reach you. Then it writes a brief and gives two buttons, "open in my email app" and "copy".

Nothing is sent from the page. The visitor decides where it goes. A conversation that would have ended with "nice portfolio" ends with a message in my inbox that already has a scope and a budget.

## The tests that keep it honest

The repository has 17 tests. The important ones are not about features. They are about honesty:

```js
test('transferable skills are NOT claimed as shipped', () => {
  const r = ask('Do you know Golang?');
  assert.match(r.text, /not something he has shipped yet/i);
  assert.doesNotMatch(r.text, /yes, in production/);
});

test('unknown technology is declined instead of invented', () => {
  const r = ask('Do you know Haskell?');
  assert.match(r.text, /do not see Haskell on his profile/i);
});
```

There is also a test that user input cannot inject HTML into the answer, because the bot's replies are rendered as HTML.

## What I would tell anyone building one

- **Decide what the bot must never say,** and test for that first. A shop needs the same list, as in [a website chat that answers from your own notes](/blog/website-chat-that-answers-from-your-notes/).
- **Keep the data in one place.** My portfolio's job-description matcher and the bot read the same skill list, so they can never disagree.
- **Give the conversation somewhere to go.** A brief, a booking, an email. A chatbot that only answers questions is a toy.

If you want to use it for your own portfolio, replace the data file with your own profile and the rest works as is. The code and the dataset are on [GitHub](https://github.com/shuklasomesh/somesh-bot), and the live version is the assistant on [my portfolio](https://aicoworkerr.si).

## FAQ

### Does a portfolio chatbot need an LLM?

No. If the goal is to answer accurately about one person's skills and projects, a rule engine over a structured profile is more accurate, cheaper and easier to test than a model.

### How do you stop a chatbot from claiming skills you do not have?

Store every skill with an explicit level, keep a separate list of skills you have not shipped, and refuse anything that is in neither list. Then write tests that fail if a not-shipped skill is ever described as shipped.
