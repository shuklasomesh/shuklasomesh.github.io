---
title: Idempotent Razorpay webhooks in Spring Boot
description: Razorpay retries webhooks, so one event can arrive twice. How to verify, deduplicate and apply each event exactly once in Spring Boot, with the code.
date: 2026-11-27
series: backend
tags: spring boot, razorpay, webhooks, idempotency, payments
draft: false
---

A webhook handler is idempotent when receiving the same event twice has the same result as receiving it once. For Razorpay in Spring Boot that means three things: verify the signature on the raw body, record the event ID under a unique constraint, and only then change your data. Do these in that order and a retried event can never grant a booking twice.

## Why the same event arrives more than once

Razorpay, like most gateways, retries a webhook when your endpoint does not answer with a 2xx response. A slow response, a deploy in the middle of a request or a network blip is enough. So you must assume every event can be delivered more than once, and sometimes out of order.

If your handler simply confirms a booking whenever it sees `payment.captured`, a retry runs that code again. Depending on what it does, that is a duplicate booking, a duplicate email or a duplicate grant of credits.

## Step 1: verify the signature on the raw body

Razorpay signs the exact bytes it sends, using your webhook secret, and puts the signature in the `X-Razorpay-Signature` header. Verify against the raw request body, not a re-serialised object, because re-serialising changes the bytes.

```java
@PostMapping("/webhooks/razorpay")
ResponseEntity<Void> onEvent(@RequestHeader("X-Razorpay-Signature") String signature,
                             @RequestHeader("X-Razorpay-Event-Id") String eventId,
                             @RequestBody String rawBody) {
  if (!signatures.isValid(rawBody, signature)) {
    return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();   // forged or corrupted
  }
  handler.handleOnce(eventId, rawBody);
  return ResponseEntity.ok().build();                                // 2xx stops the retries
}
```

Compare signatures in constant time so the comparison does not leak information:

```java
boolean isValid(String body, String signature) {
  byte[] expected = hmacSha256(secret, body);              // HMAC-SHA256 of the raw body
  byte[] given = HexFormat.of().parseHex(signature);
  return MessageDigest.isEqual(expected, given);           // constant-time compare
}
```

## Step 2: record the event ID under a unique key

Razorpay sends a unique ID for each event in the `X-Razorpay-Event-Id` header, and a retry carries the same ID. Store it in a table with a primary key. The database, not your code, decides who wins a race between two retries.

```sql
create table processed_event (
  event_id   text primary key,
  received_at timestamptz not null default now()
);
```

```java
public interface ProcessedEventRepository extends JpaRepository<ProcessedEvent, String> {
  @Modifying
  @Query(value = "insert into processed_event (event_id) values (:id) on conflict do nothing",
         nativeQuery = true)
  int insertIfAbsent(@Param("id") String eventId);     // 1 = first time, 0 = seen before
}

@Transactional
public void handleOnce(String eventId, String rawBody) {
  if (processedEvents.insertIfAbsent(eventId) == 0) {
    return;                                            // already handled: do nothing
  }
  apply(parse(rawBody));                               // same transaction as the insert
}
```

Why not insert and catch the duplicate-key exception? On PostgreSQL a failed statement aborts the whole transaction, so you cannot safely carry on, or even commit cleanly, after catching it. `on conflict do nothing` never fails: it simply reports that no row was inserted. If two retries arrive at the same moment, the second waits for the first transaction and then sees the row.

Because the insert and the business change share one transaction, either both happen or neither does. If `apply` throws, the event ID is rolled back too, so Razorpay's next retry gets a fresh attempt.

## Step 3: make the change itself safe

The event ID protects you from duplicate deliveries. It does not protect you from two different events that describe the same payment, or from events that arrive out of order. Make the state change idempotent as well:

- Move an order from `HELD` to `BOOKED` only if it is currently `HELD`. A second attempt finds it already `BOOKED` and does nothing.
- Key business records by the gateway's order or payment ID, with a unique constraint, so a duplicate row is impossible.
- Never trust an amount from the client. Compute the price on the server and compare it with the amount in the event.

WhatsApp status webhooks need the same care. There, [error 131042](/blog/whatsapp-error-131042-accepted-but-not-delivered/) arrives only after the API has already said yes.

## What can go wrong

| Failure | Result | Fix |
|---|---|---|
| Signature checked on a parsed object | Valid events rejected | Verify the raw body |
| Event ID stored after the change | A crash in between lets a retry apply it twice | Insert the ID first, in the same transaction |
| Slow handler | Gateway times out and retries | Do the minimum in the request, queue the rest |
| Check-then-insert instead of a unique key | Two retries race and both pass | Let the primary key reject the second |

## How to test it

Test the contract, not just the happy path. Send the same signed payload twice and assert that the booking exists once, and that the second call still returns 200. Send a payload with a bad signature and assert nothing changed. In MockMvc, with an in-memory database, this takes a few lines per case and catches the bugs above.

## FAQ

### Does Razorpay send the same webhook more than once?

Yes, it can. Razorpay retries deliveries that do not get a 2xx response, so a handler must treat every event as possibly duplicated.

### Which header should I use to deduplicate Razorpay events?

Use the event ID header, `X-Razorpay-Event-Id`. A retried delivery carries the same ID, so a primary key on it rejects the duplicate.

### Should I return 200 for a duplicate event?

Yes. The duplicate was already handled, and a 2xx response tells the gateway to stop retrying. Returning an error would only trigger more retries.
