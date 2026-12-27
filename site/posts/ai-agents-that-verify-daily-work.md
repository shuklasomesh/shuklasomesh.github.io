---
title: An AI reviewer needs something real to check
description: How Teamvow's five AI agents turn a spoken daily update into a report, then check it against real commits, tasks and meetings before anyone trusts it.
date: 2026-12-03
series: ai
for: both
tags: ai agents, llm, tool calling, slack, multi-agent
draft: false
---

The easiest AI feature to build is a summariser. Feed it a team member's update, get back a tidy report. The problem is that it will summarise anything, including work that never happened. An AI that only reads what it is told will agree with whatever it is told.

Teamvow, a work-visibility app I designed and built, takes a different approach. It runs a small crew of agents, and one of them exists only to check the others against something real.

## The crew

Teamvow runs five agents, each with one job:

- **Polaris** is the chief of staff. It keeps the picture of who is working on what.
- **Scribe** turns a spoken daily update into a written report.
- **Scout** checks each report against real commits, tasks and meetings.
- **Nudge** follows up on blockers so a manager does not have to chase.
- **Link** keeps the org chart and the integrations with Slack, Gmail and Calendar.

Splitting the work this way keeps each agent's instructions short and its tools few. Scribe never needs access to the code host. Scout never writes prose for humans. It is easier to reason about five narrow agents than one agent that can do everything.

## One update, start to finish

Here is the shape of a single run, simplified for this post:

1. A team member gives a short spoken update at the end of the day.
2. **Scribe** turns it into a written report: what was done, what is blocked, what is next.
3. **Scout** takes each "done" claim and looks for evidence: a commit, a closed task, a meeting on the calendar.
4. Claims with evidence count as verified. A claim without matching evidence is surfaced as a question rather than accepted.
5. **Nudge** follows up on blockers in Slack, so nobody has to chase.
6. The manager reads a report that has been checked, not a wall of self-reported text.

The important part is step 3. Scout does not ask the model whether the work "sounds done". It calls tools that return real records, and the model's job is to match a sentence like "finished the payment retry fix" to a specific commit or task.

## Why verification changes everything

Without Scout, Teamvow would be a nicer way to write status updates. With Scout, it answers a different question: what actually moved today?

This principle applies far beyond status reports. Any time an AI produces something a person will trust, give it a source of truth to check against:

- a support bot should answer from the help centre, not from memory (the same idea as [a website chat that answers only from your notes](/blog/website-chat-that-answers-from-your-notes/))
- a code reviewer should run the tests, not just read the diff
- a finance assistant should reconcile against the ledger, not the email

## Design rules I follow for agents

**Tools before prompts.** If the answer exists in a system, the agent should look it up. Prompting harder is not a substitute for a lookup.

**Flag, do not delete.** When a claim has no evidence, keep it and mark it as unverified. Missing evidence is often a missing link, not a lie, and the person deserves the chance to add it.

**A human approves anything that affects people.** Agents can ask questions. Changing someone's record or escalating about them should wait for a person. How to make that yes mean something is its own subject: [AI approval gates that still work](/blog/solving-human-in-the-loop-fatigue-ai-approval-gates/).

**Keep each agent's output structured.** A report made of fields, not paragraphs, is what lets a checker verify claims one by one.

## Where it gets hard

Being honest about the limits matters as much as the design.

- **Not all work leaves a trace.** A long design discussion or a code review may have no commit. Calendar events and task comments help, but some valid work will always need a human to confirm.
- **Matching is fuzzy.** "Fixed the login bug" might match three commits or none. The agent has to prefer "I am not sure" over a confident wrong match.
- **Integrations are the real work.** Most of the effort is in connecting Slack, Gmail, Calendar and the code host reliably, not in the prompts.

## The takeaway

If you are adding an AI feature to a product, ask one question early: what will this check against? If the answer is "nothing", you are building a very confident guesser. Give it a source of truth, let it say "I could not verify this", and keep a person in the loop for anything that affects people.

Teamvow is live at [teamvow.embarko.app](https://teamvow.embarko.app). The rest of my AI work, and what I am open to building, is on [my portfolio](https://aicoworkerr.si).

## FAQ

### What is a verification agent?

An agent whose only job is to check another agent's output against real records, such as commits, tasks, documents or a database, and to flag anything it cannot confirm.

### Should an AI agent message people on its own?

Only for low-risk, clearly scoped actions, like asking a question. Anything that changes records, money or someone's standing should wait for a person to approve it.
