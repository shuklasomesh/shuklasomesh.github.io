---
title: WhatsApp API says sent, nobody receives it: error 131042 and the webhook you need
description: The WhatsApp Cloud API returned a message id, but nothing arrived. The reason was in the status webhook: error 131042, missing tax details. How to find it and fix it.
date: 2026-12-25
series: backend
for: somesh
tags: whatsapp cloud api, error 131042, webhooks, spring boot
rank: 2
draft: false
---

A message id from the WhatsApp Cloud API means that Meta accepted your request. It does not mean that anybody received the message. Whether it was delivered comes later, in a status webhook. In my case that webhook carried error 131042, and the cause was missing tax details on the billing account.

I found this in ShikshaSync, a school platform that sends alerts to parents. The templates were approved, the token worked, a card was on file, and every request came back as a success. No phone ever rang.

## Accepted is not delivered

Sending has two halves:

1. **The request.** Your server calls the messages endpoint. A good answer holds a message id that starts with `wamid`.
2. **The status.** Meta calls your webhook with `sent`, `delivered`, `read` or `failed`, each with the same id.

If you never set up the webhook, you see only the first half, and it looks perfect. That is why this mistake can live for weeks.

## What the failed status looks like

```json
{
  "statuses": [{
    "id": "wamid.XXXX",
    "status": "failed",
    "errors": [{ "code": 131042, "title": "Business eligibility payment issue" }]
  }]
}
```

Meta lists the code in its [error reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes). It belongs to payment and eligibility, not to your code, your template or your phone number.

## Fixing 131042

Open the billing section of your business in Meta and check these in order:

- **Tax details.** This was mine. The account was in India and the tax part was not complete. A valid card did not help.
- **Payment method.** Present, not expired, and set for this WhatsApp account, not only for ads.
- **Open balance.** An unpaid bill stops messages too.
- **The right account.** With more than one business or WhatsApp account, it is easy to complete the wrong one.

After I completed the tax details, it took about 20 minutes until messages arrived. Test with one message to your own phone, and wait for the `delivered` status before you send more.

## Save every status, or you will meet this again

Store each message when you send it, then update it when the webhook speaks:

```sql
create table outgoing_message (
  wamid      text primary key,
  recipient  text not null,
  template   text not null,
  status     text not null default 'accepted',
  error_code integer,
  updated_at timestamptz not null default now()
);
```

Three habits make this useful:

- Statuses can arrive out of order. Never let `sent` overwrite `delivered`.
- Show a person the number of messages that stayed at `accepted` for more than an hour. That number should be zero.
- Check the signature of every webhook call, so nobody else can write into this table.

## FAQ

### Why does the WhatsApp API return success when the message fails?

Because the first answer only confirms that Meta took the request. Delivery is decided later and reported to your webhook with the same message id.

### Does error 131042 mean my number is blocked?

No. It points to payment or eligibility of the business account. A quality problem or a blocked number shows other codes.

### How long does it take after fixing the billing details?

About 20 minutes in my case. Keep one test message to your own phone and wait for its delivered status.
