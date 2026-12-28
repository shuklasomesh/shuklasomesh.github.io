// The open line to Discord. Commands arrive by webhook, but "@bot, when do you open?" only arrives over a connection
// that stays open. One line serves every server. On Cloudflare it lives in one Durable Object whose alarm is the
// heartbeat; the local server runs the same class on a timer. If the line is down, /ask still works.
import { dc, dcApp, discordEvent, discordBusy } from './relay-places.mjs';

const BASE = 1 | (1 << 9) | (1 << 12); // servers, their messages, private messages
const MORE = (1 << 1) | (1 << 15); // new members, and the words of messages that do not mention the bot
const FATAL = { 4004: 'Discord no longer accepts the bot token. Open the Discord setup and paste the new one.', 4010: 'Discord closed the connection for good (4010).', 4011: 'The bot is in too many servers for one connection.', 4012: 'Discord closed the connection for good (4012).', 4013: 'Discord closed the connection for good (4013).' };

export class DiscordLine {
  constructor({ ctx, load, save, socket, now }) { Object.assign(this, { ctx, load, save, now: now || Date.now, socket: socket || ((u) => new WebSocket(u)) }); this.ws = null; this.s = null; this.beat = 41_250; this.acked = true; this.lastBeat = 0; this.wait = 0; this.tries = 0; this.work = new Set(); }
  delay() { return Math.max(1000, this.ws ? this.lastBeat + this.beat - this.now() : Math.max(5000, this.wait - this.now())); }
  async why(why) { const o = await this.ctx.repo.firstUserId(); await this.ctx.repo.setSetting(o, 'dc_gate', why ? { ...why, at: new Date(this.now()).toISOString() } : null); }
  /* called by the clock: opens the line when it is needed, keeps it alive, closes it when nobody needs it. False = nothing left to do */
  async tick(force) {
    this.s ||= (await this.load()) || {}; if (force) { this.drop(); this.s = {}; this.wait = 0; this.tries = 0; } if (!(await discordBusy(this.ctx))) { this.drop(); return false; } if (this.s.dead) return false;
    if (this.ws) { if (this.now() - this.lastBeat < this.beat - 2000) return true; if (!this.acked) { this.ctx.log?.('discord line: no answer, opening again'); this.drop(); } else { this.acked = false; this.lastBeat = this.now(); this.send(1, this.s.seq ?? null); await this.save(this.s); return true; } }
    if (this.now() < this.wait) return true; await this.open(); return true;
  }
  drop() { const w = this.ws; this.ws = null; try { w?.close(4000, 'again'); } catch { /* already closed */ } }
  send(op, d) { try { this.ws?.send(JSON.stringify({ op, d })); } catch { /* the close event follows */ } }
  later(ms) { this.wait = this.now() + ms; }
  async open() {
    this.app = await dcApp(this.ctx); if (!this.app) return; this.later(Math.min(300_000, 5000 * 2 ** this.tries++)); let url = this.s.resume;
    if (!this.s.session || !url) { const g = await dc(this.ctx, this.app.token, '/gateway/bot').catch(() => null); if (g?.status === 401) return this.dead(4004); if (!g?.ok || !g.j.url) return; if (g.j.session_start_limit?.remaining < 5) return this.later(Math.min(3600e3, g.j.session_start_limit.reset_after || 3600e3)); url = g.j.url; this.s = { base: this.s.base }; }
    let ws; try { ws = this.socket(url.replace(/\/?$/, '/') + '?v=10&encoding=json'); } catch (e) { this.ctx.log?.('discord line: ' + e.message); return; } this.ws = ws; this.acked = true; this.lastBeat = this.now(); this.beat = 41_250;
    ws.addEventListener('message', (e) => { if (this.ws === ws) this.hear(e.data).catch((x) => this.ctx.log?.('discord line: ' + x.message)); }); ws.addEventListener('close', (e) => { if (this.ws === ws) this.shut(e.code); }); ws.addEventListener('error', () => { if (this.ws === ws) this.ws = null; });
  }
  async dead(code) { this.s = { dead: code }; await this.save(this.s); await this.why({ why: FATAL[code] }); }
  shut(code) {
    this.ws = null; if (FATAL[code]) return this.track(this.dead(code)); if (code === 4014) { this.s = { base: true }; this.wait = 0; this.tries = 0; return this.track(this.why({ why: 'Chosen channels and welcomes are off: switch on "Server Members Intent" and "Message Content Intent" on the Bot page in Discord, then save the setup again.' }).then(() => this.open())); }
    if (code === 4007 || code === 4009) this.s = { base: this.s.base };
  }
  track(p) { const q = Promise.resolve(p).catch((e) => this.ctx.log?.('discord line: ' + e.message)).finally(() => this.work.delete(q)); this.work.add(q); return q; }
  async hear(raw) {
    const m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); if (m.s != null) this.s.seq = m.s;
    if (m.op === 10) { this.beat = m.d.heartbeat_interval; this.lastBeat = this.now(); return this.s.session ? this.send(6, { token: this.app.token, session_id: this.s.session, seq: this.s.seq ?? null }) : this.send(2, { token: this.app.token, intents: this.s.base ? BASE : BASE | MORE, properties: { os: 'linux', browser: 'aicoworkerr', device: 'aicoworkerr' }, presence: { status: 'online', afk: false, since: null, activities: [{ name: 'Type /check and a website', type: 4, state: 'Type /check and a website' }] } }); }
    if (m.op === 11) { this.acked = true; return; } if (m.op === 1) { this.lastBeat = this.now(); return this.send(1, this.s.seq ?? null); } if (m.op === 7) { this.drop(); this.later(1000); return; } if (m.op === 9) { this.drop(); if (!m.d) this.s = { base: this.s.base }; this.later(3000); return; } if (m.op !== 0) return;
    if (m.t === 'READY') { this.s = { base: this.s.base, session: m.d.session_id, resume: m.d.resume_gateway_url, me: m.d.user.id, seq: m.s }; this.tries = 0; await this.save(this.s); if (!this.s.base) await this.why(null); return; } if (m.t === 'RESUMED') { this.tries = 0; return; }
    if (['MESSAGE_CREATE', 'GUILD_CREATE', 'GUILD_MEMBER_ADD', 'GUILD_DELETE'].includes(m.t)) await this.track(discordEvent(this.ctx, m.t, m.d, this.s.me));
  }
}

/* On Cloudflare. setup(env) comes from worker.mjs, so both share one way of building the app */
export const gateClass = (setup) => class DiscordGate {
  constructor(state, env) { this.state = state; const { agent } = setup(env); this.line = new DiscordLine({ ctx: agent, load: () => state.storage.get('line'), save: (s) => state.storage.put('line', s) }); }
  async run(force) { const on = await this.line.tick(force).catch((e) => { console.log('discord line: ' + e.message); return true; }); if (on) await this.state.storage.setAlarm(Date.now() + this.line.delay()); else await this.state.storage.deleteAlarm(); }
  async fetch(req) { await this.run(new URL(req.url).pathname === '/again'); return new Response('ok'); }
  async alarm() { await this.run(); }
};
/* On the local server */
export function localGate(ctx) {
  let t = null, stopped = false, kept = null; const line = new DiscordLine({ ctx, load: async () => kept, save: async (s) => { kept = s; }, socket: ctx.cfg.discordSocket }); const run = async (force) => { clearTimeout(t); if (stopped) return; const on = await line.tick(force).catch((e) => { ctx.log?.('discord line: ' + e.message); return true; }); clearTimeout(t); if (on && !stopped) { t = setTimeout(run, line.delay()); t.unref?.(); } };
  return { line, wake: run, stop: () => { stopped = true; clearTimeout(t); line.drop(); } };
}
