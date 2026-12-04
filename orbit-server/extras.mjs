// Endpoints shared by the Node server and the Cloudflare Worker: Gmail in/out and "Do it" plans.
// Each returns { status, body }; the servers only translate requests and responses.
import { ingestKey, appsScript, emailItem, queueDraft, takeDrafts, ackDrafts } from './gmail.mjs';
import { triage } from '../site/static/orbit/triage.js';

/* Calls from the Gmail script carry the owner's ingest key instead of a sign-in token. */
export async function gmailKeyed(repo, { path, method, key, body, enqueue }) {
  const uid = key && /^ok_[0-9a-f]{48}$/.test(key) ? await repo.userByIngestKey(key) : null;
  if (!uid) return { status: 401, body: { error: 'bad key' } };
  await repo.setSetting(uid, 'gmail_seen', new Date().toISOString());

  if (path === '/api/gmail/in' && method === 'POST') {
    const e = emailItem(body || {});
    if (!e.text.trim()) return { status: 400, body: { error: 'empty email' } };
    const existing = (await repo.list(uid)).find((i) => i.email?.thread_id && i.email.thread_id === e.email.thread_id);
    if (existing) return { status: 200, body: { ok: true, id: existing.id, duplicate: true } };
    const rules = triage(`${e.email.subject}\n${e.email.from}`)[0] || {};
    const item = {
      ...rules, ...e, id: crypto.randomUUID(), url: e.url, kind: rules.kind || 'task', status: 'inbox',
      done_steps: [], created_at: new Date().toISOString(), by: 'rules',
    };
    await repo.insertServer(uid, item);
    await enqueue(uid, item.id);
    return { status: 201, body: { ok: true, id: item.id } };
  }
  if (path === '/api/gmail/drafts' && method === 'GET') return { status: 200, body: await takeDrafts(repo, uid) };
  if (path === '/api/gmail/drafts/ack' && method === 'POST') { await ackDrafts(repo, uid, [].concat(body?.ids || []).map(String)); return { status: 200, body: { ok: true } }; }
  return { status: 404, body: { error: 'not found' } };
}

/* Signed-in calls. */
export async function gmailSetup(repo, uid, apiBase, { rotate = false } = {}) {
  const key = await ingestKey(repo, uid, { rotate });
  return { status: 200, body: { script: appsScript(apiBase, key), last_seen: await repo.getSetting(uid, 'gmail_seen', null), waiting_drafts: (await takeDrafts(repo, uid)).length } };
}
export async function gmailDraft(repo, uid, body) {
  if (!String(body?.subject || '').trim() && !String(body?.body || '').trim()) return { status: 400, body: { error: 'the draft is empty' } };
  return { status: 201, body: await queueDraft(repo, uid, body) };
}
