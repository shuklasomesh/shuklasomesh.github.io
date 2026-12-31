// One yes for the whole team. Asked once; after that they post, answer and mail by themselves, inside the numbers each of them has for a day.
// What it never covers: paying, passwords and codes, deleting, accepting terms, and Chief's daily LinkedIn post, which has its own switch in Grow.
export const yesOf = async (repo, uid) => repo.getSetting(uid, 'yes', null);
export async function setYes(ctx, uid, all) {
  const { repo } = ctx, free = await import('./free.mjs'), mg = await import('./mingle.mjs'), bw = await import('./browse.mjs'), mr = await import('./mailroom.mjs');
  await free.setHands(ctx, uid, all ? { on: true, fix: true, publish: true, share: true, talk: true, follow: true } : { on: false });
  await repo.setSetting(uid, 'mingle', mg.cleanSettings({ go: all, auto_reply: all }, await mg.settingsOf(ctx, uid)));
  await bw.setRules(repo, uid, { free: all });
  const m = await repo.getSetting(uid, 'mailroom', null); if (m) await repo.setSetting(uid, 'mailroom', mr.cleanSettings({ alone: all, pasted: all }, m));
  const br = await repo.getSetting(uid, 'bridge', null); if (br) await repo.setSetting(uid, 'bridge', mr.cleanBridge({ send: all }, br));
  await repo.setSetting(uid, 'yes', all ? 'all' : 'ask'); return { yes: all ? 'all' : 'ask' };
}
export async function yesRoute(ctx, { p, M, uid, json }) {
  if (p !== '/api/yes') return null;
  if (M === 'GET') return { status: 200, body: { yes: await yesOf(ctx.repo, uid) } };
  if (M === 'PUT') { const { yes } = await json(); return ['all', 'ask'].includes(yes) ? { status: 200, body: await setYes(ctx, uid, yes === 'all') } : { status: 400, body: { error: 'Yes or ask?' } }; } return null;
}
