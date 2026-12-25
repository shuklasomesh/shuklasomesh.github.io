/* Desk triage agent (rule-based). Runs in the browser with zero setup.
   Input: whatever was pasted or shared (text with or without links).
   Output: what the thing is, where it goes, and the very next action.
   The optional Claude edge function returns the same shape and refines it. */

export const KINDS = ['job', 'lead', 'learn', 'read', 'tool', 'person', 'meeting', 'doc', 'task', 'idea', 'decision', 'note', 'pain'];

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

const JOB_HOSTS = /(^|\.)(naukri\.com|indeed\.[a-z.]+|wellfound\.com|angel\.co|uplers\.com|lever\.co|greenhouse\.io|ashbyhq\.com|cutshort\.io|instahyre\.com|foundit\.in|hirist\.(tech|com)|internshala\.com|workable\.com|smartrecruiters\.com|workatastartup\.com|remoteok\.(com|io)|weworkremotely\.com|glassdoor\.[a-z.]+|turing\.com|arc\.dev|toptal\.com|contra\.com|freelancer\.com|peopleperhour\.com|himalayas\.app|otta\.com|jobs\.ashbyhq\.com|recruitee\.com|keka\.com|darwinbox\.in|zohorecruit\.[a-z.]+)$/i;
const VIDEO_HOSTS = /(^|\.)(instagram\.com|youtube\.com|youtu\.be|tiktok\.com|x\.com|twitter\.com|threads\.net|facebook\.com|fb\.watch|vimeo\.com)$/i;
const READ_HOSTS = /(^|\.)(medium\.com|dev\.to|hashnode\.(dev|com)|substack\.com|hackernoon\.com|freecodecamp\.org|towardsdatascience\.com|news\.ycombinator\.com|reddit\.com|quora\.com|wikipedia\.org|bytebytego\.com)$/i;
const TOOL_HOSTS = /(^|\.)(github\.com|gitlab\.com|npmjs\.com|pypi\.org|huggingface\.co|producthunt\.com|vercel\.app|chromewebstore\.google\.com|marketplace\.visualstudio\.com)$/i;
const DOC_HOSTS = /(^|\.)(docs\.google\.com|drive\.google\.com|notion\.so|notion\.site|figma\.com|canva\.com|dropbox\.com|onedrive\.live\.com)$/i;
const MEET_HOSTS = /(^|\.)(meet\.google\.com|zoom\.us|calendly\.com|cal\.com|teams\.microsoft\.com|teams\.live\.com)$/i;

const HIRING = /\b(hiring|we'?re hiring|job opening|openings?|vacanc(y|ies)|apply (now|here)|looking for (a|an)|join (our|my) team|referr?al|jd\b|ctc|lpa|notice period|remote role|full[- ]time|contract role|freelance (gig|project)|internship)\b/i;
const LEARNY = /\b(tutorial|course|how to|guide|tips?|roadmap|interview (prep|questions)|explained|learn|system design|dsa|leetcode|cheat ?sheet|playlist)\b/i;

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() + n); return iso(d); };

/* The same link written differently (tracking tags, www, a trailing slash, reel vs reels) is still the same link. */
export function sameLink(u) {
  try {
    const x = new URL(u); x.hash = '';
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|igsh|igshid|si$|fbclid|ref$|ref_src|trk|trackingId|refId|lipi|rcm|feature)/i.test(k)) x.searchParams.delete(k);
    const host = x.hostname.replace(/^(www\.|m\.)/, '').toLowerCase();
    const path = x.pathname.replace(/^\/reels\//, '/reel/').replace(/\/+$/, '');
    const yt = host === 'youtu.be' ? path.slice(1) : /youtube\.com$/.test(host) ? (x.searchParams.get('v') || (path.match(/^\/(?:shorts|live|embed)\/([\w-]+)/) || [])[1]) : null;
    if (yt) return 'youtube:' + yt;
    return host + path + (x.searchParams.toString() ? '?' + x.searchParams.toString() : '');
  } catch { return String(u).trim(); }
}

export function extractUrls(text = '') {
  const seen = new Set(); // phones often send one link twice, with different tracking tags
  return (text.match(URL_RE) || []).map(u => u.replace(/[.,;:!?]+$/, '')).filter(u => { const s = sameLink(u); return !seen.has(s) && seen.add(s); });
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } }
function pathOf(u) { try { return new URL(u).pathname.toLowerCase(); } catch { return ''; } }

export function detectSource(text = '', url = '') {
  const t = text.toLowerCase();
  if (/forwarded|whatsapp|wa\.me/.test(t)) return 'whatsapp';
  const h = hostOf(url);
  if (/linkedin\.com|lnkd\.in/.test(h) || /linkedin/.test(t)) return 'linkedin';
  if (/instagram\.com/.test(h)) return 'instagram';
  if (/youtube\.com|youtu\.be/.test(h)) return 'youtube';
  if (/x\.com|twitter\.com/.test(h)) return 'x';
  try { const s = new URL(url).searchParams.get('utm_source'); if (s) return s.toLowerCase().slice(0, 20); } catch {}
  return 'manual';
}

/* "today", "tomorrow", "by friday", "in 3 days", "23 dec", "2026-12-20" */
export function parseDue(text = '', now = new Date()) {
  const t = text.toLowerCase();
  if (/\b(today|aaj|tonight|asap|urgent)\b/.test(t)) return iso(now);
  if (/\b(tomorrow|kal)\b/.test(t)) return addDays(1, now);
  const inN = t.match(/\bin (\d{1,2}) days?\b/); if (inN) return addDays(+inN[1], now);
  if (/\bnext week\b/.test(t)) return addDays(7, now);
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const wd = t.match(/\b(?:by|on|this|next)?\s*(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?\b/);
  if (wd && /\b(by|on|this|next)\b/.test(t)) {
    const idx = days.findIndex(d => d.startsWith(wd[1].slice(0, 3)));
    let diff = (idx - now.getDay() + 7) % 7; if (diff === 0) diff = 7;
    return addDays(diff, now);
  }
  const isoM = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/); if (isoM) return `${isoM[1]}-${isoM[2]}-${isoM[3]}`;
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const dm = t.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) {
    const d = new Date(now.getFullYear(), months.indexOf(dm[2]), +dm[1]);
    if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1);
    return iso(d);
  }
  return null;
}

/* what LinkedIn, Instagram and phones add by themselves says nothing about the thing that was shared */
const FILLER = /^(forwarded\b.*|(check out|look at|see|watch|read|have a look at) (this|my|the|these)( (great|new|amazing|awesome|instagram|linkedin|youtube|facebook))?( (post|reel|video|short|article|profile|photo|story|link|page|carousel|update))?( (on|from|via|by) (linkedin|instagram|youtube|facebook|threads|x|twitter))?|shared (from|via|with) .{0,40}|sent from my .{0,20}|(linkedin|instagram|youtube|threads|facebook)|(post|reel|video|photo) (by|on|from) (linkedin|instagram|youtube|threads|facebook)|https?)[\s:.,!\u2026-]*$/i;

function niceTitle(url, text) {
  const firstLine = text.replace(URL_RE, '').split('\n').map(s => s.trim().replace(/^check out this job at\s+/i, 'Job at ').replace(/[\s:\u2013-]+$/, '')).find(s => s.length > 3 && !FILLER.test(s));
  if (firstLine) return firstLine.slice(0, 110);
  const h = hostOf(url), p = pathOf(url).split('/').filter(Boolean);
  const named = { 'instagram.com': p[0] === 'reel' || p[0] === 'reels' ? 'Instagram reel' : 'Instagram post', 'youtube.com': p[0] === 'shorts' ? 'YouTube short' : 'YouTube video', 'youtu.be': 'YouTube video', 'x.com': 'Post on X', 'twitter.com': 'Post on X', 'tiktok.com': 'TikTok video', 'threads.net': 'Threads post', 'threads.com': 'Threads post', 'linkedin.com': p[0] === 'posts' || p[0] === 'feed' ? 'LinkedIn post' : p[0] === 'pulse' ? 'LinkedIn article' : p[0] === 'jobs' ? 'Job on LinkedIn' : '' }[h];
  if (named) return named;
  if (h === 'github.com' && p.length >= 2) return `GitHub: ${p[0]}/${p[1]}`;
  const slug = p.reverse().find(s => /[a-z]/.test(s) && s.length > 3 && !/^(reel|p|status|watch|jobs|view|in|posts)$/.test(s));
  return slug ? `${h}: ${decodeURIComponent(slug).replace(/[-_]+/g, ' ').replace(/\b\d{6,}\b/g, '').trim()}`.slice(0, 110) : h || 'Untitled';
}

const PLAYBOOK = {
  job: {
    next: 'Read the JD and decide: apply or skip, today',
    actions: ['Score fit against my resume (skills, years, location)', 'Tailor resume keywords for this JD', 'Apply and log the date', 'Find one person there on LinkedIn and message them', 'Follow up in 5 days if no reply'],
    priority: 1, due: 0, tags: ['job'],
  },
  lead: {
    next: 'Message the poster today with a 3-line pitch and one proof link',
    actions: ['Check the poster and company', 'Send a short DM: role, one proof, ask', 'Log it in Jobs as applied', 'Follow up in 4 days'],
    priority: 1, due: 0, tags: ['job', 'lead'],
  },
  learn: {
    next: 'Watch once, write one takeaway, then archive',
    actions: ['Watch it (block 10 minutes)', 'Write the one thing worth keeping', 'Try it in a project or archive it'],
    priority: 3, due: 3, tags: ['learn'],
  },
  read: {
    next: 'Read in one sitting and save one note',
    actions: ['Skim headings first: is it worth 10 minutes?', 'Read and save one note', 'Share it or archive it'],
    priority: 3, due: 3, tags: ['read'],
  },
  tool: {
    next: 'Try it for 15 minutes, keep it or archive it',
    actions: ['Read the README', 'Try it on a real problem for 15 minutes', 'Note where it fits, or archive'],
    priority: 2, due: 7, tags: ['tool'],
  },
  person: {
    next: 'Decide: connect, message, or just follow',
    actions: ['Check their recent posts', 'Send a connection note that mentions something specific', 'Add a follow-up date'],
    priority: 2, due: 2, tags: ['network'],
  },
  meeting: {
    next: 'Put it on the calendar and prepare 3 questions',
    actions: ['Add to calendar', 'Write 3 questions or points', 'After: log the outcome as a decision'],
    priority: 1, due: 0, tags: ['meeting'],
  },
  doc: {
    next: 'Open it and do the one thing it needs from me',
    actions: ['Open and skim', 'Do or delegate the action', 'Archive'],
    priority: 2, due: 1, tags: ['doc'],
  },
  task: {
    next: null, actions: ['Do it, or give it a date'], priority: 2, due: 1, tags: ['task'],
  },
  idea: {
    next: 'Write who it is for and the smallest version, then park it',
    actions: ['Who has this problem?', 'Smallest version I could ship in a weekend', 'Park it, or move it to a task'],
    priority: 3, due: null, tags: ['idea'],
  },
  decision: {
    next: 'Write why, and set a date to check if it was right',
    actions: ['Write the reason in one line', 'Note what would change my mind', 'Revisit on the date'],
    priority: 2, due: 30, tags: ['decision'],
  },
  note: {
    next: 'Keep as a note, or turn it into a task',
    actions: ['Tag it', 'Turn into a task or archive'], priority: 3, due: null, tags: ['note'],
  },
  pain: {
    next: 'Read the thread, post a helpful reply, then decide whether to write the post',
    actions: ['Read the thread and comments', 'Post a helpful reply (no pitch)', 'Draft the blog post', 'Share it where the question was asked'],
    priority: 2, due: 3, tags: ['radar'],
  },
};

const REMIND = /\b(remind me|reminder|yaad dila(na|o|de)?)\b/i;
/* "remind me tomorrow 9am to call Rahul" -> an exact time (in this device's time zone). */
export function parseRemind(text = '', now = new Date()) {
  if (!REMIND.test(text)) return null;
  const t = text.toLowerCase();
  const inM = t.match(/\bin (\d{1,3}) ?(min|mins|minutes|hour|hours|hr|hrs)\b/);
  if (inM) return new Date(now.getTime() + (+inM[1]) * (/^h/.test(inM[2]) ? 3600e3 : 60e3)).toISOString();
  const day = parseDue(text, now) || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const tm = t.match(/\b(?:at\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/) || t.match(/\bat\s*(\d{1,2})[:.](\d{2})\b/);
  let h = 9, m = 0;
  if (tm) { h = +tm[1] % 12; m = +(tm[2] || 0); if ((tm[3] || '') === 'pm') h += 12; if (!tm[3]) h = +tm[1]; }
  else if (/\b(morning|subah)\b/.test(t)) h = 9; else if (/\b(afternoon|dopahar)\b/.test(t)) h = 14; else if (/\b(evening|shaam|sham)\b/.test(t)) h = 18; else if (/\b(tonight|night|raat)\b/.test(t)) h = 21;
  const [y, mo, d] = day.split('-').map(Number);
  let at = new Date(y, mo - 1, d, h, m);
  if (at <= now && !parseDue(text, now)) at = new Date(at.getTime() + 864e5); // "remind me at 8am" said after 8am means tomorrow
  return at.toISOString();
}
const stripRemind = (s) => s
  .replace(/\b(tomorrow|today|tonight|kal|aaj|in \d+ ?(min|mins|minutes|hour|hours|hr|hrs)|at\s*\d{1,2}([:.]\d{2})?\s*(am|pm)?|\d{1,2}([:.]\d{2})?\s*(am|pm)|(on|by|this|next)\s+\w+day|morning|evening|afternoon|subah|shaam|sham|raat)\b/gi, ' ')
  .replace(/\b(please\s+)?(remind me|reminder|yaad dila(na|o|de)?)\b/i, ' ')
  .replace(/\s+/g, ' ').trim().replace(/^(to|ki|that|about)\b\s*|^:\s*/i, '').trim();

export function playbookFor(kind) { const pb = PLAYBOOK[kind] || PLAYBOOK.note; return { next_action: pb.next, actions: pb.actions, priority: pb.priority, tags: pb.tags }; }

function kindFor(url, text) {
  const h = hostOf(url), p = pathOf(url), t = text.toLowerCase();
  if (!url) {
    if (/^\s*(decided|decision|i decided|final:|choose|chose|going with|ab se|maine decide)/i.test(text)) return 'decision';
    if (/^\s*(view|opinion|i think|i believe|mera view|mujhe lagta)/i.test(text)) return 'decision';
    if (/^\s*(idea|what if|build|startup|product idea|app idea|maybe i could)/i.test(text)) return 'idea';
    if (/^\s*(todo|to do|call|email|send|apply|fix|buy|pay|book|submit|reply|finish|write|update|krna|karna|bhejna|dekhna)\b/i.test(text) || /\b(krna hai|karna hai|by (mon|tue|wed|thu|fri|sat|sun)[a-z]*|before (mon|tue|wed|thu|fri|sat|sun)[a-z]*|need to|have to|must)\b/i.test(t)) return 'task';
    if (HIRING.test(text)) return 'lead';
    return 'note';
  }
  if (/linkedin\.com$/.test(h)) {
    if (/^\/(jobs|comm\/jobs)\//.test(p)) return 'job';
    if (/^\/in\//.test(p)) return 'person';
    if (/^\/company\//.test(p)) return /\/jobs/.test(p) ? 'job' : 'read';
    return HIRING.test(text) ? 'lead' : 'read';
  }
  if (h === 'lnkd.in') return HIRING.test(text) ? 'lead' : 'read';
  if (/upwork\.com$/.test(h)) return /\/(jobs|freelance-jobs|nx\/find-work)/.test(p) ? 'job' : 'read';
  if (JOB_HOSTS.test(h)) return 'job';
  if (/^(careers|jobs|apply)\./.test(h) || /\/(careers?|jobs?|openings|positions|join-us)(\/|$)/.test(p)) return 'job';
  if (MEET_HOSTS.test(h)) return 'meeting';
  if (DOC_HOSTS.test(h)) return 'doc';
  if (VIDEO_HOSTS.test(h)) return HIRING.test(text) ? 'lead' : 'learn';
  if (TOOL_HOSTS.test(h)) return 'tool';
  if (READ_HOSTS.test(h) || /\/(blog|posts?|article|news)\//.test(p)) return 'read';
  if (HIRING.test(text)) return 'lead';
  if (LEARNY.test(text)) return 'learn';
  return 'read';
}

/* One raw capture -> one or more items (a message with 3 links becomes 3 items). */
export function triage(raw, now = new Date()) {
  const text = String(raw || '').trim();
  if (!text) return [];
  const urls = extractUrls(text);
  const targets = urls.length ? urls : [''];
  const lines = text.split('\n');
  return targets.map(url => {
    // with several links, each link is judged by its own line, not the whole message
    const own = urls.length > 1 ? (lines.find(l => l.includes(url)) || url) : text;
    const remindAt = url ? null : parseRemind(own, now);
    const kind = remindAt ? 'task' : kindFor(url, own);
    const pb = PLAYBOOK[kind];
    const due = parseDue(own, now) ?? (pb.due == null ? null : addDays(pb.due, now));
    const plain = text.replace(URL_RE, '').trim();
    const what = remindAt ? stripRemind(plain) || plain : plain;
    const title = url ? niceTitle(url, own) : (what.split('\n')[0].replace(/^(idea|note|task|todo|build)\s*[:\-]\s*(?=\S)/i, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase()) || what).slice(0, 110);
    const next = remindAt ? (what.slice(0, 140) || 'Do it') : pb.next || (plain.length <= 140 ? plain : 'Do it, or give it a date');
    const tags = [...pb.tags];
    if (LEARNY.test(own) && kind !== 'learn') tags.push('learn');
    if (/\b(ai|llm|agent|rag|gpt|claude|gemini)\b/i.test(own)) tags.push('ai');
    if (/\b(java|spring|backend|api|sql|postgres)\b/i.test(own)) tags.push('backend');
    return {
      url, text: own, title, kind, // with several links, each item keeps only its own line
      source: detectSource(text, url),
      next_action: next,
      actions: pb.actions,
      priority: pb.priority,
      due: remindAt ? remindAt.slice(0, 10) : due,
      remind_at: remindAt,
      stage: kind === 'job' || kind === 'lead' ? 'saved' : null,
      status: kind === 'note' || kind === 'idea' || kind === 'decision' ? 'kept' : 'next',
      tags: [...new Set(tags)],
      why: url ? `Matched ${hostOf(url) || 'the link'} as ${kind}` : `Read the text as ${kind}`,
      by: 'rules',
    };
  });
}
