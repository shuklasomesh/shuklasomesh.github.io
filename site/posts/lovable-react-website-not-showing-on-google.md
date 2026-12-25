---
title: Lovable or React website not showing on Google? Check these 6 things in order
description: Built with Lovable, Bolt, v0 or React and Google does not show it? Find the cause in ten minutes, starting with the ones that block you completely.
date: 2026-12-25
series: product
for: aicoworkerr
tags: lovable seo, react seo, vite, google indexing, vibe coding
rank: 6
draft: false
---

If your AI-built website is missing from Google, it is usually one of three things: Google has not read it yet, a setting left over from testing keeps it out, or the page Google receives is empty. Work through the six checks below in this order. The first ones take seconds and block you completely, so there is no point in fixing the later ones first.

You need your website's address and, for two of the checks, a free [Google Search Console](https://search.google.com/search-console) account with your site added.

## 1. Is it really missing?

Search Google for this, with your own address:

```copy
site:yourdomain.com
```

If your pages are listed, Google knows you, and your problem is ranking and not indexing. If nothing appears, go on.

## 2. Does something tell Google to stay away?

Open your site, view its source (Ctrl+U in Chrome) and search for `noindex`. Then open `yourdomain.com/robots.txt` and look for these two lines together:

```text
User-agent: *
Disallow: /
```

Either one is enough to keep you out. Both are common leftovers from a preview or staging version. Remove the mark, or change the second line to an empty `Disallow:`.

## 3. What does Google receive when it opens the page?

This is where AI-built sites differ from others. Many are single-page apps: the server sends an almost empty file, and the browser fills it in by running code.

In the page source, look for the words you can read on the screen. If all you find is something like this, the page is empty until its code runs:

```text
<div id="root"></div>
<script type="module" src="/assets/index.js"></script>
```

How serious that is depends on who is reading:

| Who opens your link | Runs the code? | Sees |
| --- | --- | --- |
| Google | Yes, in a [later step](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) | The full page, usually after a wait |
| WhatsApp and LinkedIn previews | No | Only what is in the first file |
| Many AI assistants | Often no | Close to nothing |

When we [checked 227 newly launched websites](/blog/nobody-visits-my-website/), 27 of them were empty like this.

## 4. Where is the site hosted?

This decides whether check 3 is a real problem for you.

**Published on Lovable.** Lovable's own [documentation](https://docs.lovable.dev/features/seo) says newer apps are rendered on the server, and older React and Vite apps are prepared in advance for verified search and AI crawlers. So Google gets a full page there, even though your own view of the source looks empty. A tool that is not on the list of verified crawlers still sees the empty version. Ours does too.

**Exported to GitHub and hosted elsewhere.** On Vercel, Netlify or your own server, a plain React or Vite build does not get that help. The empty file is what everybody receives. This is the case people miss: the site worked on Lovable, then moved.

To know for certain, open Search Console, paste the address into the URL Inspection bar and choose the live test. It shows the page as Google sees it.

## 5. If it is empty, fill it before it is sent

You do not have to rebuild the site. Choose the smallest change that fits:

| Your site | Do this |
| --- | --- |
| A few pages that rarely change | Prerender them when you build, so each address is a finished HTML file |
| Many pages from a database | Render on the server, with a framework made for it |
| An app behind a login | Leave the app alone. Make the public pages, such as the front page and pricing, plain HTML |

You can hand this to the AI tool that built the site. Be exact about what you want:

```copy
Prerender every public route at build time, so that the HTML file for each route already contains its visible text, its own <title>, its own meta description and a canonical link to its own address. Do not change the design or the text. Then show me the built HTML of two routes so I can check that the text is in the file.
```

The last sentence matters. Without it you may get a "done" that is not.

## 6. Does Google know which pages exist?

Open `yourdomain.com/sitemap.xml`. If there is none, or it lists another domain, fix that and hand it in under Sitemaps in Search Console. Then ask for indexing on your front page with the URL Inspection tool.

After that you wait. Google says crawling takes [a few days to a few weeks](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl), and asking again does not speed it up.

## Do most of this in one go

Paste the address. This reads the site from outside and tells you which of these six apply, with the fix for each. It reads like a link preview does, so a Lovable-hosted app can show as empty here while Google gets the full page. Check 4 tells you which it is.

```check
Your website
```

Each line of the result says what to change, in words you can paste into the tool that built your site.

## When something looks odd

| What you see | What it usually means |
| --- | --- |
| "Discovered, currently not indexed" | Google knows the address and has not read it yet. New sites wait. Link to the page from your front page. |
| "Crawled, currently not indexed" | Google read it and was not convinced. The page is thin, empty, or too similar to another. |
| All your pages show as copies of the front page | Every route carries the same canonical link. Each page must name its own address. |
| The front page is listed, inner pages are not | Inner pages are opened by buttons and not by real links. Use `<a href>`. |
| A deep link gives a 404 after refreshing | The host does not send unknown paths to your app. Add the rewrite rule for your host. |

## FAQ

### Does Google index Lovable websites?

Yes. Sites published on Lovable reach Google as full pages. When one is missing, look at the plain causes first: the site is new, it has not been handed in, or a noindex mark was left behind.

### Do I need to move from React to Next.js to appear on Google?

No. For a handful of public pages, prerendering at build time gives Google and link previews the same finished HTML. Moving to another framework makes sense when you have many pages that change often.

### Why does my site show in Google but not in ChatGPT or link previews?

Google runs the code of your page. Many other readers do not, so they only see what is in the first file. Putting the text into the HTML solves it for all of them.
