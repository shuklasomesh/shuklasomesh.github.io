// llms.txt for every page: the same words a visitor reads, without the design. The files are made from the finished pages
// on every build, so they cannot say something the page does not say.
import { plainBlocks } from './markdown.mjs';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", rarr: '→', larr: '←', middot: '·', copy: '©', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: ', ' };
const plain = (s) => s.replace(/&([a-z]+|#\d+);/gi, (m, k) => ENT[k.toLowerCase()] ?? (k[0] === '#' ? String.fromCodePoint(+k.slice(1)) : m));
const flat = (h) => plain(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/ ([.,;:!?)])/g, '$1').trim();
/* the main part of a page as Markdown */
export function pageText(html, base) {
  let h = (/<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html) || [, html])[1];
  h = h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg|noscript|template|select|dialog|canvas|video)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(\w+)\b[^>]*\b(?:aria-hidden="true"|hidden)(?=[\s>])[^>]*>[^<]*<\/\1>/gi, ' ').replace(/<a class="anchor"[\s\S]*?<\/a>/gi, '').replace(/<(button|input|textarea)\b[^>]*>(?:[\s\S]*?<\/button>)?/gi, ' ');
  h = h.replace(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, u, t) => { const s = flat(t); if (!s) return ' '; if (/^#/.test(u)) return ` ${s} `; let abs = u; try { abs = new URL(plain(u), base).href; } catch { return ` ${s} `; } return ` [${s.replace(/[[\]]/g, '')}](${abs}) `; });
  h = h.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(+n)} ${flat(t)}\n\n`).replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/(td|th)>/gi, ' | ').replace(/<(summary|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, k, t) => `\n\n**${flat(t)}**\n\n`).replace(/<(p|div|section|article|ul|ol|table|figure|blockquote|tr|dd|details|aside|header|label|pre)\b[^>]*>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n');
  return plain(h.replace(/<[^>]+>/g, ' ')).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').replace(/ ([.,;:!?)])/g, '$1').trim()).filter((l) => l !== '-').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const tagOf = (html, re) => plain((re.exec(html) || [, ''])[1]).trim();
export function pageLlms(cfg, path, html) {
  const title = tagOf(html, /<title>([\s\S]*?)<\/title>/i), about = tagOf(html, /<meta name="description" content="([^"]*)"/i);
  return `# ${title}\n\n> ${about}\n\nPage: ${cfg.url}${path}\nWhole site: ${cfg.url}/llms.txt\n\n${pageText(html, cfg.url + path)}\n`;
}
export const postLlms = (cfg, p) => `# ${p.title}\n\n> ${p.description}\n\nPage: ${cfg.url}/blog/${p.slug}/\nAuthor: ${cfg.name}\nPublished: ${p.date}${p.updated ? `\nUpdated: ${p.updated}` : ''}\nWhole site: ${cfg.url}/llms.txt\n\n${plainBlocks(p.markdown).replace(/\]\(\//g, `](${cfg.url}/`)}\n`;

/* ---------- the product, in the words of its pages. Only what anyone can use today ---------- */
const WHAT = 'aicoworkerr is one AI team for people who build things alone, from making it to selling it. It works in four steps: Make, Show, Find, Answer. You write the idea in one line; coworkers make a first version, look for the people it is for, and write the messages. You say yes once, then it works by itself. It is a web app that also installs on a phone.';
const FOR = ['People with an idea who never get past the notes', 'Makers who launched a website or an app and got no visitors', 'Freelancers and service providers who look for clients', 'Small teams that want help with repeated work and still decide what goes out'];
const CREW = [['Builder', 'makes a first version of an idea as a page with a link of its own'], ['Radar', 'finds people who ask in public for what you make, and YouTube creators whose viewers fit'], ['Writer', 'writes articles, posts and first messages in your voice'], ['Patch', 'finds what is wrong with a website or its code and prepares the change'], ['Mingle', 'finds conversations worth joining and writes the comment'], ['Relay', 'answers visitors from your own notes on a chat page or a chat button, and passes on what it does not know'], ['Orbit', 'finds roles, compares them with your resume and prepares the application'], ['Inbox', 'keeps reminders and sends a morning brief'], ['Penny', 'reads chats you export and lists what is still open']];
const RULES = ['Messages to people are drafts until the owner sends them.', 'Anything that may go out by itself is a switch that is off at the start, and it can be stopped before it goes.', 'It does not promise a place in search results, a number of users or a job.', 'The website check looks from outside: it cannot see how many people visit.'];
export function productLlms(cfg, posts) {
  const U = cfg.url; return `# aicoworkerr

> ${WHAT}

Made and run by ${cfg.name}, Indore, India.

## Who it is for
${FOR.map((x) => '- ' + x).join('\n')}

## Pages
- [Home](${U}/): what it does, with examples. Text: ${U}/home/llms.txt
- [Open the app](${U}/orbit/): write an idea and the work starts. Needs an account.
- [Check your website](${U}/check/): paste a link and see what keeps people and search engines out, with the fix for each. No account. Text: ${U}/check/llms.txt
- Website check as a tool for AI assistants: a remote MCP server at https://api.aicoworkerr.si/api/mcp , no key. One read-only tool, check_website(url), returns each problem and its fix
- [Website check in Discord](${U}/discord/): add the /check command for yourself or a server; the channel sees the result. Text: ${U}/discord/llms.txt
- [Hire a coworker made for your work](${U}/hire/): describe a repeated task and see its job description, its limits and a first try. Text: ${U}/hire/llms.txt
- [Get something built](${U}/build/): describe a website, an app or an automation and get a written plan first. Text: ${U}/build/llms.txt
- [Blog](${U}/blog/): one question answered in each article. Text: ${U}/blog/llms.txt
- [Privacy](${U}/privacy/) and [Terms](${U}/terms/). Text: ${U}/privacy/llms.txt and ${U}/terms/llms.txt

## The coworkers
A page for each, with use cases and guides: ${U}/coworkers/
${CREW.map(([n, d]) => `- ${n}: ${d}.`).join('\n')}

## How it behaves
${RULES.map((x) => '- ' + x).join('\n')}

## Articles
${posts.map((p) => `- [${p.title}](${U}/blog/${p.slug}/): ${p.description} Text: ${U}/blog/${p.slug}/llms.txt`).join('\n') || '- None yet.'}

## The person behind it
- [${cfg.name}](${U}/somesh/): portfolio, projects and contact. Text: ${U}/somesh/llms.txt

## Optional
- [All product articles in one file](${U}/llms-full.txt)
- [Sitemap](${U}/sitemap.xml)
- [RSS](${U}/rss.xml)
`;
}
