// The application desk: one job, three short steps (is it worth it, what you send, send it), with the proof next to each.
export function makeDesk(k) {
  const { $, $$, esc, api, toast, copy } = k; const d = $('#kit'), body = $('#kit-body');
  const ul = (xs) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const BAR = (m) => `<div class="match" role="img" aria-label="Match for this job: ${m.before} with your usual resume, ${m.after} with the tailored one"><div><span>Your usual resume</span><i style="--w:${m.before}%"></i><b>${m.before}</b></div><div class="now"><span>Tailored for this job</span><i style="--w:${m.after}%"></i><b>${m.after}</b></div></div>`;
  async function open(i, { jd, fresh } = {}) {
    d.dataset.id = i.id; if (!d.open) d.showModal();
    body.innerHTML = `<p class="dk-who">Orbit is preparing</p><h2>${esc(i.title)}</h2><ol class="kit-progress">${['Reading the job', 'Checking it against your resume', 'Rewording your resume for it'].map((s, n) => `<li data-n="${n}">${s}</li>`).join('')}</ol><p class="muted">About a minute. Close this if you like; it stays on the job.</p>`;
    let n = i.review && !jd ? 2 : 0; const tick = () => $$('.kit-progress li', d).forEach((li) => (li.className = +li.dataset.n < n ? 'ok' : +li.dataset.n === n ? 'on' : '')); tick(); const t = setInterval(() => { if (n < 2) { n++; tick(); } }, 8000);
    try {
      const r = await api(`/api/items/${i.id}/kit`, { method: 'POST', body: JSON.stringify({ jd_text: jd || undefined, fresh: !!fresh }) }); clearInterval(t);
      i.review = r.review; i.resume_version = r.resume_version; i.kit = { resume_version: r.resume_version }; if (i.status === 'inbox') i.status = 'next'; await k.store.put(i); k.refreshCard(i.id);
      if (d.open && d.dataset.id === i.id) step(i, r, (i.timeline || []).some((e) => e.type === 'applied') ? 2 : 0);
    } catch (x) {
      clearInterval(t); const need = x.message === 'add your master resume first';
      body.innerHTML = `<h2>${need ? 'Orbit needs your resume first' : 'That did not finish'}</h2><p>${need ? 'Give it your resume once. Every application after this one is ready in about a minute.' : esc(x.message)}</p><div class="row">${need ? '<a class="btn accent" href="/orbit/resume.html">Add your resume</a>' : '<button class="btn accent" id="dk-again">Try again</button>'}</div>`;
      if ($('#dk-again')) $('#dk-again').onclick = () => open(i, { jd, fresh });
    }
  }
  async function step(i, r, at) {
    const v = r.review || {}, m = r.match, applied = (i.timeline || []).some((e) => e.type === 'applied'); const yes = { apply: 'Yes, apply.', stretch: 'A stretch, but worth a try.', skip: 'Orbit would skip this one.' }[v.verdict] || 'Your call.';
    const tabs = `<ol class="dk-steps">${['Worth it?', 'What you send', 'Send it'].map((l, n) => `<li><button data-s="${n}" ${n === at ? 'aria-current="step"' : ''}><i>${n + 1}</i>${l}</button></li>`).join('')}</ol>`;
    const top = `<p class="dk-who">${esc(v.company || 'Application')}</p><h2>${esc(v.role || i.title)}</h2>${tabs}`;
    if (at === 0) body.innerHTML = `${top}<div class="dk"><p class="dk-say">${yes}</p><p>${esc(v.verdict_reason || '')}</p>${m ? BAR(m) + '<p class="dk-note">Counted by fixed rules from the job\'s own words: skills, wording, years, format. It is not the company\'s score.</p>' : ''}
      <div class="h-two">${m?.have.length ? `<div><h3>You have</h3><ul class="y">${m.have.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : v.matched?.length ? `<div><h3>You have</h3><ul class="y">${v.matched.slice(0, 6).map((x) => `<li>${esc(x.requirement)}</li>`).join('')}</ul></div>` : ''}${m?.missing.length ? `<div><h3>They want, you have not shown</h3><ul class="n">${m.missing.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
      ${[...(m?.knockouts || []), ...(v.red_flags || [])].length ? `<div class="dk-warn"><h3>Check before you spend time</h3>${ul([...(m?.knockouts || []), ...(v.red_flags || [])])}</div>` : ''}
      <details class="more"><summary>${v.jd_was_complete === false ? 'The post was short. Paste the full job description' : 'Paste a fuller job description'}</summary><textarea id="kit-jd" rows="5" class="kit-jd" aria-label="Job description"></textarea><button class="btn small line" id="kit-redo">Do it again with this</button></details></div>
      <div class="dk-foot"><button class="btn accent" data-s="1">See what you send</button></div>`;
    if (at === 1) {
      const msgs = [['outreach_message', 'Message to the person hiring'], ['cover_note', 'Cover note']].filter(([x]) => v[x]);
      body.innerHTML = `${top}<div class="dk"><section class="dk-res"><h3>Your resume, reworded for this job</h3>${r.notes?.length ? `<p>What changed. Nothing was added that you did not already have.</p>${ul(r.notes.slice(0, 6))}` : '<p>Same facts and layout, worded for this job.</p>'}<div class="row"><a class="btn small accent" href="/orbit/resume.html?v=${esc(r.resume_version)}" target="_blank" rel="noopener">Read it and download the PDF</a></div></section>
        ${msgs.map(([x, l]) => `<section class="dk-msg"><label for="dk-${x}">${l}</label><textarea id="dk-${x}" rows="${x === 'cover_note' ? 9 : 5}">${esc(v[x])}</textarea><button class="btn small line" data-copy="${x}">Copy</button></section>`).join('')}</div>
        <div class="dk-foot"><button class="btn accent" data-s="2">Next: send it</button></div>`;
    }
    if (at === 2) {
      body.innerHTML = `${top}<div class="dk">${applied ? `<p class="dk-say">Sent. Now Orbit watches the clock.</p><p>If nobody replies in a few days, it drafts a follow-up and asks you.</p>${v.questions_to_expect?.length ? `<h3>They may ask</h3>${ul(v.questions_to_expect.slice(0, 6))}` : ''}` : `<ol class="dk-do"><li><b>Open the job page</b>${i.url || i.enrich?.apply_url ? `<a class="btn small line" href="${esc(i.enrich?.apply_url || i.url)}" target="_blank" rel="noopener noreferrer">Open it</a>` : '<span>No link was saved with this job.</span>'}</li>
        <li><b>Attach the tailored PDF</b><a class="btn small line" href="/orbit/resume.html?v=${esc(r.resume_version)}" target="_blank" rel="noopener">Get the PDF</a></li><li><b>Paste the usual answers</b><div class="dk-ans" id="dk-ans"><span class="thinking">Getting them</span></div></li></ol>`}</div>
        <div class="dk-foot">${applied ? '' : '<button class="btn accent" id="kit-applied">I pressed Submit</button><span>Orbit never submits for you.</span>'}</div>`;
      if (!applied) api('/api/jobs/profile').then((p) => { const box = $('#dk-ans'); if (!box) return; const got = p.fields.filter(([x]) => p.profile[x]); box.innerHTML = got.map(([x, l]) => `<button data-a="${x}"><span>${esc(l)}</span><b>${esc(p.profile[x])}</b></button>`).join('') + `<button class="linkish" id="dk-more">${got.length < p.fields.length ? `Fill in ${p.fields.length - got.length} more` : 'Change them'}</button>`; $$('[data-a]', box).forEach((b) => (b.onclick = () => copy(p.profile[b.dataset.a]))); $('#dk-more').onclick = () => { d.close(); k.answers(i); };
        // the link to their page carries this application, so the job card can say when it was opened
        api('/api/page/link', { method: 'POST', body: JSON.stringify({ item_id: i.id }) }).then((l) => { if (!l?.url || !box.isConnected) return; const url = l.url.startsWith('/') ? k.base() + l.url : l.url; const b = document.createElement('button'); b.innerHTML = `<span>Your page, for this application</span><b>${esc(url)}</b>`; b.onclick = () => copy(url, 'Copied. You will see it here when they open it'); box.prepend(b); }).catch(() => { /* no page yet: fine */ }); }).catch((x) => { const box = $('#dk-ans'); if (box) box.textContent = x.message; });
      if ($('#kit-applied')) $('#kit-applied').onclick = async () => { await k.logEvent(i, 'applied'); step(i, r, 2); };
    }
    $$('[data-s]', body).forEach((b) => (b.onclick = () => { const s = $('.dk', body); const keep = { ...r, review: { ...v } }; $$('.dk-msg textarea', body).forEach((x) => (keep.review[x.id.slice(3)] = x.value)); if (s) d.scrollTop = 0; step(i, keep, +b.dataset.s); }));
    $$('[data-copy]', body).forEach((b) => (b.onclick = () => copy($('#dk-' + b.dataset.copy).value)));
    if ($('#kit-redo')) $('#kit-redo').onclick = () => { const jd = $('#kit-jd').value.trim(); if (!jd) return $('#kit-jd').focus(); open(i, { jd, fresh: true }); };
  }
  return { open };
}
