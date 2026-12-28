// The open line to Chief: sound goes out and comes back over one connection, so the answer begins at once and he stops when you speak.
// The server gives a pass for one talk; the key itself never comes to the browser.
const GATE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=';
const EAR = "registerProcessor('ear', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(640); this.n = 0; } process(i) { const c = i[0][0]; if (c) for (const x of c) { this.b[this.n++] = x; if (this.n === 640) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; } });";

export function makeLine({ open, carry, state, text }) {
  let on = false, ws = null, mic = null, ear = null, out = null, playing = new Set(), next = 0, quiet = 0, clock = 0, you = '', chief = '', ending = 0, hung = false;
  const can = !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.WebSocket);
  const b64 = (f) => { const p = new Int16Array(f.length); for (let i = 0; i < f.length; i++) p[i] = Math.max(-1, Math.min(1, f[i])) * 32767; let s = ''; for (const x of new Uint8Array(p.buffer)) s += String.fromCharCode(x); return btoa(s); };
  const say = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
  function hush() { for (const s of playing) { s.onended = null; try { s.stop(); } catch { /* it had ended */ } } playing.clear(); next = 0; }
  function play(d) {
    const raw = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), p = new Int16Array(raw.buffer, 0, raw.length >> 1); if (!p.length) return; const b = out.createBuffer(1, p.length, 24000), ch = b.getChannelData(0); for (let i = 0; i < p.length; i++) ch[i] = p[i] / 32768;
    const s = out.createBufferSource(); s.buffer = b; s.connect(out.destination); next = Math.max(next, out.currentTime + 0.04); s.start(next); next += b.duration; playing.add(s); state('speaking', 0.5); s.onended = () => { playing.delete(s); if (!playing.size && on) { quiet = performance.now(); state('listening', 0); } };
  }
  async function got(m) {
    const c = m.serverContent; quiet = performance.now();
    if (c?.interrupted) { hush(); state('listening', 0); }
    if (c?.inputTranscription?.text) { you += c.inputTranscription.text; chief = ''; text('you', you.trim()); }
    if (c?.outputTranscription?.text) { chief += c.outputTranscription.text; you = ''; text('chief', chief.trim()); }
    for (const p of c?.modelTurn?.parts || []) if (p.inlineData?.data) play(p.inlineData.data);
    if (c?.turnComplete) { chief = ''; you = ''; }
    for (const f of m.toolCall?.functionCalls || []) { const r = await carry(f.args || {}).then((x) => ({ result: x.say || 'started' }), (e) => ({ error: e.message })); say({ toolResponse: { functionResponses: [{ id: f.id, name: f.name, response: r }] } }); }
  }
  function stop() {
    if (!on) return; on = false; clearInterval(clock); hush(); const w = ws; ws = null; try { w?.close(); } catch { /* it had closed */ } mic?.getTracks().forEach((t) => t.stop()); ear?.close().catch(() => {}); out?.close().catch(() => {}); mic = ear = out = null; state('off');
  }
  /* 'ok' it runs · 'mic' no microphone · 'no' the line cannot be had, take the other way */
  async function start() {
    on = true; hung = false; you = chief = ''; state('connecting'); const mine = ++ending;
    out = new AudioContext({ sampleRate: 24000 }); ear = new AudioContext({ sampleRate: 16000 });
    const passing = open().catch(() => null); // both at once: the pass and the microphone
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch { stop(); return 'mic'; }
    try {
      const { pass, setup } = (await passing) || {}; if (!on || mine !== ending) return 'ok'; if (!pass) throw new Error('no pass');
      const s = (ws = new WebSocket(GATE + encodeURIComponent(pass))); s.binaryType = 'arraybuffer'; let ready; const up = new Promise((ok, no) => { ready = ok; setTimeout(() => no(new Error('late')), 7000); s.onclose = (e) => { no(new Error('closed ' + e.code)); if (ws === s) stop(); }; });
      let row = Promise.resolve(); s.onmessage = (e) => { const m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); if (m.setupComplete) return ready(); row = row.then(() => on && got(m)).catch(() => {}); };
      s.onopen = () => s.send(JSON.stringify({ setup })); await up; if (!on) return 'ok';
      const url = URL.createObjectURL(new Blob([EAR], { type: 'text/javascript' })); await ear.audioWorklet.addModule(url); URL.revokeObjectURL(url); if (!on) return 'ok';
      const node = new AudioWorkletNode(ear, 'ear'); ear.createMediaStreamSource(mic).connect(node); quiet = performance.now();
      node.port.onmessage = ({ data }) => { if (!on) return; say({ realtimeInput: { audio: { data: b64(data), mimeType: 'audio/pcm;rate=16000' } } }); if (!playing.size) { let v = 0; for (const x of data) v += x * x; state('listening', Math.min(1, Math.sqrt(v / data.length) * 9)); } };
      say({ realtimeInput: { text: 'The person has just called you. Greet them in half a sentence and say the one thing that matters most right now.' } });
      clock = setInterval(() => { if (!playing.size && performance.now() - quiet > 60_000) stop(); }, 2000); return 'ok'; // nobody speaks for a minute: hang up
    } catch { stop(); return hung ? 'ok' : 'no'; }
  }
  return { can, start, stop: () => { hung = true; stop(); }, get on() { return on; } };
}
