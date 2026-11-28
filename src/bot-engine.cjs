/*!
 * somesh-bot engine. Rule-based, grounded in a profile dataset, no network needed.
 * Works in the browser (inlined) and in Node (module.exports at the bottom).
 *
 *   const bot = createSomeshBot({ kb, near, facts });
 *   let state = bot.initialState();
 *   const out = bot.reply('Do you know LangGraph?', state);
 *   // out = { html, text, src, chips, actions, state }
 *   state = out.state;
 *
 * Every answer comes from the dataset. If the dataset does not cover a question the bot says so
 * and sends the person to a human. It never invents experience.
 */
function createSomeshBot(data) {
  'use strict';
  const kb = data.kb || [];                 // [id, name, lens, level(P|H), proof, link, aliases[]]
  const near = data.near || [];             // [name, aliases[], note]
  const facts = data.facts || {};
  const email = data.email || 'someshshukla263@gmail.com';
  const links = Object.assign({
    upwork: 'https://www.upwork.com/freelancers/~017a42c79cd738dcf3',
    linkedin: 'https://www.linkedin.com/in/somesh-shuklaa',
    github: 'https://github.com/shuklasomesh',
    site: 'https://aicoworkerr.si',
  }, data.links || {});

  /* ---------- helpers ---------- */
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const aliasRe = a => new RegExp('(?<![a-z0-9])' + escRe(a) + '(?![a-z0-9])', 'i');
  const A = (href, text, ext) => '<a href="' + esc(href) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + esc(text) + '</a>';
  const strip = h => h.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  const list = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const LV = { P: 'in production', H: 'hands-on' };

  const KBX = kb.map(([id, name, lens, lv, proof, link, aliases]) => ({ id, name, lens, lv, proof, link, res: aliases.map(aliasRe) }));
  const NEARX = near.map(([name, aliases, note]) => ({ name, note, res: aliases.map(aliasRe) }));

  const EXTRA = {
    acunexa: ['acunexa', 'acu nexa', 'certified fresher', 'certified-fresher', 'training marketplace'],
    shikshasync: ['shikshasync', 'shiksha sync', 'shikshasync.in', 'school platform', 'school management'],
    teamvow: ['teamvow', 'team vow', 'embarko'],
    dharmsetu: ['dharmsetu', 'dharm setu', 'dharmsetu.org'],
    'automation galaxy': ['automation galaxy', 'automation studio'],
    'saffroot technologies website': ['saffroot', 'saffroot.com'],
    photoalbum: ['photoalbum', 'photo album', 'photo-album'],
    'aegis fraud detector': ['aegis', 'fraud detector', 'refund fraud'],
    'task flow pro': ['task flow', 'taskflow', 'task-flow'],
    'ai automation agents': ['hermes', 'automation agents'],
  };
  const PROJ = (facts.projects || []).map(p => {
    const key = p.name.toLowerCase();
    const al = [key].concat(EXTRA[key] || []);
    return { p, res: al.map(aliasRe) };
  });
  const SVC_ALIASES = [
    [/(whatsapp|wati|gupshup|twilio)/, 'WhatsApp campaigns'],
    [/(meta ads?|facebook ads?|instagram ads?|fb ads?)/, 'Meta Ads'],
    [/(open ?ai ads?|chat ?gpt ads?|ads in chat ?gpt)/, 'OpenAI Ads'],
    [/(deploy|deployment|devops|ci\/?cd|hosting|go live|server setup|vps)/, 'Deployment solutions'],
    [/(automation|automate|n8n|viasocket|zapier|make\.com|workflow)/, 'AI automations'],
    [/(agent|llm|rag\b|chatbot|chat bot|gpt|langgraph|langchain)/, 'AI agents and LLM apps'],
    [/(backend|api\b|apis\b|microservice|spring)/, 'Backends and APIs'],
    [/(whole product|end to end|end-to-end|mvp|product owner|from scratch)/, 'Whole products, end to end'],
  ];

  function analyze(text) {
    const t = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ';
    const hitsKB = KBX.filter(s => s.res.some(r => r.test(t)));
    const nearHits = NEARX.filter(s => s.res.some(r => r.test(t)));
    const n = hitsKB.length + nearHits.length;
    const pts = hitsKB.reduce((a, s) => a + (s.lv === 'P' ? 1 : 0.9), 0) + nearHits.length * 0.5;
    return { hitsKB, near: nearHits, n, score: n ? Math.round(pts / n * 100) : 0 };
  }
  function verdict(score) {
    return score >= 85 ? 'Strong match' : score >= 70 ? 'Good match' : 'Strong fundamentals, different stack';
  }

  /* ---------- canned answers (all derived from the dataset) ---------- */
  const availability = () => esc(facts.availability || 'Available now for freelance and contract work, remotely, on IST (UTC+5:30).').replace(email, '<b>' + email + '</b>');

  function projectCard(p, more) {
    const stack = (p.stack || []).length ? '<br><br><b>Stack:</b> ' + esc(p.stack.join(', ')) : '';
    const det = (p.details || []);
    const shown = more ? det.slice(3) : det.slice(0, 3);
    const body = shown.length ? '<br><br>' + shown.map(d => '• ' + esc(d)).join('<br>') : '';
    const head = more ? '' : '<b>' + esc(p.name) + '</b> (' + esc(p.status || 'Live') + '). ' + esc(p.summary) + (p.role ? '<br><i>' + esc(p.role) + '</i>' : '');
    return head + (more ? '' : stack) + body;
  }
  function projectsOverview() {
    const ps = (facts.projects || []).slice(0, 6);
    return 'Live and public work:<br>' + ps.map(p => '• <b>' + esc(p.name) + '</b>: ' + esc(p.summary.split('. ')[0].replace(/\.$/, ''))).join('<br>') + '<br><br>Ask about any of them by name, or see ' + A('#work', 'the case files') + '.';
  }
  function servicesOverview() {
    const m = facts.menu || [];
    return 'Here is what Somesh offers, and how deep each one goes:<br>' + m.map(s => '• <b>' + esc(s.name) + '</b> (' + esc(s.level) + ')').join('<br>') + '<br><br>Ask about any of them. ' + A('#menu', 'The full menu') + ' is on this page.';
  }
  function serviceAnswer(s) {
    const honest = /on request/i.test(s.level) ? ' This is offered on request rather than a headline skill, so ask him for a scoped plan first.' : '';
    return '<b>' + esc(s.name) + '</b> (' + esc(s.level) + '). ' + esc(s.text) + honest;
  }
  function gaps() {
    const names = near.map(n => n[0]);
    return 'Straight answer: these are <b>not</b> things he has shipped yet: ' + esc(list(names.slice(0, 12))) + '. The engineering underneath carries over, and for any of them he suggests a small paid trial on your real codebase so you can judge the ramp. Everything else on this page has proof behind it.';
  }
  const contactHtml = () => 'Email <b>' + email + '</b>, or use ' + A('#contact', 'the request builder') + '. Also on ' + A(links.linkedin, 'LinkedIn', 1) + ', ' + A(links.upwork, 'Upwork', 1) + ' and ' + A(links.github, 'GitHub', 1) + '.';
  function pitch() {
    return 'Short version: he ships. <b>AcuNexa</b> runs a payments and matching platform with idempotent webhooks and 671 tests, <b>ShikshaSync</b> is a live school system he founded (a government school uses it daily), <b>Teamvow</b> runs five AI agents, and the backend skills are proven in production, not just listed. Paste a job description and I will show the exact match.';
  }

  /* ---------- intake flow: turns a chat into a ready-to-send brief ---------- */
  const STEPS = [
    { key: 'need', ask: 'Great, let’s turn it into a brief he can reply to fast. <b>What do you want built or fixed?</b> One or two lines is enough.', chips: ['AI agent or chatbot', 'Backend or API', 'Automation', 'A whole product'] },
    { key: 'when', ask: 'When do you need it?', chips: ['This week', 'This month', 'Flexible'] },
    { key: 'budget', ask: 'Roughly what budget? A range is fine.', chips: ['Under $500', '$500 to $2,000', '$2,000+', 'Not sure yet'] },
    { key: 'who', ask: 'Last one: your name and the best email to reach you.', chips: [] },
  ];
  function startIntake(state) {
    const s = Object.assign({}, state, { intake: { step: 0, a: {} }, topic: null });
    return { html: STEPS[0].ask, chips: STEPS[0].chips.concat(['Cancel']), state: s };
  }
  function intakeStep(text, state) {
    const it = state.intake;
    if (/^(cancel|stop|nevermind|never mind|\/reset|exit)\b/i.test(text.trim())) {
      return { html: 'No problem, I dropped the brief. Ask me anything else.', chips: defaultChips(), state: Object.assign({}, state, { intake: null }) };
    }
    const a = Object.assign({}, it.a, { [STEPS[it.step].key]: text.trim().slice(0, 600) });
    if (it.step < STEPS.length - 1) {
      const next = it.step + 1;
      return { html: STEPS[next].ask, chips: STEPS[next].chips.concat(['Cancel']), state: Object.assign({}, state, { intake: { step: next, a } }) };
    }
    const body = 'Hi Somesh,\n\nI found you through your portfolio and would like to talk about a project.\n\nWhat I need: ' + a.need + '\nTimeline: ' + a.when + '\nBudget: ' + a.budget + '\nContact: ' + a.who + '\n\nThanks!';
    const subject = 'Project enquiry from your portfolio';
    return {
      html: 'Here is your brief. Send it and Somesh replies within a day, usually faster:<br><br><pre class="brief">' + esc(body) + '</pre>',
      chips: ['Ask something else'],
      actions: [
        { type: 'mailto', label: 'Open in my email app', href: 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body) },
        { type: 'copy', label: 'Copy brief', text: body },
      ],
      state: Object.assign({}, state, { intake: null }),
      src: 'Nothing is sent from this page. You choose where it goes.',
    };
  }

  /* ---------- chips ---------- */
  function defaultChips() { return ['What can you build for me?', 'Show your projects', 'Are you available?', 'What don’t you know?', 'Hire Somesh']; }
  function chipsFor(topic) {
    if (!topic) return defaultChips();
    if (topic.type === 'project') return ['Tell me more', 'What was his role?', 'Show other projects', 'Hire Somesh'];
    if (topic.type === 'service') return ['How does he work?', 'Is it compliant?', 'Get a quote', 'Show services'].filter(c => !(c === 'Is it compliant?' && !/whatsapp|ads/i.test(topic.name)));
    if (topic.type === 'skill') return ['Show proof', 'Any gaps?', 'Match my job description', 'Hire Somesh'];
    return defaultChips();
  }

  /* ---------- main entry ---------- */
  function reply(raw, prev) {
    const state = Object.assign({ intake: null, topic: null, turns: 0 }, prev || {});
    const text = String(raw || '').trim();
    const t = text.toLowerCase();
    state.turns = (state.turns || 0) + 1;
    const out = (o) => {
      o.state = Object.assign({}, state, o.state || {});
      o.chips = o.chips || chipsFor(o.state.topic);
      o.text = strip(o.html);
      return o;
    };

    if (!text) return out({ html: 'Ask me about his skills, projects, services or availability, or paste a job description.' });

    // in the middle of the intake flow
    if (state.intake) {
      const r = intakeStep(text, state);
      return out(r);
    }

    // slash commands
    if (t[0] === '/') {
      const cmd = t.split(/\s+/)[0];
      if (cmd === '/help') return out({ html: 'Try: <b>/projects</b>, <b>/services</b>, <b>/skills</b>, <b>/gaps</b>, <b>/rate</b>, <b>/contact</b>, <b>/hire</b> (builds a brief), or paste a job description for a match.' });
      if (cmd === '/projects') return out({ html: projectsOverview(), state: { topic: null } });
      if (cmd === '/services') return out({ html: servicesOverview(), state: { topic: null } });
      if (cmd === '/skills') return out({ html: skillsOverview() });
      if (cmd === '/gaps') return out({ html: gaps() });
      if (cmd === '/rate') return out({ html: rateAnswer() });
      if (cmd === '/contact') return out({ html: contactHtml() });
      if (cmd === '/hire') return out(startIntake(state));
      if (cmd === '/reset') return out({ html: 'Fresh start. What would you like to know?', state: { topic: null, intake: null } });
      return out({ html: 'I do not know that command. Type <b>/help</b> for the list.' });
    }

    // job description
    const looksLikeJD = text.length > 220 || /responsibilit|requirements?:|we are looking|you will |qualifications|must have|nice to have|job description/.test(t);
    if (looksLikeJD) {
      const r = analyze(text);
      if (r.n) {
        const top = r.hitsKB.slice(0, 6).map(s => '• ' + esc(s.name) + ' (' + LV[s.lv] + ')').join('<br>');
        const tr = r.near.length ? '<br><br>Transferable, not shipped yet: ' + esc(list(r.near.map(s => s.name))) + '.' : '';
        return out({
          html: '<b>' + verdict(r.score) + ', ' + r.score + '%.</b> ' + r.hitsKB.length + ' of ' + r.n + ' requirements are direct matches:<br>' + top + tr + '<br><br>The full breakdown is in ' + A('#match', 'the match section') + ', with a button to send it to Somesh.',
          src: 'Source: skills and projects on this page',
          actions: [{ type: 'match', label: 'Open the full match', text }],
          chips: ['Hire Somesh', 'What don’t you know?', 'Show proof'],
          state: { topic: { type: 'skill', name: r.hitsKB[0] ? r.hitsKB[0].name : 'match' } },
        });
      }
    }

    // follow-ups that lean on the last topic
    const topic = state.topic;
    if (topic && text.length < 60) {
      if (/^(tell me more|more|more details?|go on|continue|details|elaborate|and\??)\b/.test(t)) {
        if (topic.type === 'project') {
          const pr = PROJ.find(x => x.p.name === topic.name);
          if (pr) {
            const rest = projectCard(pr.p, true);
            return out({ html: rest ? rest.replace(/^<br><br>/, '') : 'That is everything I have on it. ' + (pr.p.url ? A(pr.p.url, 'Open the live site', 1) : ''), src: 'Source: case file on this page' });
          }
        }
        if (topic.type === 'skill') return out({ html: 'Ask me for the proof, any gaps, or paste a job description and I will map it line by line.' });
      }
      if (/(what was his role|his role|your role|role there)/.test(t) && topic.type === 'project') {
        const pr = PROJ.find(x => x.p.name === topic.name);
        if (pr) return out({ html: '<b>' + esc(pr.p.name) + ':</b> ' + esc(pr.p.role || 'Built by Somesh.') });
      }
      if (/(show other projects|other projects|another project)/.test(t)) return out({ html: projectsOverview(), state: { topic: null } });
      if (/^(show proof|proof)$/.test(t) && topic.type === 'skill') {
        const s = KBX.find(x => x.name === topic.name);
        if (s) return out({ html: esc(s.proof) + ' ' + A(s.link, 'See it in the work') });
      }
      if (/^(any gaps\??|gaps)$/.test(t)) return out({ html: gaps() });
      if (/^(how does he work\??|how do you work\??)$/.test(t)) return out({ html: 'Scope first, then a small fixed first step (a prototype or audit), then iterations with demos. You always see running software early. Updates in the open, no surprises. Start with ' + A('#contact', 'the request builder') + ' or type <b>/hire</b> here.' });
      if (/^is it compliant\??$/.test(t)) return out({ html: 'Yes, and that is the rule: WhatsApp goes through the official Business API to people who opted in, with approved templates. Ads follow each platform’s policies. He declines scraped lists and unsolicited bulk sending.' });
    }

    // greetings, thanks
    if (/^(hi|hey|hello|namaste|hii+|yo|good (morning|afternoon|evening))\b/.test(t) && text.length < 40) return out({ html: 'Hi! I answer from Somesh’s profile: skills, projects, services and availability. Paste a job description to see the match, or type <b>/help</b>.' });
    if (/^(thanks|thank you|thx|ty|great|awesome|cool|nice|ok(ay)?)\b/.test(t) && text.length < 40) return out({ html: 'Happy to help. Want a quick brief to send to Somesh? Type <b>/hire</b>.', chips: ['Hire Somesh', 'Show your projects'] });

    // start intake
    if (/^(hire somesh|get a quote|\/hire)$/.test(t) || /\b(i want to hire|i('d| would) like to hire|start a project|work with you|get started|i need (a|an|someone)|looking for (a|an) (developer|engineer)|can you (build|make|develop)|want to build)\b/.test(t)) {
      return out(startIntake(state));
    }

    // availability
    if (/\b(available|availability|notice period|when can (you|he) start|start date|open to work|bandwidth|how soon|turnaround|capacity)\b/.test(t)) {
      return out({ html: availability() + ' ' + A('#contact', 'Start here') + '.', src: 'Source: status on this page', state: { topic: null } });
    }
    // rates
    if (/\b(rates?|pricing|price|cost|charges?|budget|fees?|per hour|hourly|quote)\b/.test(t) && !/\bfee(l|d)/.test(t)) return out({ html: rateAnswer() });
    // timezone / location
    if (/\b(where (are|is)|location|located|based in|time ?zone|which country|which city|overlap|working hours|ist\b)/.test(t) && !analyze(text).hitsKB.length) {
      return out({ html: 'Somesh is in Indore, India, on IST (UTC+5:30). Remote, worldwide: easy overlap with Europe and the Middle East, flexible hours for US calls.', src: 'Source: about section' });
    }
    // contact
    if (/\b(contact|e-?mail|reach (you|him|out)|call (you|him|me)|book a call|meeting|talk to (you|him|somesh)|get in touch|linkedin|upwork|github|resume|cv)\b/.test(t)) {
      return out({ html: contactHtml() });
    }
    // gaps / honesty
    if (/(what (don.?t|do not|can.?t) you know|weak(ness)?|gaps?|not good at|limitations?|what (haven.?t|have not) you)/.test(t)) return out({ html: gaps() });
    // experience / education / certifications
    if (/\b(experience|years|senior|junior|background|education|degree|b\.?tech|college|qualification|certif)/.test(t) && !analyze(text).hitsKB.length) {
      const ex = (facts.experience || []).slice(0, 4).map(e => '• <b>' + esc(e.title) + '</b>, ' + esc(e.org) + ' (' + esc(e.when) + '): ' + esc(e.text)).join('<br>');
      return out({ html: ex ? 'Where he has worked:<br>' + ex + '<br><br>B.Tech in Computer Science, 2026. The best judge is the work: ' + A('#work', 'case files with live links') + '.' : 'See ' + A('#about', 'the about section') + '.', src: 'Source: about section' });
    }

    // a named project
    const pm = PROJ.find(x => x.res.some(r => r.test(' ' + t + ' ')));
    if (pm) return out({ html: projectCard(pm.p), src: 'Source: case file on this page', state: { topic: { type: 'project', name: pm.p.name } }, actions: pm.p.url ? [{ type: 'link', label: 'Open ' + pm.p.name, href: pm.p.url }] : [] });
    if (/\b(projects?|portfolio|work samples|case stud(y|ies)|what have you built|examples?|show (me )?(your )?work)\b/.test(t)) return out({ html: projectsOverview(), state: { topic: null } });

    // skills and technologies
    const r = analyze(text);
    if (r.hitsKB.length) {
      const first = r.hitsKB[0];
      const parts = r.hitsKB.slice(0, 4).map(s => '<b>' + esc(s.name) + ':</b> yes, ' + LV[s.lv] + '. ' + esc(s.proof));
      const nr = r.near.slice(0, 2).map(s => '<b>' + esc(s.name) + ':</b> not shipped yet. ' + esc(s.note));
      return out({ html: parts.concat(nr).join('<br><br>'), src: 'Source: skills on this page', state: { topic: { type: 'skill', name: first.name } } });
    }
    if (r.near.length) {
      return out({ html: r.near.slice(0, 3).map(s => '<b>' + esc(s.name) + ':</b> not something he has shipped yet. ' + esc(s.note)).join('<br><br>') + '<br><br>If it is central to the role, ' + A('#contact', 'ask him') + ' how he would approach it.', src: 'Honest answer from his profile', state: { topic: { type: 'skill', name: r.near[0].name } } });
    }

    // services
    if (/\b(services?|what can (you|he) (build|do)|what do (you|he) (do|offer)|offer|help me|build for me|why (should|would)|menu|specializ|speciali[sz]e)\b/.test(t)) {
      if (/why (should|would)/.test(t)) return out({ html: pitch() });
      return out({ html: servicesOverview(), state: { topic: null } });
    }
    for (const [re, name] of SVC_ALIASES) {
      if (re.test(t)) {
        const s = (facts.menu || []).find(m => m.name === name || m.name.replace(/,/g, '') === name.replace(/,/g, ''));
        if (s) return out({ html: serviceAnswer(s), src: 'Source: the build menu', state: { topic: { type: 'service', name: s.name } } });
      }
    }

    // "do you know X" for something not in the dataset: say so plainly
    const m = t.match(/(?:do you (?:know|use|have experience (?:with|in))|have you (?:used|worked with)|experience (?:with|in)|can you (?:do|work with))\s+([a-z0-9.+#\-\s]{2,30})\??$/);
    if (m) {
      return out({ html: 'I do not see <b>' + esc(m[1].trim()) + '</b> on his profile, so I will not claim it. If it matters for the role, ask him how he would approach it: ' + A('#contact', 'contact') + '.', src: 'Honest answer from his profile', chips: ['Any gaps?', 'Hire Somesh', 'Show your projects'] });
    }

    return out({ html: 'I only answer from Somesh’s profile, and that one is not covered. Try a skill, a project name, or <b>/help</b>. Or ask him directly: <b>' + email + '</b>.', chips: defaultChips() });
  }

  function rateAnswer() {
    return 'It depends on scope. Hourly and fixed-price both work, and he likes a small fixed first step so you can judge the work before committing. Type <b>/hire</b> and I will build a brief with your budget range, or use ' + A('#contact', 'the contact section') + '.';
  }
  function skillsOverview() {
    const g = (facts.skills || []).map(x => '<b>' + esc(x.group) + ':</b> ' + esc(x.items.slice(0, 8).join(', '))).join('<br><br>');
    return g || 'Ask me about a specific technology.';
  }

  function initialState() { return { intake: null, topic: null, turns: 0 }; }
  function greeting() {
    return { html: 'Hi, I’m Somesh’s profile assistant. Ask about his skills, projects or services, paste a job description for a match, or type <b>/hire</b> to build a brief for him.', chips: defaultChips() };
  }

  return { reply, analyze, initialState, greeting, defaultChips };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createSomeshBot };
