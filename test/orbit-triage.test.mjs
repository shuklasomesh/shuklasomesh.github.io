import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triage, parseDue, parseRemind, detectSource, extractUrls } from '../site/static/orbit/triage.js';

const NOW = new Date(2026, 11, 4); // Fri 4 Dec 2026
const one = (s) => triage(s, NOW)[0];

test('job boards become jobs with a decide-today action', () => {
  for (const u of [
    'https://www.linkedin.com/jobs/view/4012345678/',
    'https://www.naukri.com/job-listings-java-developer-123',
    'https://wellfound.com/jobs/123-backend',
    'https://jobs.lever.co/acme/abc',
    'https://boards.greenhouse.io/acme/jobs/1',
    'https://www.upwork.com/jobs/~01abc',
    'https://platform.uplers.com/talent/all-opportunities/HR1179603084598064',
    'https://careers.acme.com/role/42',
  ]) {
    const r = one(u);
    assert.equal(r.kind, 'job', u);
    assert.equal(r.stage, 'saved');
    assert.equal(r.priority, 1);
    assert.equal(r.due, '2026-12-04');
  }
});

test('a LinkedIn post about hiring is a lead, a plain one is reading', () => {
  assert.equal(one("We're hiring a Spring Boot dev, remote https://www.linkedin.com/posts/someone_hiring-123").kind, 'lead');
  assert.equal(one('https://www.linkedin.com/posts/someone_thoughts-on-rag-123').kind, 'read');
  assert.equal(one('https://www.linkedin.com/in/someone/').kind, 'person');
});

test('reels and videos are learning, repos are tools', () => {
  assert.equal(one('https://www.instagram.com/reel/C9xyz/').kind, 'learn');
  assert.equal(one('https://youtu.be/dQw4w9WgXcQ').kind, 'learn');
  assert.equal(one('https://github.com/anthropics/anthropic-sdk-typescript').kind, 'tool');
  assert.equal(one('https://medium.com/@x/some-post-abc').kind, 'read');
});

test('plain text: decisions, ideas, tasks, notes', () => {
  assert.equal(one('Decided: only remote roles with Java or AI').kind, 'decision');
  assert.equal(one('idea: WhatsApp bot for school fees').kind, 'idea');
  assert.equal(one('call Rahul about the contract tomorrow').kind, 'task');
  assert.equal(one('call Rahul about the contract tomorrow').due, '2026-12-05');
  assert.equal(one('the sky was nice today').kind, 'note');
});

test('a forwarded message with three links becomes three items', () => {
  const r = triage('Forwarded\nlook at these\nhttps://youtu.be/a https://github.com/x/y https://www.naukri.com/job-1', NOW);
  assert.deepEqual(r.map(x => x.kind), ['learn', 'tool', 'job']);
  assert.ok(r.every(x => x.source === 'whatsapp'));
});

test('due dates', () => {
  assert.equal(parseDue('do it by monday', NOW), '2026-12-07');
  assert.equal(parseDue('in 3 days', NOW), '2026-12-07');
  assert.equal(parseDue('deadline 20 dec', NOW), '2026-12-20');
  assert.equal(parseDue('nothing here', NOW), null);
});

test('helpers', () => {
  assert.deepEqual(extractUrls('see https://a.com/x, and https://b.com.'), ['https://a.com/x', 'https://b.com']);
  assert.equal(detectSource('', 'https://www.instagram.com/reel/x'), 'instagram');
  assert.equal(triage('   ').length, 0);
});

test('with several links, each link is judged by its own line', () => {
  const r = triage("Forwarded\nhiring: Java dev, remote https://www.linkedin.com/posts/acme_hiring-1\nhttps://www.instagram.com/reel/C9x/\nhttps://www.naukri.com/job-listings-java-developer-acme-123", NOW);
  assert.deepEqual(r.map(x => x.kind), ['lead', 'learn', 'job']);
  assert.match(r[2].title, /naukri\.com: job listings java developer acme/);
  assert.match(r[0].title, /hiring: Java dev/);
});

test('reminders: exact times in local time', () => {
  const at = (s) => { const d = new Date(parseRemind(s, new Date(2026, 11, 4, 10, 30))); return `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  assert.equal(at('remind me tomorrow 9am to call Rahul'), '5 9:00');
  assert.equal(at('remind me at 6:30 pm to send the invoice'), '4 18:30');
  assert.equal(at('remind me at 8am to stretch'), '5 8:00'); // 8am already passed today
  assert.equal(at('remind me in 20 minutes to check the build'), '4 10:50');
  assert.equal(at('kal shaam yaad dilana resume bhejna'), '5 18:00');
  assert.equal(parseRemind('just a thought'), null);
  const it = triage('remind me tomorrow 9am to follow up with Acme', new Date(2026, 11, 4, 10))[0];
  assert.equal(it.kind, 'task');
  assert.equal(it.next_action, 'follow up with Acme');
  assert.equal(it.due, '2026-12-05');
});

test('each link keeps only its own line as text, so one link does not colour another', () => {
  const r = triage('Forwarded\nhiring: Java dev https://www.linkedin.com/posts/acme_hiring-1\nhttps://www.instagram.com/reel/C9x/', NOW);
  assert.match(r[0].text, /hiring/);
  assert.equal(r[1].text, 'https://www.instagram.com/reel/C9x/');
  assert.equal(r[1].source, 'whatsapp', 'the forward still counts as the source');
});

test('shared from LinkedIn or Instagram: the same link twice is one thing, and the title is never the app\'s own words', () => {
  const li = triage('LinkedIn\nCheck out this post on LinkedIn: https://www.linkedin.com/posts/someone_hiring-activity-7000000000000000001-abcd?utm_source=share&utm_medium=member_android\nhttps://www.linkedin.com/posts/someone_hiring-activity-7000000000000000001-abcd?rcm=xyz', NOW);
  assert.equal(li.length, 1); assert.equal(li[0].title, 'LinkedIn post');
  const ig = triage('Check out this reel https://www.instagram.com/reel/C9x/?igsh=abc', NOW);
  assert.equal(ig.length, 1); assert.equal(ig[0].title, 'Instagram reel');
  assert.equal(extractUrls('https://youtu.be/abc?si=1 https://youtu.be/xyz?si=1').length, 2, 'two different videos stay two');
});

test('the idea box: a wish starts work, a reminder or a post goes to the drawer', async () => {
  const { isIdea } = await import('../site/static/orbit/idea.js');
  for (const t of ["An app where a tiffin owner counts tomorrow's boxes. Get me users", 'Find creators for my website, mysite.com', 'Mujhe backend developer ki job chahiye', 'i want to find creators for the fitness genre', 'Ek website banani hai jo Friday tak live ho', 'Something that helps farmers see mandi prices']) assert.equal(isIdea(t), true, t);
  for (const t of ['Call Ravi tomorrow 5pm', 'remind me to pay rent on Friday', 'Pay the website hosting tomorrow', 'submit form by friday', 'https://www.linkedin.com/posts/abc-1', 'nice reel for my app https://www.instagram.com/reel/abc/', 'https://example.com', 'milk']) assert.equal(isIdea(t), false, t);
});
