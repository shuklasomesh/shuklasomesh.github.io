// Telegram: the fastest way to get things into Orbit from a phone, and how reminders reach you.
// Share a reel or a job link to the bot, type a thought, or send a voice note. Only the owner's
// Telegram account is accepted. Long polling, so it works from a laptop or a VM with no public URL.
import { transcribeVoice } from './ai.mjs';

export function createTelegram({ cfg, repo, capture, ask, talk, log = () => {} }) {
  const base = cfg.telegramBase || 'https://api.telegram.org';
  const call = async (method, body) => {
    const r = await fetch(`${base}/bot${cfg.telegramToken}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(40000) });
    const j = await r.json(); if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`); return j.result;
  };
  const send = (text) => call('sendMessage', { chat_id: cfg.telegramOwner, text: text.slice(0, 4000), disable_web_page_preview: true });

  async function handle(msg) {
    if (!msg) return;
    const from = String(msg.from?.id || '');
    if (from !== String(cfg.telegramOwner)) {
      await call('sendMessage', { chat_id: msg.chat.id, text: `This bot is private. Your Telegram user id is ${from}.` });
      return;
    }
    const uid = await repo.firstUserId();
    if (!uid) return send('Create your Orbit account first, then send things here.');
    let text = String(msg.text || msg.caption || '').trim();

    if (/^\/(start|help)\b/.test(text)) {
      return send('Send me anything: a reel, a job link, a thought, or a voice note. I file it in Orbit.\n/ask <question> searches everything you saved\n/today shows what is due\n"remind me tomorrow 9am to ..." sets a reminder');
    }
    if (/^\/ask\b/.test(text)) {
      const r = await ask(text.replace(/^\/ask\s*/, ''));
      return send([r.answer || (r.found ? 'Found these:' : 'Nothing saved matches that yet.'), ...r.items.slice(0, 6).map((i) => '• ' + i.title)].join('\n'));
    }
    if (/^\/today\b/.test(text)) {
      const today = new Date().toISOString().slice(0, 10);
      const due = (await repo.list(uid)).filter((i) => !['done', 'archived', 'kept'].includes(i.status) && ((i.due && i.due <= today) || i.priority === 1)).slice(0, 12);
      return send(due.length ? 'Today:\n' + due.map((i) => `• ${i.title}\n  → ${i.next_action}`).join('\n') : 'Nothing due today.');
    }

    const voice = msg.voice || msg.audio || msg.video_note;
    if (voice) {
      const f = await call('getFile', { file_id: voice.file_id });
      const r = await fetch(`${base}/file/bot${cfg.telegramToken}/${f.file_path}`, { signal: AbortSignal.timeout(60000) });
      const bytes = Buffer.from(await r.arrayBuffer());
      const t = await transcribeVoice(cfg, { bytes, mime: voice.mime_type || (msg.video_note ? 'video/mp4' : 'audio/ogg') });
      text = [text, t.text].filter(Boolean).join('\n');
      if (!text) return send('I could not hear anything in that.');
    }
    if (!text) return send('Send a link, some text or a voice note.');
    if (talk && !/https?:\/\//.test(text) && !/^(save|remind|yaad)\b/i.test(text)) return send(await talk(uid, text)); // plain words go to Chief, a link is kept
    const made = await capture(uid, text, voice ? 'voice' : 'telegram');
    return send(made.map((i) => `Saved as ${i.kind}: ${i.title}\n→ ${i.next_action}${i.remind_at ? `\n⏰ ${new Date(i.remind_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`).join('\n\n'));
  }

  let offset = 0, stopped = false;
  async function loop() {
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { timeout: 25, offset, allowed_updates: ['message'] });
        for (const u of updates) { offset = u.update_id + 1; try { await handle(u.message); } catch (e) { log('telegram: ' + e.message); try { await send('Something went wrong: ' + e.message); } catch { /* ignore */ } } }
      } catch (e) { if (!stopped) { log('telegram poll: ' + e.message); await new Promise((r) => setTimeout(r, 5000)); } }
    }
  }
  return { start() { loop(); }, stop() { stopped = true; }, handle, send };
}

/* Every minute: send due reminders (Telegram if set up) and mark them sent. */
export function createReminders({ repo, telegram, notify, log = () => {} }) {
  async function tick(now = new Date()) {
    const due = await repo.dueReminders(now.toISOString());
    for (const r of due) {
      try {
        if (notify) await notify(r.user_id, { title: '⏰ ' + r.data.title, body: r.data.next_action || '', url: `/orbit/?item=${r.id}`, tag: 'rem-' + r.id, urgent: true });
        else if (telegram) await telegram.send(`⏰ ${r.data.title}\n→ ${r.data.next_action || ''}${r.data.url ? '\n' + r.data.url : ''}`);
      }
      catch (e) { log('reminder: ' + e.message); continue; }
      await repo.patchServer(r.user_id, r.id, { remind_sent_for: r.data.remind_at });
    }
    return due.length;
  }
  let t = null;
  return { tick, start() { t = setInterval(() => tick().catch((e) => log('reminders: ' + e.message)), 60000); }, stop() { clearInterval(t); } };
}
