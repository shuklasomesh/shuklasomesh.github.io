// A spoken talk in the browser: it listens until you stop speaking, sends what you said, says the answer, and listens again.
// Kept as ONE function without imports, because its text is also sent to chat pages on other people's websites.
export function makeTalk({ send, state, fail }) {
  let on = false, stream = null, ac = null, rec = null, frame = 0;
  const can = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.speechSynthesis);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /* one utterance per sentence: browsers cut long ones off in the middle */
  async function speak(text) {
    const parts = String(text || '').replace(/https?:\/\/\S+/g, ' the link on the screen ').replace(/[*_#`>]/g, '').match(/[^.!?\u0964\n]+[.!?\u0964]?/g) || [];
    const lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN'; let vs = speechSynthesis.getVoices(); if (!vs.length) { await wait(250); vs = speechSynthesis.getVoices(); }
    const mine = vs.filter((v) => v.lang.replace('_', '-') === lang); const voice = mine.find((v) => /natural|online|google/i.test(v.name)) || mine[0] || vs.find((v) => v.lang.startsWith(lang.slice(0, 2)));
    for (const p of parts) { if (!on || !p.trim()) continue; await new Promise((ok) => { const u = new SpeechSynthesisUtterance(p.trim()); u.lang = lang; if (voice) u.voice = voice; const t = setTimeout(ok, 4000 + p.length * 130); u.onend = u.onerror = () => { clearTimeout(t); ok(); }; speechSynthesis.speak(u); }); }
  }
  /* records one turn. It ends a second after the voice does; nothing said for ten seconds ends the talk */
  function turn() {
    return new Promise((ok) => {
      const chunks = []; const an = ac.createAnalyser(); an.fftSize = 1024; const src = ac.createMediaStreamSource(stream); src.connect(an); const buf = new Float32Array(an.fftSize);
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t)); rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 });
      let began = performance.now(), spoke = 0, last = 0, floor = 0.01; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => { clearInterval(frame); src.disconnect(); rec = null; ok(spoke > 250 && on ? new Blob(chunks, { type: (chunks[0]?.type || type || 'audio/webm').split(';')[0] }) : null); };
      rec.start(250);
      frame = setInterval(() => { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; const v = Math.sqrt(s / buf.length), t = performance.now(); if (t - began < 300) floor = Math.max(0.006, Math.min(0.03, v)); const loud = v > Math.max(0.014, floor * 2.2);
        if (loud) { spoke += 50; last = t; } state('listening', Math.min(1, v * 9)); if (rec?.state === 'recording' && ((spoke > 250 && t - last > 1100) || (spoke <= 250 && t - began > 10000) || t - began > 45000)) rec.stop(); }, 50);
    });
  }
  function stop() { on = false; clearInterval(frame); try { rec?.state === 'recording' && rec.stop(); } catch { /* it had stopped */ } window.speechSynthesis?.cancel(); stream?.getTracks().forEach((t) => t.stop()); ac?.close?.().catch(() => {}); stream = ac = null; state('off'); }
  async function start() {
    if (on) return stop(); on = true; speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); // phones only speak later when it began with a press
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch { on = false; state('off'); return fail('The microphone is not allowed here. Allow it in the browser and press again.'); }
    ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume?.().catch(() => {});
    while (on) { const blob = await turn(); if (!on) break; if (!blob) { stop(); break; } state('thinking'); let r; try { r = await send(blob); } catch (e) { stop(); return fail(e.message); } if (!on) break; if (r) { state('speaking'); await speak(r); } }
  }
  return { can, start, stop, speak: async (t) => { on = true; state('speaking'); await speak(t); if (on) stop(); }, get on() { return on; } };
}
