---
title: Why is nobody visiting my website? What 227 new sites got wrong
description: We looked at 227 newly launched websites. Half had something in the way of visitors. See the most common faults, in the order to fix them.
date: 2026-12-25
series: product
for: aicoworkerr
tags: website traffic, no visitors, website check, small business
rank: 1
draft: false
---

A new website gets no visitors for one of two reasons. Something on the site keeps people and Google out, or nothing on the internet points to it yet. Check the first one first, because it takes a minute, and everything you do later is wasted while it is broken.

To see how common the first reason is, we checked real sites. On 25 December 2026 we took the websites that makers had shown on Hacker News between 20 November and 20 December, drew 240 of them at random, and read each one the way a stranger and a search engine meet it. 227 opened for us.

**114 of the 227, one in two, had at least one thing in the way.** These were not forgotten sites. Their owners had launched them within the last five weeks.

## What was in the way

```bars
No picture when the link is shared | 22 | 50 of 227
No list of pages for Google (sitemap) | 18 | 41 of 227
The www address does not work | 13 | 30 of 227
Page is empty until its code runs | 12 | 27 of 227
No description | 7 | 16 of 227
Only one page | 6 | 13 of 227
Several pages share one title | 4 | 10 of 227
Nothing to press | 3 | 7 of 227
No main heading | 3 | 7 of 227
```

A site can have more than one, so the lines add up to more than half. Three more faults were rare, one site each, and much worse than anything above: a mark that tells Google not to list the page, a robots.txt file that shuts Google out, and an address line that points Google to a different site.

## Which faults cost you visitors, and which only look bad

Not all of these matter equally. Fix them in this order.

### 1. Google has been told to stay away

A `noindex` mark or a `Disallow: /` line is normal while you build. If it is still there after launch, nothing else you do for Google will work. This is the first thing to rule out.

### 2. The page is empty until its code runs

Many sites made with AI tools send an almost empty page and fill it in afterwards. Google can usually run that code, though it may take its time. Link previews and many AI assistants do not run it at all. We wrote a separate guide for this: [your Lovable or React site is not showing on Google](/blog/lovable-react-website-not-showing-on-google/).

### 3. Half of your address is broken

Type your address with `www.` in front, then without. On 30 of the 227 sites, one of the two failed. Anyone who types the wrong half thinks you have closed.

### 4. A visitor cannot tell what it is, or what to do next

A title such as "Home", no description, no button. People do arrive, and they leave. In your statistics it looks the same as nobody coming.

### 5. The link looks bare when someone shares it

This was the most common fault. Send your link to yourself on WhatsApp. If there is no picture, every person who recommends you is sending a grey line that is easy to scroll past.

## Check your own site now

This reads your site from outside and lists what is in the way, with the fix for each line. No account needed.

```check
Your website
```

If you prefer to do it by hand, tick these off:

```tick
Search Google for site:yourdomain.com and see if your pages are listed
Open yourdomain.com/robots.txt and look for a lone "Disallow: /"
Open your address with www. and without it
Open yourdomain.com/sitemap.xml and see if it lists your pages
Send the link to yourself on WhatsApp and look at the preview
Ask someone who has never seen it what it is, after five seconds
```

## The site is fine and still nobody comes

Then the second reason is yours, and it is the usual one for a new site. Being open is not the same as being known. Search engines need time and a reason to show you, and Google itself says that [crawling can take from a few days to a few weeks](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).

What works in the first month is smaller and more direct than search:

1. **Answer people who already have the problem.** They are asking in public today. Here is [how to find them without spamming](/blog/find-people-asking-for-what-you-sell/).
2. **Write one page for each question a customer asks before buying.** One page can answer one or two searches. Ten questions need ten pages.
3. **Borrow an audience.** A small creator whose viewers have your problem is worth more than a big one whose viewers do not. Here is [how to find them](/blog/find-youtube-creators-for-your-product/).

## How we counted

The sites came from posts titled "Show HN" on Hacker News, dated 20 November to 20 December 2026. We left out code hosts, app stores and social networks, which left 2,670 different websites. From those we drew 240 at random and read up to seven pages of each, once. Thirteen did not open for our reader, so they are not in the numbers. These are mostly makers of software, so a sample of bakeries or clinics may look different.

## FAQ

### How long does it take for a new website to get visitors?

From search, usually weeks at the earliest, because Google has to find, read and trust the site first. From people you write to directly, the same day. That is why the first visitors should come from conversations and not from search.

### Why does my website not show up when I search its name?

Either Google has not read it yet or something tells it not to. Search for `site:yourdomain.com`. If nothing appears, look for a `noindex` mark and a blocking robots.txt, then hand in your sitemap in Google Search Console.

### Is a small number of pages a problem?

It limits you. A one-page site can appear for its own name and perhaps one or two searches. Each question your customers ask needs a page of its own before Google can show you for it.
