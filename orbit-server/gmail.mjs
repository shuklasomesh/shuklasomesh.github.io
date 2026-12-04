// Gmail, through a small Google Apps Script that runs in the owner's own Google account:
// starred (or "orbit"-labelled) emails come into Orbit, and email drafts Orbit prepares appear in Gmail Drafts.
// No Google Cloud project, no OAuth app: the script runs as the owner, with Google's own consent screen.

const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function ingestKey(repo, uid, { rotate = false } = {}) {
  let k = rotate ? null : await repo.getSetting(uid, 'ingest_key', null);
  if (!k) { k = 'ok_' + rand(); await repo.setSetting(uid, 'ingest_key', k); }
  return k;
}

export function appsScript(apiBase, key) {
  return `// Orbit for Gmail. Paste into script.google.com (New project), then run "install" once and allow access.
// Star an email (or label it "orbit") and it shows up in Orbit within 10 minutes.
// Email drafts you send from Orbit appear in your Gmail Drafts; nothing is ever sent for you.
const ORBIT = '${apiBase}';
const KEY = '${key}';
const QUERY = '(is:starred OR label:orbit) newer_than:30d -label:orbit-saved';

function install() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(10).create();
  sync();
}

function sync() { sendToOrbit(); makeDrafts(); }

function call(path, method, body) {
  return UrlFetchApp.fetch(ORBIT + path, {
    method: method, contentType: 'application/json', headers: { 'x-orbit-key': KEY },
    payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true,
  });
}

function sendToOrbit() {
  var label = GmailApp.getUserLabelByName('orbit-saved') || GmailApp.createLabel('orbit-saved');
  GmailApp.search(QUERY, 0, 20).forEach(function (th) {
    var m = th.getMessages().pop();
    var r = call('/api/gmail/in', 'post', {
      thread_id: th.getId(), subject: m.getSubject(), from: m.getFrom(), date: m.getDate().toISOString(),
      body: m.getPlainBody().slice(0, 6000), link: 'https://mail.google.com/mail/u/0/#all/' + th.getId(),
    });
    if (r.getResponseCode() < 300) th.addLabel(label);
  });
}

function makeDrafts() {
  var r = call('/api/gmail/drafts', 'get');
  if (r.getResponseCode() !== 200) return;
  var done = [];
  JSON.parse(r.getContentText()).forEach(function (d) { GmailApp.createDraft(d.to || '', d.subject || '', d.body || ''); done.push(d.id); });
  if (done.length) call('/api/gmail/drafts/ack', 'post', { ids: done });
}
`;
}

/* One email from the script -> one Orbit item (once per Gmail thread). */
export function emailItem(b) {
  const subject = String(b.subject || '(no subject)').slice(0, 200), from = String(b.from || '').slice(0, 200);
  return {
    url: /^https:\/\/mail\.google\.com\//.test(String(b.link || '')) ? String(b.link) : '',
    text: `Email from ${from}\nSubject: ${subject}\n\n${String(b.body || '').slice(0, 4000)}`,
    title: subject, source: 'gmail',
    email: { thread_id: String(b.thread_id || '').slice(0, 64), from, subject, date: String(b.date || '').slice(0, 40) },
  };
}

/* Drafts waiting for the script. */
export async function queueDraft(repo, uid, d) {
  const q = await repo.getSetting(uid, 'gmail_drafts', []);
  const draft = { id: 'd' + rand().slice(0, 12), to: String(d.to || '').slice(0, 200), subject: String(d.subject || '').slice(0, 200), body: String(d.body || '').slice(0, 8000), item_id: d.item_id || null, at: new Date().toISOString() };
  q.push(draft); await repo.setSetting(uid, 'gmail_drafts', q.slice(-50));
  return draft;
}
export async function takeDrafts(repo, uid) { return repo.getSetting(uid, 'gmail_drafts', []); }
export async function ackDrafts(repo, uid, ids) {
  const q = await repo.getSetting(uid, 'gmail_drafts', []);
  await repo.setSetting(uid, 'gmail_drafts', q.filter((d) => !ids.includes(d.id)));
}
