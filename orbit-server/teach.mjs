// What the person taught: sentences they wrote down, how they changed a draft, and why they said no. Every later job reads it.
// A job shown once ("Show me") is kept with the coworker itself, as the list of steps the person made (browse.mjs, crew.how).
import { fail, line, rid, text } from './relay.mjs';
export const MOST_LESSONS = 40; const KEY = 'bw_lessons';
export const lessonsOf = (repo, uid) => repo.getSetting(uid, KEY, []);
export async function learn(repo, uid, x) {
  const list = await lessonsOf(repo, uid), n = x.was ? { was: line(x.was, 400), now: line(x.now, 400), from: 'change' } : { text: line(x.text, 300), from: x.from === 'no' ? 'no' : 'you' }; if (x.was ? n.was === n.now : n.text.length < 4) return list; if (!x.was && list.some((y) => y.text?.toLowerCase() === n.text.toLowerCase())) return list;
  // what they wrote down themselves stays; of what was noticed only the newest is kept
  const next = [{ id: rid(4), ...n, at: new Date().toISOString() }, ...list], own = next.filter((y) => y.from === 'you'), seen = next.filter((y) => y.from !== 'you').slice(0, 15); if (own.length > MOST_LESSONS) throw fail(409, 'Forty is the most. Remove one first.');
  const out = [...own, ...seen].sort((a, b) => b.at.localeCompare(a.at)); await repo.setSetting(uid, KEY, out); return out;
}
export const unlearn = async (repo, uid, id) => { const out = (await lessonsOf(repo, uid)).filter((x) => x.id !== id); await repo.setSetting(uid, KEY, out); return out; };
export async function lessonsText(repo, uid) {
  const l = await lessonsOf(repo, uid); if (!l.length) return ''; const told = l.filter((x) => x.text), changed = l.filter((x) => x.was).slice(0, 6);
  return `WHAT THEY TAUGHT YOU (it goes before your own taste):\n${told.map((x) => `- ${x.from === 'no' ? 'They said no because: ' : ''}${x.text}`).join('\n')}${changed.length ? `${told.length ? '\n' : ''}How they changed your drafts, learn the style and not the facts:\n${changed.map((x) => `- "${x.was}" became "${x.now}"`).join('\n')}` : ''}`;
}
/* the steps they showed, as sentences */
export function stepsOf(v) {
  if (!Array.isArray(v)) return []; const out = []; for (const s of v.slice(0, 200)) { const on = line(s?.site, 60), name = line(s?.name, 100), t = text(s?.text, 400); let say = ''; if (s?.act === 'open') say = `Open ${on}`; else if (s?.act === 'click' && name) say = `Press "${name}"`; else if (s?.act === 'type' && t) say = `${s.search ? 'Search' : 'Write'} in "${name || 'the box'}": ${t}`; else if (s?.act === 'choose' && name) say = `Choose "${line(t, 100)}" in "${name}"`; else if (s?.act === 'press') say = 'Press Enter'; else if (s?.act === 'signin') say = 'Sign in (the person does that)'; if (say && out.at(-1) !== say) out.push(say); } return out.slice(0, 40);
}
