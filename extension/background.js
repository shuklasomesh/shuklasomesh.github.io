// One tab, one list of steps. Each step opens the right form, fills it in and waits. Save is always pressed by the person.
importScripts('page.js');
const LINKEDIN = 'https://www.linkedin.com/in/me/', GITHUB = 'https://github.com/settings/profile';
const START = { headline: LINKEDIN, about: LINKEDIN, banner: LINKEDIN, photo: LINKEDIN, bio: GITHUB };
const get = async () => (await chrome.storage.session.get('job')).job || null;
const put = (job) => (job ? chrome.storage.session.set({ job }) : chrome.storage.session.remove('job'));
const clean = (steps) => (Array.isArray(steps) ? steps : []).filter((s) => START[s?.kind] && typeof s.value === 'string' && s.value).slice(0, 5)
  .map((s) => ({ kind: s.kind, value: s.value.slice(0, 5_000_000) }));

chrome.runtime.onMessage.addListener((m, sender, reply) => { handle(m, sender).then(reply, (e) => reply({ error: e.message })); return true; });
async function handle(m, sender) {
  if (m.type === 'fill') {
    if (!sender.url?.startsWith('https://aicoworkerr.si/orbit/profile.html')) return { error: 'Start this from aicoworkerr.' };
    const steps = clean(m.steps); if (!steps.length) return { error: 'There is nothing to fill in.' };
    const tab = await chrome.tabs.create({ url: 'about:blank' });
    await put({ tab: tab.id, steps, i: 0 });
    await chrome.tabs.update(tab.id, { url: START[steps[0].kind] });
    return {};
  }
  const job = await get(); if (!job || sender.tab?.id !== job.tab) return {};
  if (m.type === 'stop') { await put(null); return {}; }
  if (m.type === 'next') {
    job.i++; if (job.i >= job.steps.length) { await put(null); return { done: true }; }
    await put(job); await chrome.tabs.update(job.tab, { url: START[job.steps[job.i].kind] });
  }
  return {};
}

chrome.tabs.onRemoved.addListener(async (id) => { const job = await get(); if (job?.tab === id) await put(null); });
let busy = false; // the browser tells us several times about one page
chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  if (tab.status !== 'complete' || (!change.status && !change.url)) return;
  const job = await get(); if (!job || job.tab !== id || busy) return;
  const step = job.steps[job.i], url = tab.url || '';
  if (!/^https:\/\/(www\.linkedin\.com|github\.com\/settings)\//.test(url)) return;
  const at = { step: job.i + 1, of: job.steps.length, kind: step.kind };
  const run = (func, args, world = 'ISOLATED') => chrome.scripting.executeScript({ target: { tabId: id }, world, func, args });
  busy = true;
  try {
    if (job.filled === job.i) { if (change.status) { await run(panel, [at]); await run(said, [step.kind, { after: true }]); } return; } // saved or reloaded: only show the way on
    if (step.kind !== 'bio') {
      const me = url.match(/^https:\/\/www\.linkedin\.com\/in\/([^/?#]+)/)?.[1]; if (!me || me === 'me') return; // a sign-in page, or still on the way
      // LinkedIn's forms need the person's own address, which /in/me/ turns into
      const form = { headline: 'edit/intro/', about: 'edit/forms/summary/new/' }[step.kind];
      if (form && !url.includes('/edit/')) { await chrome.tabs.update(id, { url: `https://www.linkedin.com/in/${me}/${form}` }); return; }
    }
    await put({ ...job, filled: job.i });
    await run(panel, [at]);
    const r = await run(fill, [step.kind, step.value], 'MAIN').then((x) => x[0]?.result, () => null);
    await run(said, [step.kind, r || { ok: false }]);
  } catch { /* the tab went away in the middle */ } finally { busy = false; }
});
