// A bot that is useful in front of everybody: someone sends the address of a website, the room sees what keeps its visitors
// away. No AI in it, so nothing can be made up and it costs nothing. The line at the end is how the next person finds us.
import { checkSite, siteUrl } from './sitecheck.mjs';
import { tooMany, line } from './relay.mjs';

const DAY = 864e5, HOME = 'https://aicoworkerr.si/check/';
export const ASK_LINK = 'Send me the address of a website, like example.com. I look at it the way a stranger and Google do, and say what is in the way.';
/* the first web address in a message. Slack writes <https://a.b|a.b> */
export const linkIn = (s) => (/(?:https?:\/\/)?(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?::\d+)?(?:\/[^\s|<>)\]]*)?/iu.exec(String(s || '').replace(/\S+@\S+/g, ' ')) || [''])[0].replace(/[.,;:!?]+$/, '');
export function reportText(r) {
  const n = r.problems.length, stop = r.problems.filter((p) => p.level === 'stop').length, more = `${HOME}?u=${encodeURIComponent(r.host)}`;
  if (!n) return `${r.host}: nothing is in the way. People and Google can come in.\n\nIf nobody comes yet, the site is not the reason. Check yours: ${HOME}`;
  return `${r.host}: ${n === 1 ? 'one thing is' : n + ' things are'} in the way${stop ? `, ${stop === n ? (n === 1 ? 'and it keeps' : 'and they keep') : stop === 1 ? 'and one keeps' : `and ${stop} keep`} people or Google out` : ''}.\n\n${r.problems.slice(0, 3).map((p, i) => `${i + 1}. ${p.title}. ${p.saw}`).join('\n')}${n > 3 ? `\nand ${n - 3} more` : ''}\n\nHow to fix ${n === 1 ? 'it' : 'each one'}, free: ${more}`;
}
/* What the room sees in Discord. Words from the website itself can hold links and marks: they are taken out. */
const plain = (s, n) => line(String(s || '').replace(/https?:\/\/\S+/gi, 'a link').replace(/discord\.(gg|com)\S*/gi, 'a link').replace(/[[\]()<>*_~`|@#\\]/g, ' '), n);
const MARK = { stop: '🔴', hurts: '🟠', small: '🟡' };
export function card(r, app = '') {
  const n = r.problems.length, stop = r.problems.filter((p) => p.level === 'stop').length, tag = '&from=discord', more = `${HOME}?u=${encodeURIComponent(r.host)}${tag}`;
  return { embeds: [{ color: stop ? 0xD64545 : n ? 0xE2541B : 0x11804F, title: line(n ? `${r.host}: ${n === 1 ? 'one thing is' : n + ' things are'} in the way` : `${r.host}: nothing is in the way`, 200), url: more,
    description: n ? (stop ? 'At least one keeps people or Google out.' : 'People can come in, but these cost visitors.') : 'People and Google can come in. If nobody comes yet, the site is not the reason.',
    fields: r.problems.slice(0, 4).map((p) => ({ name: `${MARK[p.level] || '🟡'} ${plain(p.title, 200)}`, value: plain(p.saw, 220) || 'See the page.' })), footer: { text: `${n > 4 ? `and ${n - 4} more. ` : ''}Checked by aicoworkerr. Yours: /check` } }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: n ? 'How to fix it, free' : 'See the whole check', url: more }, ...(app && n ? [{ type: 2, style: 1, label: 'Have it repaired', custom_id: 'build:' + line(r.host, 80) }] : []), ...(app ? [{ type: 2, style: 5, label: 'Add this to my Discord', url: 'https://aicoworkerr.si/discord/' }] : [])] }] };
}
export async function checkReply(ctx, bot, said) {
  const link = linkIn(said); if (!link) return ASK_LINK;
  try {
    siteUrl(link); if (await tooMany(ctx, 'botcheck:' + bot.id, 300, DAY)) return 'I have looked at a lot of websites today. Try again tomorrow.';
    return reportText(await checkSite(ctx.cfg, link));
  } catch (e) { if (!e.status) ctx.log?.('bot check: ' + e.message); return e.status ? line(e.message, 400) : 'I could not look at that one. Please try again in a minute.'; }
}
