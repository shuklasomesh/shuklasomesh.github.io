// One email -> one task, wherever it came from (google.mjs reads Gmail, mail-in.mjs takes what people forward).
// The key for "save from other apps" lives here too.

const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function ingestKey(repo, uid, { rotate = false } = {}) {
  let k = rotate ? null : await repo.getSetting(uid, 'ingest_key', null);
  if (!k) { k = 'ok_' + rand(); await repo.setSetting(uid, 'ingest_key', k); }
  return k;
}

/* One email -> one item. thread_id is what makes it arrive only once. */
export function emailItem(b) {
  const subject = String(b.subject || '(no subject)').slice(0, 200), from = String(b.from || '').slice(0, 200);
  return {
    url: /^https:\/\/mail\.google\.com\//.test(String(b.link || '')) ? String(b.link) : '',
    text: `Email from ${from}\nSubject: ${subject}\n\n${String(b.body || '').slice(0, 4000)}`,
    title: subject, source: 'gmail',
    email: { thread_id: String(b.thread_id || '').slice(0, 64), from, subject, date: String(b.date || '').slice(0, 40) },
  };
}
