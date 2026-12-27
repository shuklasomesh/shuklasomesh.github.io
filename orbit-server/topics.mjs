// aicoworkerr is its own first customer: its website is looked after the way any other website here is.
// What Writer answers next on the blog, one every three days. Each is one question people type, and each is something the app can do today.
// `page` is the one page of ours that fits; `not` is what another article already covers.
export const TOPICS = [
  { ask: 'where can i use ai in my small business', title: 'Where AI helps in a small business, and where a person should stay', page: '/build/', not: 'who is accountable for AI work, and approval steps' },
  { ask: 'ai voice agent for small business what can it do', title: 'What a voice agent can take over in a small business, and what it should hand to you', page: '/build/', not: 'setting up a website chat with voice. Say plainly that our own chat with a voice works on websites and that we do not offer phone calls yet' },
  { ask: 'automation or ai agent which one do i need', title: 'Automation or AI agent? A two-minute way to choose', page: '/build/', not: 'approval gates for agents' },
  { ask: 'website works without www but not with www', title: 'Your website opens without www but not with it? The five-minute fix', page: '/check/', not: 'why a website has no visitors in general' },
  { ask: 'whatsapp link preview not showing image', title: 'Your link shows no picture on WhatsApp? Find the cause and fix it', page: '/check/', not: 'why a website has no visitors in general' },
  { ask: 'how to know if my idea is worth building', title: 'Is your idea worth building? Find out from five people before you build', page: '/orbit/', not: 'how to choose between many ideas' },
  { ask: 'message to influencer for collaboration sample', title: 'What to write to a creator you want to work with, with samples', page: '/orbit/', not: 'how to find creators' },
  { ask: 'how to submit new website to google', title: 'How to tell Google about a new website, step by step', page: '/check/', not: 'repairing a React or Lovable site' },
  { ask: 'how to get first client as a freelancer with no portfolio', title: 'Your first freelance client when you have no portfolio yet', page: '/orbit/', not: 'searching forums for people with a problem' },
  { ask: 'how to write instructions for an ai assistant', title: 'Write a job description for your AI, not a prompt', page: '/hire/', not: 'who is accountable for AI work' },
  { ask: 'client not replying how to follow up', title: 'The client went quiet: what to write, and when to stop', page: '/orbit/', not: 'first messages to strangers' },
  { ask: 'website title and description examples small business', title: 'Page titles and descriptions that make people click, with examples', page: '/check/', not: 'technical faults of a website' },
  { ask: 'how to get feedback on my app from strangers', title: 'How to get honest feedback on your app from people you do not know', page: '/orbit/', not: 'getting the first users' },
  { ask: 'how to write a linkedin post about my product', title: 'A launch post for LinkedIn that is about the reader', page: '/orbit/', not: 'launching on Hacker News or Product Hunt' },
  { ask: 'one page website vs multiple pages seo', title: 'One page or many? What a small website really needs', page: '/check/', not: 'indexing problems' },
  { ask: 'saved posts never look at them again', title: 'You save posts and never open them again. Turn them into something', page: '/orbit/', not: 'choosing between ideas' },
  { ask: 'how to answer the same customer questions again and again', title: 'Ten questions make up most of your messages. Answer them once', page: '/orbit/', not: 'setting up a website chat' },
  { ask: 'questions to ask first users of an app', title: 'What to ask your first users, and what never to ask', page: '/orbit/', not: 'where to find the first users' },
  { ask: 'how to match resume with job description', title: 'Compare your resume with a job description before you apply', page: '/orbit/', not: 'anything about freelancing' },
];
/* a link to a page of ours that does not exist becomes plain words */
export function realLinks(md, known, base) {
  return String(md).replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)\)/g, (all, t, u) => { let x; try { x = new URL(u, base); } catch { return t; } if (x.host !== new URL(base).host) return all; const at = x.pathname.replace(/\/?$/, '/'); return ['/', '/orbit/', '/check/', '/hire/', '/build/'].includes(at) || known.includes(x.origin + at) ? `[${t}](${at}${x.hash})` : t; });
}
