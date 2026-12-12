// ATS check: how a job's screening (and the recruiter's keyword search) will see this resume.
// No AI and no made-up number: every point comes from a rule you can read below, and every missing skill
// is something the job text asks for. We never tell anyone to add a skill they don't have.
//
// What real ATS screening does (Greenhouse, Lever, Ashby, Workday): knockout questions (location, work
// permission, years, degree) and recruiters searching for exact terms. So the score weighs must-haves,
// the job's own wording, years and knockouts, and checks the resume can be read.

/* ---------------- the skill list: canonical name -> other ways people write it ---------------- */
const S = (name, ...aliases) => [name, aliases];
const SKILLS = [
  // languages
  S('JavaScript', 'js', 'es6', 'ecmascript'), S('TypeScript', 'ts'), S('Python'), S('Java'), S('Kotlin'), S('Go', 'golang'), S('Rust'),
  S('C++', 'cpp'), S('C#', 'csharp', '.net', 'dotnet', 'asp.net'), S('PHP'), S('Ruby'), S('Scala'), S('Swift'), S('Dart'), S('SQL'), S('Bash', 'shell scripting'),
  S('R language', 'r programming'), S('Solidity'), S('Elixir'), S('MATLAB'),
  // web and mobile
  S('React', 'react.js', 'reactjs'), S('Next.js', 'nextjs'), S('Vue', 'vue.js', 'vuejs'), S('Angular', 'angularjs'), S('Svelte'), S('Node.js', 'node', 'nodejs'),
  S('Express', 'express.js', 'expressjs'), S('NestJS', 'nest.js'), S('Django'), S('Flask'), S('FastAPI'), S('Spring Boot', 'spring', 'spring framework'), S('Rails', 'ruby on rails'),
  S('Laravel'), S('HTML', 'html5'), S('CSS', 'css3'), S('Tailwind', 'tailwindcss', 'tailwind css'), S('Redux'), S('GraphQL'), S('REST APIs', 'rest', 'restful', 'rest api', 'restful apis'),
  S('gRPC'), S('WebSockets', 'websocket'), S('React Native'), S('Flutter'), S('Android'), S('iOS'), S('Jetpack Compose'), S('SwiftUI'),
  // data stores and messaging
  S('PostgreSQL', 'postgres', 'psql'), S('MySQL'), S('MongoDB', 'mongo'), S('Redis'), S('Elasticsearch', 'elastic search', 'opensearch'), S('Cassandra'), S('DynamoDB'),
  S('SQLite'), S('Kafka', 'apache kafka'), S('RabbitMQ'), S('SQS'), S('Pub/Sub', 'pubsub'), S('Snowflake'), S('BigQuery'), S('Redshift'), S('ClickHouse'),
  S('Spark', 'apache spark', 'pyspark'), S('Airflow', 'apache airflow'), S('dbt'), S('Hadoop'), S('Databricks'), S('ETL', 'elt', 'data pipelines', 'data pipeline'),
  // cloud and devops
  S('AWS', 'amazon web services'), S('GCP', 'google cloud', 'google cloud platform'), S('Azure', 'microsoft azure'), S('Docker', 'containers'), S('Kubernetes', 'k8s'),
  S('Terraform'), S('Ansible'), S('Jenkins'), S('GitHub Actions'), S('GitLab CI'), S('CI/CD', 'ci cd', 'continuous integration', 'continuous delivery', 'continuous deployment'),
  S('Linux', 'unix'), S('Nginx'), S('Serverless', 'aws lambda', 'lambda functions', 'cloud functions'), S('Cloudflare Workers', 'cloudflare'), S('Prometheus'), S('Grafana'),
  S('Datadog'), S('Observability', 'monitoring', 'logging'), S('Microservices', 'microservice', 'service-oriented'), S('Distributed systems', 'distributed system'),
  S('System design'), S('Git', 'version control'),
  // AI and data science
  S('Machine learning', 'ml'), S('Deep learning'), S('LLMs', 'llm', 'large language models', 'generative ai', 'genai', 'gen ai'), S('RAG', 'retrieval augmented generation', 'retrieval-augmented generation'),
  S('NLP', 'natural language processing'), S('Computer vision'), S('PyTorch'), S('TensorFlow'), S('scikit-learn', 'sklearn'), S('Pandas'), S('NumPy'),
  S('LangChain'), S('Vector databases', 'vector database', 'pinecone', 'pgvector', 'weaviate', 'qdrant'), S('Prompt engineering'), S('MLOps'), S('Statistics', 'statistical'),
  S('A/B testing', 'ab testing', 'experimentation'), S('Data analysis', 'data analytics', 'analytics'), S('Excel', 'advanced excel', 'spreadsheets'), S('Power BI', 'powerbi'),
  S('Tableau'), S('Looker'),
  // testing and quality
  S('Unit testing', 'unit tests', 'tdd', 'test-driven'), S('JUnit'), S('Jest'), S('Pytest'), S('Cypress'), S('Playwright'), S('Selenium'), S('Automation testing', 'test automation'),
  // security and payments
  S('OAuth', 'oauth2', 'openid connect', 'oidc'), S('JWT'), S('Security', 'application security', 'appsec'), S('Payments', 'payment', 'payment gateway', 'upi', 'razorpay', 'stripe'),
  S('Webhooks', 'webhook'),
  // product, design, business
  S('Figma'), S('UI design', 'ui/ux', 'ux design', 'user interface design'), S('User research'), S('Product management', 'product roadmap', 'roadmapping'),
  S('Agile', 'scrum', 'kanban'), S('Jira'), S('Stakeholder management', 'stakeholders'), S('SEO', 'search engine optimization'), S('Content marketing'),
  S('Performance marketing', 'paid ads', 'google ads', 'meta ads', 'facebook ads'), S('Salesforce'), S('HubSpot'), S('CRM'), S('B2B sales', 'b2b'), S('Lead generation'),
  S('Customer success'), S('Financial modelling', 'financial modeling'), S('Accounting'), S('Tally'), S('GST'), S('Communication', 'communication skills'),
];

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/* "Go" and "C++" style names need care: whole words only, and the short ambiguous ones are case-sensitive */
const SOFT = new Set(['Communication']);
const CASED = new Set(['Go', 'Swift', 'Rust', 'Dart', 'Spring', 'R']);
const MATCHERS = SKILLS.map(([name, aliases]) => {
  const forms = [name, ...aliases];
  const pats = forms.map((f) => {
    const body = escRe(f).replace(/\\ /g, '[\\s-]?');
    return { form: f, re: new RegExp(`(?<![\\w+#.])${body}(?![\\w+#])`, CASED.has(f) ? '' : 'i') };
  });
  return { name, pats };
});
/* "Go" alone is too common in English. Count it only when it sits next to tech words. */
const goOk = (text, idx) => /\b(golang|grpc|microservices?|backend|services?|java|python|rust|kubernetes|in go|go developer|go engineer)\b/i.test(text.slice(Math.max(0, idx - 80), idx + 80));

/* every skill a text mentions, with the exact words it used */
export function findSkills(text = '') {
  const t = String(text);
  const out = new Map();
  for (const m of MATCHERS) {
    for (const p of m.pats) {
      const hit = p.re.exec(t);
      if (!hit) continue;
      if (m.name === 'Go' && p.form === 'Go' && !goOk(t, hit.index)) continue;
      if (!out.has(m.name)) out.set(m.name, { name: m.name, as: hit[0] });
      break;
    }
  }
  return out;
}

/* ---------------- the job post: must-haves, nice-to-haves, years, knockouts ---------------- */
const NICE_HEAD = /(nice[\s-]to[\s-]have|bonus|preferred|good to have|plus if|would be a plus|added advantage|desirable|brownie points|extra credit)/i;
const MUST_HEAD = /(requirements?|must[\s-]have|qualifications?|what you('|’)ll need|what we('|’)re looking for|you (have|bring|should have)|who you are|skills required|about you|minimum|basic qualifications|eligibility)/i;
const OTHER_HEAD = /(about (us|the company|the team)|benefits|perks|what we offer|why join|our values|equal opportunity|compensation|salary range|life at)/i;

export function splitJob(text = '') {
  const lines = String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let mode = 'body'; const parts = { must: [], nice: [], body: [], other: [] };
  for (const l of lines) {
    const isHead = l.length < 90 && !/[.;]$/.test(l);
    if (isHead && NICE_HEAD.test(l)) { mode = 'nice'; continue; }
    if (isHead && MUST_HEAD.test(l)) { mode = 'must'; continue; }
    if (isHead && OTHER_HEAD.test(l)) { mode = 'other'; continue; }
    // one line that says "nice to have: X, Y" counts as nice even inside a must section
    (NICE_HEAD.test(l) && l.length < 240 ? parts.nice : parts[mode]).push(l);
  }
  return { must: parts.must.join('\n'), nice: parts.nice.join('\n'), body: parts.body.join('\n'), structured: parts.must.length > 0 };
}

export function yearsAsked(text = '') {
  const re = /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?(?:\+\s*)?(?:years?|yrs?)(?:'|’)?\s*(?:of\s+)?(?:[\w/+#.-]+\s+){0,4}?(?:experience|exp\b|in\s|working|building|of\s)/gi;
  let min = null, max = null, m;
  while ((m = re.exec(text))) {
    const a = +m[1], b = m[2] ? +m[2] : null;
    if (a > 25) continue;
    if (min == null || a > min) { min = a; max = b; } // the biggest stated floor is the real bar
  }
  return min == null ? null : { min, max };
}

const KNOCKOUTS = [
  { re: /(authori[sz]ed to work in (the )?(us|u\.s\.|united states|uk|canada|eu|europe|australia))|(us citizens? only)|(must be a (us )?citizen)/i, kind: 'work permit', text: 'Asks for permission to work in a specific country' },
  { re: /(no|not able to|unable to|cannot|can't|do not) (offer |provide )?(visa )?sponsor/i, kind: 'visa', text: 'No visa sponsorship' },
  { re: /security clearance|clearance required/i, kind: 'clearance', text: 'Needs a security clearance' },
  { re: /(fluent|fluency|native|proficien\w*) (in )?(german|french|spanish|japanese|mandarin|dutch|portuguese|italian|korean|arabic)/i, kind: 'language', text: 'Asks for a language beyond English' },
  { re: /(bachelor'?s|master'?s|b\.?tech|b\.?e\.?|m\.?tech|degree) (degree )?(in [\w\s,/]+)?(is )?(required|mandatory)/i, kind: 'degree', text: 'A degree is required' },
];

/* ---------------- the resume ---------------- */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
function parseWhen(when = '', now = new Date()) {
  const s = String(when).toLowerCase();
  const pts = [...s.matchAll(/(?:(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s*)?((?:19|20)\d{2})|(present|current|now|till date|ongoing)/g)];
  const dates = pts.map((p) => (p[3] ? now.getFullYear() * 12 + now.getMonth() : +p[2] * 12 + (p[1] ? MONTHS[p[1].slice(0, 3)] ?? 0 : 0)));
  if (!dates.length) return null;
  const a = Math.min(...dates), b = dates.length > 1 ? Math.max(...dates) : a + 6; // a lone year counts as half a year
  return [a, Math.max(b, a + 1)];
}
export function resumeYears(resume = {}, now = new Date()) {
  const spans = (resume.experience || []).map((e) => parseWhen(e.when, now)).filter(Boolean).sort((x, y) => x[0] - y[0]);
  let months = 0, end = -Infinity;
  for (const [a, b] of spans) { const s = Math.max(a, end); if (b > s) months += b - s; end = Math.max(end, b); }
  return Math.round((months / 12) * 10) / 10;
}
export function resumeText(r = {}) {
  return [r.headline, r.summary, ...(r.skills || []).map((s) => `${s.label}: ${s.items}`),
    ...(r.experience || []).flatMap((e) => [`${e.role} ${e.org}`, ...(e.bullets || [])]),
    ...(r.projects || []).map((p) => `${p.name} ${p.text}`), ...(r.education || []).map((e) => `${e.degree} ${e.school}`), r.certs].filter(Boolean).join('\n');
}
/* where in the resume a skill shows up: a bullet under a real job beats a line in the skills list */
function whereIs(resume, name) {
  const m = MATCHERS.find((x) => x.name === name); const has = (t) => m.pats.some((p) => p.re.test(t || ''));
  for (const e of resume.experience || []) if ((e.bullets || []).some(has) || has(e.role)) return { where: `${e.role}${e.org ? ' at ' + e.org : ''}`, strong: true };
  for (const p of resume.projects || []) if (has(p.text) || has(p.name)) return { where: `project ${p.name}`, strong: true };
  if (has(resume.summary) || has(resume.headline)) return { where: 'summary', strong: false };
  for (const s of resume.skills || []) if (has(s.items)) return { where: 'skills list', strong: false };
  if (has(resume.certs)) return { where: 'certifications', strong: false };
  return null;
}

/* job title words that should match the resume's roles */
const TITLE_STOP = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'staff', 'principal', 'ii', 'iii', 'iv', 'i', 'the', 'and', 'of', 'for', 'a', 'an', '-', '–', 'manager', 'associate', 'intern', 'head', 'remote', 'india', 'team']);
const TITLE_SYN = { developer: 'engineer', dev: 'engineer', sde: 'engineer', swe: 'engineer', programmer: 'engineer', 'back-end': 'backend', 'front-end': 'frontend', 'full-stack': 'fullstack', server: 'backend', web: 'frontend', ml: 'machine', ai: 'machine', analyst: 'analyst' };
const SPECIALTY = new Set(['security', 'support', 'solutions', 'sales', 'data', 'machine', 'devops', 'sre', 'reliability', 'qa', 'test', 'testing', 'mobile', 'android', 'ios', 'embedded', 'hardware', 'firmware', 'network', 'deployment', 'services', 'customer', 'success', 'consultant', 'design', 'designer', 'product', 'analytics', 'research', 'marketing', 'finance', 'legal', 'recruiter', 'recruiting']);
const RELATED = { fullstack: ['backend', 'frontend'], backend: ['fullstack', 'platform', 'api'], frontend: ['fullstack', 'ui'], software: ['backend', 'fullstack', 'platform'] };
export const titleWords = (t = '') => String(t).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/full[\s-]stack/g, 'fullstack').replace(/back[\s-]end/g, 'backend').replace(/front[\s-]end/g, 'frontend')
  .split(/[^a-z0-9+#.]+/).filter((w) => w && !TITLE_STOP.has(w)).map((w) => TITLE_SYN[w] || w);
export function titleFit(jobTitle, roles = []) {
  const jw = new Set(titleWords(jobTitle)); if (!jw.size) return 0;
  let best = 0;
  const near = (w) => jw.has(w) || (RELATED[w] || []).some((x) => jw.has(x));
  for (const r of roles) { const rw = [...new Set(titleWords(r))]; if (!rw.length) continue; const hit = rw.filter(near).length; best = Math.max(best, hit / Math.max(1, Math.min(rw.length, jw.size))); }
  // "Support Engineer" or "Security Engineer" is a different job from "Software Engineer", even though both say engineer
  const mine = new Set(roles.flatMap((r) => titleWords(r)));
  if ([...jw].some((w) => SPECIALTY.has(w) && !mine.has(w))) best *= 0.5;
  return Math.min(1, best);
}
export const levelOf = (title = '') => /\b(intern|internship|trainee|apprentice)\b/i.test(title) ? 'intern' : /\b(fresher|graduate|new grad|entry[\s-]level|junior|jr\.?)\b/i.test(title) ? 'junior'
  : /\b(principal|staff|distinguished|director|vp|head of|architect)\b/i.test(title) ? 'staff' : /\b(senior|sr\.?|lead|iii|iv)\b/i.test(title) ? 'senior' : 'mid';

/* ---------------- the check ---------------- */
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export function atsCheck({ resume = {}, jd = '', title = '', location = '', prefs = {}, now = new Date() } = {}) {
  const jdText = String(jd || ''); const rText = resumeText(resume);
  const job = splitJob(jdText);
  // soft skills are real, but not words a recruiter types into the search box: never "missing"
  const hard = (m) => { for (const k of SOFT) m.delete(k); return m; };
  const jobAll = hard(findSkills(jdText)); const mine = findSkills(rText);
  let mustSet = job.structured ? hard(findSkills(job.must)) : jobAll;
  const niceSet = hard(findSkills(job.nice));
  for (const k of niceSet.keys()) if (job.structured) mustSet.delete(k);
  if (job.structured && mustSet.size < 2) mustSet = new Map([...jobAll].filter(([k]) => !niceSet.has(k)));
  const extra = [...jobAll.keys()].filter((k) => !mustSet.has(k) && !niceSet.has(k));

  const row = (name, asJob) => { const w = mine.has(name) ? whereIs(resume, name) : null; return { skill: name, job_says: asJob, you_say: mine.get(name)?.as || '', where: w?.where || '', strong: !!w?.strong }; };
  // "Java or Go", "AWS/GCP/Azure", "one of React, Vue": one requirement, met by any of them
  const alt = new Map();
  for (const line of (job.structured ? job.must : jdText).split('\n')) {
    if (!/\bor\b|\/|\bone of\b|\bany of\b|\beither\b|\bsimilar\b/i.test(line)) continue;
    const g = [...findSkills(line).keys()].filter((k) => mustSet.has(k)); if (g.length < 2) continue;
    const had = g.find((k) => mine.has(k)); if (had) for (const k of g) if (k !== had) alt.set(k, had);
  }
  for (const k of alt.keys()) mustSet.delete(k);
  const must = [...mustSet.entries()].map(([k, v]) => ({ ...row(k, v.as), ...(alt.size && [...alt.values()].includes(k) ? { instead_of: [...alt].filter(([, h]) => h === k).map(([o]) => o) } : {}) }));
  const nice = [...niceSet.entries(), ...extra.map((k) => [k, jobAll.get(k)])].map(([k, v]) => row(k, v.as));
  const mustHave = must.filter((x) => x.you_say), mustMiss = must.filter((x) => !x.you_say);
  const niceHave = nice.filter((x) => x.you_say);

  // the words recruiters type in the search box: same skill, written differently
  const mirror = [...mustHave, ...niceHave].filter((x) => x.job_says.toLowerCase() !== x.you_say.toLowerCase())
    .map((x) => ({ skill: x.skill, job_says: x.job_says, you_say: x.you_say }));
  const listOnly = mustHave.filter((x) => !x.strong).map((x) => x.skill);

  const asked = yearsAsked(jdText); const yours = resumeYears(resume, now);
  const roles = [resume.headline, ...(resume.experience || []).map((e) => e.role), ...(prefs.roles || [])].filter(Boolean);
  const tFit = title ? titleFit(title, roles) : null;
  const knock = KNOCKOUTS.filter((k) => k.re.test(jdText)).map(({ kind, text }) => ({ kind, text }));
  if (knock.some((k) => k.kind === 'degree') && (resume.education || []).some((e) => /(bachelor|master|b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|m\.?\s?tech|mca|bca|degree|phd|engineering)/i.test(e.degree))) knock.splice(knock.findIndex((k) => k.kind === 'degree'), 1);
  const lvl = levelOf(title);
  if (asked && yours + 0.5 < asked.min) knock.push({ kind: 'years', text: `Asks for ${asked.min}+ years; your resume shows about ${yours}` });
  else if (!asked && lvl === 'staff' && yours < 6) knock.push({ kind: 'years', text: `A ${title.match(/principal|staff|director|architect|head of|vp/i)?.[0] || 'senior'} role; your resume shows about ${yours} years` });

  // can a parser read it
  const contact = (resume.contact || []).join(' ');
  const format = [
    { ok: /@/.test(contact), text: 'Email in the contact line' },
    { ok: /\d{8,}|\+\d/.test(contact.replace(/[\s-]/g, '')), text: 'Phone number in the contact line' },
    { ok: (resume.experience || []).every((e) => !!parseWhen(e.when, now)), text: 'Dates on every job (month and year)' },
    { ok: (resume.skills || []).length > 0, text: 'A skills section, so keyword search finds you' },
    { ok: (resume.experience || []).some((e) => (e.bullets || []).some((b) => /\d/.test(b))), text: 'At least one bullet with a number (users, %, time saved)' },
    { ok: rText.length > 600 && rText.length < 9000, text: 'Length a recruiter reads in one go' },
  ];

  // score: each part out of its weight, written down so the person can see why
  // a post with no skills we can read is not a match we can vouch for: half marks, low confidence
  const blind = !jobAll.size;
  const mustPts = must.length ? (mustHave.reduce((a, x) => a + (x.strong ? 1 : 0.75), 0) / must.length) * 45 : 12;
  const nicePts = nice.length ? (niceHave.length / nice.length) * 10 : blind ? 3 : 6;
  const yearPts = asked ? Math.max(0, Math.min(1, (yours + 0.5) / asked.min)) * 15 : 12;
  const titlePts = tFit == null ? 10 : tFit * 15;
  const fmtPts = (format.filter((f) => f.ok).length / format.length) * 15;
  const knockPts = Math.min(30, knock.length * 15);
  const score = Math.max(0, Math.min(100, Math.round(mustPts + nicePts + yearPts + titlePts + fmtPts - knockPts)));
  const band = knock.some((k) => ['work permit', 'clearance', 'visa'].includes(k.kind)) ? 'blocked' : score >= 75 ? 'strong' : score >= 60 ? 'good' : score >= 45 ? 'stretch' : 'weak';

  const fixes = [];
  for (const m of mirror.slice(0, 4)) fixes.push(`Write "${m.job_says}" the way the job does (your resume says "${m.you_say}"). Recruiters search for the exact word.`);
  for (const s of listOnly.slice(0, 3)) fixes.push(`${s} is only in your skills list. If you used it at work or in a project, say so in that bullet.`);
  if (mustMiss.length) fixes.push(`Missing from your resume: ${mustMiss.slice(0, 5).map((x) => x.skill).join(', ')}. Add one only if it is true; otherwise say how you'd close the gap in your note.`);
  for (const f of format.filter((x) => !x.ok).slice(0, 2)) fixes.push('Add: ' + f.text.toLowerCase() + '.');

  return {
    score, band, confidence: blind || !must.length ? 'low' : must.length >= 3 ? 'high' : jdText.length > 400 ? 'medium' : 'low',
    parts: [
      { name: 'Must-haves', got: Math.round(mustPts), of: 45, note: must.length ? `${mustHave.length} of ${must.length} in your resume` : 'Could not read the must-haves (skills outside what Orbit knows); read the post yourself' },
      { name: 'Experience', got: Math.round(yearPts), of: 15, note: asked ? `They ask ${asked.min}${asked.max ? '–' + asked.max : '+'} years; you have about ${yours}` : `About ${yours} years; the post names no number` },
      { name: 'Job title', got: Math.round(titlePts), of: 15, note: tFit == null ? 'No title to compare' : tFit >= 0.75 ? 'Your roles match the title' : tFit >= 0.4 ? 'Partly matches your roles' : 'Different from your past roles' },
      { name: 'Readable resume', got: Math.round(fmtPts), of: 15, note: `${format.filter((f) => f.ok).length} of ${format.length} checks pass` },
      { name: 'Nice-to-haves', got: Math.round(nicePts), of: 10, note: nice.length ? `${niceHave.length} of ${nice.length}` : 'None listed' },
      ...(knock.length ? [{ name: 'Knockouts', got: -knockPts, of: 0, note: knock.map((k) => k.text).join('; ') }] : []),
    ],
    must: { have: mustHave, missing: mustMiss }, nice: { have: niceHave, missing: nice.filter((x) => !x.you_say) },
    mirror, knockouts: knock, years: { asked, yours }, level: lvl, format, fixes,
    keyword_coverage: pct(mustHave.length + niceHave.length, must.length + nice.length),
  };
}
