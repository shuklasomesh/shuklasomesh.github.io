---
title: Why our school platform talks to parents on WhatsApp, not email
description: Why every ShikshaSync message to parents goes through the official WhatsApp Business API, in Hindi and English, and how to do it without getting banned.
date: 2026-12-02
series: product
tags: whatsapp business api, product, edtech, govtech, spring boot
draft: false
---

When I built ShikshaSync, a school management platform now used every day by a government school, the first product decision was not about features. It was about where parents would actually see a message.

The answer was not email, not an app and not SMS. It was WhatsApp.

## The channel parents already open

A school can build the best parent app in the world and still fail, because a parent has to install it, log in and remember it exists. Many parents of government school students in India will not do that, and they should not have to.

Email has a different problem. Many parents rarely check it, and a school notice sitting unread in an inbox is the same as no notice.

WhatsApp is already on almost every parent's phone and already open several times a day. So instead of asking families to come to the product, ShikshaSync goes to where they already are. That one decision shaped the rest of the system.

## What the school sends

- **Attendance.** Biometric devices in the school push attendance straight into the platform's API, and a parent can get a message the same day.
- **Notices.** Holidays, meetings and announcements reach every family without a paper slip that may never make it home.
- **In Hindi and English.** Every message has both, because a notice a parent cannot read is not a notice.

Behind it is a Spring Boot backend on AWS, with the WhatsApp Business API doing the delivery.

## Do it the official way, or do not do it

There are two ways to send WhatsApp messages at scale, and only one of them lasts.

**The wrong way** is a tool that automates the normal WhatsApp app, sending to a list of numbers that never agreed to it. It works for a week. Then the number gets banned, and the school loses the one channel that worked.

**The right way** is the official WhatsApp Business Platform:

- **Opt-in first.** A phone number in the school register is not permission. Parents agree to receive messages, and the platform records that consent.
- **Approved templates.** Messages that start a conversation use templates that Meta approves in advance, with variables for the student's name, the date and so on.
- **Respect the conversation window.** Free-form replies are allowed for a limited time after a parent writes in. Outside that window, use a template.

Doing it properly is slower at the start. It is also the only version a school can rely on for years.

## Engineering details worth getting right

If you are building WhatsApp messaging into a product, these are the details I would get right first.

**Treat delivery as a state, not an event.** A message goes from queued to sent to delivered to read, or to failed. The provider reports each change through a webhook. Store the latest status so the school can see who actually received a notice.

**Expect webhooks more than once.** Status updates can be retried and arrive out of order, so apply them idempotently. A "delivered" that arrives after "read" must not move the message backwards. It is the same pattern I use for payments in [idempotent Razorpay webhooks](/blog/idempotent-razorpay-webhooks-spring-boot/).

**Keep consent next to the data.** ShikshaSync keeps consent records alongside student and parent data, because "may we message this number?" has to be answered before every send, not once at sign-up.

**Treat templates as product copy.** Review, version and translate the wording like any other part of the product. Short, specific, and in both languages.

## What I would tell another builder

- **Pick the channel before the features.** The best feature is useless if the message is never seen.
- **Go official from day one.** Migrating off an unofficial sender after a ban is far more painful than starting with the Business API.
- **Design for the least technical user.** If a parent who has never installed an app can follow it, everyone else can too.

ShikshaSync is live at [shikshasync.in](https://shikshasync.in). If you need WhatsApp messaging, school software or a product built end to end, my work and contact details are on [my portfolio](https://aicoworkerr.si).

## FAQ

### Can a school send bulk WhatsApp messages to parents?

Yes, through the official WhatsApp Business Platform, to parents who have opted in, using templates approved by Meta for messages that start a conversation.

### Why not build a parent app instead?

Every app asks a parent to install, log in and remember it. WhatsApp is already installed and already opened every day, so messages are far more likely to be seen.
