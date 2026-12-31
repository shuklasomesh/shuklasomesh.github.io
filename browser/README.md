# The aicoworkerr browser

A small Windows program: a normal browser on the right, the coworker's panel (`site/static/orbit/browser.html`) on the left.
The person signs in to their accounts once. The sign-ins stay in `%LOCALAPPDATA%\aicoworkerr-browser`.

- `Browser.cs` the program. It looks at the page and makes single moves; it cannot run code for anyone.
- `bar.html` the strip on top: tabs, address, window buttons. Every job works in a tab of its own, up to five.
- `page.js` runs beside the page: lists what can be used, never reads passwords, codes or cards. While you show it a job once, it notes what you press, never a password.
- `build.sh` builds `app/` with the compiler that Windows brings along. `build.mjs` packs it into `aicoworkerr-browser.zip`.
- What may be pressed is decided on the server, in `orbit-server/browse.mjs`.

The page itself is shown by Microsoft WebView2 (licence: `app/WebView2-LICENSE.txt`). The way of working, numbered things on a page and one move at a time, follows the idea of OpenClaw's browser tool. No code was taken from it.
