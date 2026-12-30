// Profile: no phone or email reaches a public profile, nothing is written from nothing, and GitHub gets it only when connected.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { bare, write, profileRoute } from '../profile-kit.mjs';
const repo = (resume) => ({ getResume: async () => resume, getSetting: async (_, k, d) => d, settingsLike: async () => [] });
test('phones and emails are taken out, years and numbers stay', () => {
  assert.equal(bare('a@b.co +91 98765 43210 since 2024 - 2026, 120 users').replace(/\s+/g, ' ').trim(), 'since 2024 - 2026, 120 users');
});
test('it writes from what was told and cleans what comes back', async () => {
  let sent = ''; const ctx = { repo: repo({ summary: 'x', contact: ['z@q.in'] }), profileThink: async (c) => (sent = c, { headline: 'Dev me@x.in', about: 'a', experience: 'e', bio: 'b'.repeat(300), readme: '# Hi' }) };
  const o = await write(ctx, 1, {}); assert.doesNotMatch(sent, /z@q\.in/); assert.equal(o.headline, 'Dev'); assert.equal(o.bio.length, 160);
  await assert.rejects(write({ repo: repo(null) }, 1, {}), /Paste your resume/);
});
test('the README is refused without GitHub', async () => {
  const r = await profileRoute({ repo: repo(null) }, { p: '/api/profile-kit/readme', M: 'POST', uid: 1, json: async () => ({ readme: 'x' }) });
  assert.equal(r.status, 409);
});
