// Shared by db.mjs (Node) and d1.mjs (Cloudflare).
// Keys inside an item that only the server writes. A client PUT can never overwrite them.
export const SERVER_KEYS = ['enrich', 'review', 'remind_sent_for', 'plan', 'kit', 'followup', 'blog', 'studio', 'prep', 'outreach', 'page_views', 'build', 'found', 'stats', 'site'];

/* Everything searchable about an item, as one block of text. */
export function searchText(d) {
  const e = d.enrich || {}, r = d.review || {}, rad = e.radar || {}, pl = d.plan || {}, o = d.outreach || {};
  return [
    d.title, d.text, d.summary, d.url, d.kind, d.next_action, d.notes, (d.tags || []).join(' '),
    e.title, e.author, e.caption, e.description, e.summary, (e.key_points || []).join('\n'), e.on_screen_text, e.transcript,
    (e.page_text || '').slice(0, 6000), e.ai?.title, e.ai?.summary, (e.ai?.tags || []).join(' '), (e.ai?.actions || []).join('\n'),
    r.role, r.company, rad.pain, rad.how_i_would_solve, rad.blog_title, pl.goal, (pl.steps || []).map((s) => s.title).join(' · '), d.email?.from, d.blog?.title,
    d.build?.name, d.found?.headline, (d.found?.things || []).map((t) => t.name + ' ' + (t.what || '')).join('\n'),
    o.pain, o.why, o.person?.name, o.person?.handle, o.person?.email,
  ].filter(Boolean).join('\n');
}
