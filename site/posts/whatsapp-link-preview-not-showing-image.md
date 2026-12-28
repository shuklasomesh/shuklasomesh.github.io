---
title: Your link shows no picture on WhatsApp? Find the cause and fix it
description: WhatsApp link preview not showing image? Find the exact cause for missing thumbnails and fix your Open Graph tags in ten minutes.
date: 2026-12-27
series: backend
tags: whatsapp, seo, metadata, debugging
draft: false
for: aicoworkerr
---

When your link preview on WhatsApp shows no picture, the cause is usually missing Open Graph meta tags in your HTML header, an image that exceeds WhatsApp's strict size limits, or a crawler block in your robots.txt file. WhatsApp relies on specific tags like og:image to fetch and render thumbnails when someone shares your URL in a chat. Fixing this takes just a few checks in your code and your server settings.

## Check your Open Graph meta tags

WhatsApp reads your webpage's HTML head section to find out what image, title, and description to display. If these tags are missing, the app has nothing to pull. Open your webpage in a browser, right-click to view page source, and search for og:image.

```copy
<meta property="og:title" content="Your Page Title">
<meta property="og:description" content="A short description of your page.">
<meta property="og:image" content="https://example.com/image.jpg">
<meta property="og:url" content="https://example.com/page">
```

Make sure the URL inside og:image is absolute, meaning it starts with https:// and points directly to a publicly reachable image file. Relative paths like /images/pic.jpg will fail because WhatsApp's crawler cannot resolve them. If your website was built using a framework like React or Next.js, check that these tags are properly injected into the server-rendered HTML rather than relying on client-side JavaScript to insert them after load, because simple crawlers often do not run JavaScript.

## Fix image size and format issues

Even when the tag is present, WhatsApp might refuse to show the picture if the file is too large or uses an unsupported format. WhatsApp prefers standard JPEG or PNG files. WebP works in modern browsers, but older chat crawlers sometimes fail to parse it correctly.

Keep your preview images under 300 kilobytes and use a 1.91:1 aspect ratio, such as 1200 by 630 pixels. If your image is massive, the crawler times out before downloading it, resulting in a blank preview box. You can test your site layout and catch other hidden technical roadblocks using our guide on [why is nobody visiting my website? what 227 new sites got wrong](/blog/nobody-visits-my-website/).

## Clear the WhatsApp crawler cache

If you fixed your tags and the image still does not appear, WhatsApp is likely serving an old cached version of your page. Social media crawlers cache preview data so they do not hammer your server every time a link is shared. 

To force WhatsApp to fetch a fresh version, try adding a query parameter to your shared link, such as ?v=2, or use a debugging tool to clear the cache. You can test how other platforms see your site using our tool at https://aicoworkerr.si/check/ to see what keeps visitors and search engines out. If you want a quicker way to handle metadata across your projects without manual debugging, aicoworkerr can inspect your site layout and draft the right headers for you.

## FAQ

### Why does the image show on Facebook but not WhatsApp?
Facebook uses a very similar crawler, but their cache updates faster or they accept certain image formats that WhatsApp's parser rejects. Always ensure your image is a standard JPG and under 300kb.

### Do I need a secure HTTPS link for the preview image?
Yes. WhatsApp requires all preview assets to be served over HTTPS. If your image URL starts with HTTP, the app will refuse to load it for security reasons.
