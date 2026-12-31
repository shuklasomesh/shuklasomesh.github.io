// Which coworker takes a job, from one sentence in English, Hindi or both. Decided here, on the page: nothing typed is sent anywhere.
// The first line that fits wins, so the special ones stand before the general ones. Nobody fits: a new coworker gets made.
const L = [
  ['penny', /unpaid|udhaar|udhar|owe[sd]? me|payment (due|pending|remind)|pending payment|remind.*(pay|bill)|baaki paisa|उधार|बकाया|पैसे? (बाकी|नहीं)/i, 'I find who still owes you.', ['penny', 'inbox']],
  ['orbit', /\b(job|jobs|naukri|resume|cv|interview|internship|vacancy|hiring manager)\b|नौकरी|इंटरव्यू|रिज्यूम/i, 'I look for roles that fit and prepare the application.', ['orbit', 'inbox']],
  ['chief', /hackathon|हैकाथॉन/i, 'I find them, and the team builds the project.', ['chief', 'builder', 'browser']],
  ['browser', /freelanc|fiverr|upwork|\bbid\b|proposal|फ्रीलांस/i, 'I write the offers. You say yes, they go out.', ['radar', 'browser']],
  ['browser', /competitor|what .*(others|rivals)|my business|insight|report on|कॉम्पिटिटर|बिज़?नेस/i, 'I look at your business every morning and bring three things to do.', ['browser', 'writer', 'patch']],
  ['bridge', /(on|from) paper|register book|companies (that|which|who)|offline business|go online|excel sheet|रजिस्टर|कागज|कागज़/i, 'I find companies that still work on paper.', ['bridge', 'builder', 'inbox']],
  ['relay', /chat ?bot|answer .*(customer|visitor|question|enquir)|customer support|reply to .*(customer|enquir)|whatsapp.*(answer|reply)|जवाब/i, 'I answer them, day and night, from your notes.', ['relay', 'inbox']],
  ['patch', /(fix|repair|check|audit|broken|slow|bug|error).*(site|website|page|code|repo|app|\.\w{2,})|website.*(slow|broken|check)|ठीक कर/i, 'I find what is broken and write the repair.', ['patch', 'writer']],
  ['radar', /(find|get|need|bring).*(client|customer|people|lead|user|buyer|creator|influencer)|ग्राहक|क्लाइंट|customer (dhund|chahiye)|client (dhund|chahiye)/i, 'I find people who are asking for it right now.', ['radar', 'browser', 'inbox']],
  ['mingle', /comment|conversation|communit|discussion|join in|कमेंट/i, 'I join the talks where it helps.', ['mingle', 'browser']],
  ['browser', /promot|tell (people|everyone)|post .*(on|to)|share .*(on|to)|instagram|facebook|linkedin|reddit|\bx\b|twitter|youtube|threads|प्रमोट|पोस्ट|प्रचार/i, 'I open your sites and post, in different words for each.', ['writer', 'browser', 'inbox']],
  ['writer', /article|blog|write|seo|rank|google|caption|script|लिख|ब्लॉग/i, 'I write what people search for.', ['writer', 'browser']],
  ['builder', /(make|build|create|need|want|design).*(app|page|website|site|tool|form|calculator|shop|store|game|landing)|\b(app|website|page) (where|for|that)|ऐप|वेबसाइट|बना/i, 'I make it. You get a link today.', ['builder', 'writer', 'browser']],
  ['inbox', /remind|e-?mail|mails?\b|calendar|follow.?up|to-?do|meeting|याद दिला|मेल/i, 'I keep track of it and remind you.', ['inbox']],
];
export function match(job) {
  const s = String(job || '').trim(); if (s.length < 4) return null;
  for (const [id, re, line, who] of L) if (re.test(s)) return { id, line, who };
  return { id: 'custom', line: 'Nobody does this yet. I get made for it.', who: ['custom'] };
}
/* where the job is handed in: the browser's own page for work on websites, the desk for the rest, /hire/ for a new coworker */
export function placeFor(m, job) {
  const j = encodeURIComponent(String(job).trim().slice(0, 400));
  if (!m || m.id === 'custom') return '/hire/#job=' + j;
  return (['browser', 'mingle', 'chief'].includes(m.id) ? '/orbit/browser.html#job=' : '/orbit/#job=') + j;
}
