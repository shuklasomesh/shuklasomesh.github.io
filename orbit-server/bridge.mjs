// Bridge: small companies that run on phone, paper and WhatsApp. It finds them on the open map, reads their own site for work that is still done by hand,
// makes a small working sample with their name on it, and lets Connect (mailroom.mjs) write, remind, read the answers and keep the record.
// What is built in:
//   - only an address the company itself puts on its own site, one first mail for good, and a line to say stop.
//   - only what stands on their page is said about them. How they work inside is a question, never a claim.
//   - the sample says who made it, that it is not their site and that its people are made up. It keeps nothing anybody types.
import { decode, htmlToText, safeFetch } from './fetchers.mjs';
import { siteUrl } from './sitecheck.mjs';
import { isBlocked } from './outreach.mjs';
import { hasAI } from './ai.mjs';
import { all, bridgeOf, known, log, mailsIn, mark, normUrl, remember, rid, save, siteMail, stateOf, write } from './mailroom.mjs';

const MIN = 60_000, DAY = 864e5; const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const fail = (status, message) => Object.assign(new Error(message), { status });
export const CITIES = { Indore: [22.7196, 75.8577], Bhopal: [23.2599, 77.4126], Ujjain: [23.1765, 75.7885], Nagpur: [21.1458, 79.0882], Jaipur: [26.9124, 75.7873], Udaipur: [24.5854, 73.7125], Surat: [21.1702, 72.8311], Vadodara: [22.3072, 73.1812], Rajkot: [22.3039, 70.8022], Nashik: [19.9975, 73.7898], Lucknow: [26.8467, 80.9462], Raipur: [21.2514, 81.6296], Jodhpur: [26.2389, 73.0243], Coimbatore: [11.0168, 76.9558], Kochi: [9.9312, 76.2673], Mysuru: [12.2958, 76.6394], Chandigarh: [30.7333, 76.7794], Pune: [18.5204, 73.8567] };

/* ---------------- who: the open map knows small companies and their sites ---------------- */
const NOT = { healthcare: /^(hospital|blood_bank|blood_donation|hospice)$/, amenity: /^(blood_bank|bank|atm|school|college|university|hospital|social_facility|place_of_worship|police|fuel|post_office|library|courthouse|townhall|kindergarten|bus_station|parking|theatre|cinema|charging_station)$/, office: /^(government|it|educational_institution|ngo|political_party|diplomatic|telecommunication|religion|association|newspaper|research|company_it)$/, shop: /^(mall|computer|mobile_phone|department_store|electronics)$/, healthcare: /^(hospital|laboratory)$/, tourism: /^(attraction|museum|artwork|viewpoint|zoo|theme_park|information|picnic_site)$/ };
const KIND = [['stay', /tourism=(hotel|guest_house|hostel|resort|apartment|motel|chalet)/], ['food', /amenity=(restaurant|cafe|fast_food|food_court|ice_cream|bar)|shop=(bakery|confectionery|pastry)|craft=caterer/], ['clinic', /amenity=(dentist|clinic|doctors|veterinary|pharmacy)|healthcare=/], ['learn', /amenity=(prep_school|training|language_school|music_school|driving_school|coaching)|office=tutoring/], ['fit', /leisure=(fitness_centre|sports_centre|dance)|shop=(beauty|hairdresser)/], ['travel', /shop=travel_agency|office=travel_agent/], ['home', /office=(estate_agent|architect|construction_company)|shop=(furniture|interior_decoration|kitchen|doors|tiles|curtain|bathroom_furnishing)|craft=/]];
export const kindOf = (t) => { const s = ['tourism', 'amenity', 'healthcare', 'leisure', 'shop', 'office', 'craft', 'industrial'].filter((k) => t[k]).map((k) => `${k}=${t[k]}`).join(' '); return (KIND.find(([, re]) => re.test(s)) || ['trade'])[0]; };
const wordOf = (t) => line(String(t.tourism || t.healthcare || t.amenity || t.leisure || t.craft || (t.shop && t.shop !== 'yes' ? t.shop + ' shop' : '') || (t.office && !/^(yes|company)$/.test(t.office) ? t.office : '') || 'company').replace(/_/g, ' '), 40);
export function sortFirms(elements, city) {
  const rows = [], hosts = {};
  for (const e of elements || []) {
    const t = e.tags || {}, name = line(t['name:en'] || t.name, 70); if (!name || t.brand || t['brand:wikidata'] || Object.entries(NOT).some(([k, re]) => re.test(t[k] || '')) || /@/.test(t.website || '')) continue;
    let u; try { u = siteUrl(/^https?:/i.test(t.website) ? t.website : 'https://' + t.website).url; } catch { continue; }
    if (/\.(gov|nic|ac|edu)\.in$|\.(gov|edu)$|(^|\.)(facebook|instagram|google|linkedin|youtube|justdial|indiamart|zomato|swiggy|booking|makemytrip|oyorooms|goo|business\.site|wa|bit)\.(com|gl|me|ly|site)$|business\.site$/i.test(u.hostname)) continue;
    const h = u.hostname.replace(/^www\./, ''); hosts[h] = (hosts[h] || 0) + 1; rows.push({ url: u.origin, h, name, kind: kindOf(t), what: wordOf(t), city });
  }
  return rows.filter((x, n) => hosts[x.h] === 1 && rows.findIndex((y) => y.h === x.h) === n).map(({ h, ...x }) => x); // the same site at many places is a chain
}
export const QUERY = (lat, lon) => `[out:json][timeout:20];nwr(around:14000,${lat},${lon})["website"][~"^(shop|office|craft|healthcare|tourism|leisure|amenity)$"~"."][!"brand"];out tags 400;`;
export async function findFirms(ctx, uid, now = new Date()) {
  const { repo, cfg } = ctx, b = await bridgeOf(repo, uid), st = await stateOf(repo, uid), k = await known(repo, uid), places = b.places.filter((c) => CITIES[c]), list = places.length ? places : Object.keys(CITIES), n = (st.city ?? -1) + 1, city = list[n % list.length], [lat, lon] = CITIES[city];
  const ready = cfg.firms || (await import('./firms.mjs')).FIRMS, fresh = (xs) => xs.filter((x) => !k.urls.has(normUrl(x.url))); let firms = fresh((ready[city] || []).map(([url, name, kind, what]) => ({ url, name, kind, what, city })));
  if (!firms.length) { const r = await (cfg.fetchImpl || fetch)('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'aicoworkerr/1.0' }, body: 'data=' + encodeURIComponent(QUERY(lat, lon)), signal: AbortSignal.timeout(25_000) }).catch(() => null); if (r?.ok) firms = fresh(sortFirms((await r.json()).elements, city)); }
  const old = await repo.getSetting(uid, 'bridge_firms', []); await repo.setSetting(uid, 'bridge_firms', [...old, ...firms.filter((x) => !old.some((y) => y.url === x.url))].slice(0, 300));
  await mark(repo, uid, { city: n % list.length, firms: { at: now.toISOString(), city, n: firms.length } }); return firms.length;
}

/* ---------------- what on their site is still done by hand: each one can be seen on the page ---------------- */
const attr = (tag, k) => decode((new RegExp(`\\b${k}\\s*=\\s*["']?([^"'>\\s]+)`, 'i').exec(tag) || [])[1] || '');
export function signsOf(html, base) {
  const h = String(html || ''), t = htmlToText(h), out = [], add = (id, title, saw, why, fix) => { if (!out.some((x) => x.id === id)) out.push({ id, title, saw: line(saw, 200), why, fix }); };
  const links = [...h.matchAll(/<a\b([^>]*)>([\s\S]{0,300}?)<\/a>/gi)].map((m) => { let u = ''; try { u = new URL(attr(m[1], 'href'), base).href; } catch { /* no address */ } return { u, l: line(htmlToText(m[2]), 90) }; });
  const books = /book now|book online|online booking|add to cart|check ?out now/i.test(t) && links.some((x) => /book|cart|reserv|checkout/i.test(x.u) && !/wa\.me|whatsapp|tel:/i.test(x.u));
  const asks = [...h.matchAll(/<form\b[\s\S]*?<\/form>/gi)].some((m) => /<textarea/i.test(m[0]) || (m[0].match(/<input\b(?![^>]*type=["']?(hidden|submit|search|checkbox|radio|button))/gi) || []).length > 2); // they can already be written to on the page
  const form = links.find((x) => /\.pdf($|\?)/i.test(x.u) && !/exam|supple|result|notification|tender|syllabus|policy/i.test(x.l + ' ' + x.u) && /form|admission|registration|application|enquiry/i.test(x.l + ' ' + x.u)); if (form) add('paper', 'A form to print and fill in', `The link "${form.l || 'PDF'}" opens a PDF form`, 'People have to print it, and somebody has to type it in again', 'The same form on the phone, and each answer stands in one list at once');
  const goog = links.find((x) => /docs\.google\.com\/forms|forms\.gle/i.test(x.u)); if (goog) add('gform', 'Enquiries go into a Google Form', `"${goog.l || 'A link'}" opens a Google Form`, 'The answers lie in a sheet until somebody looks', 'Each answer gets a reply at once, and the right person hears of it');
  const wa = links.find((x) => /wa\.me|api\.whatsapp\.com|whatsapp:\/\//i.test(x.u)) || (/whats ?app (us|now|on|:|at)/i.test(t) ? { l: /.{0,40}whats ?app (us|now|on|:|at).{0,40}/i.exec(t)[0] } : null); if (wa) add('wa', 'Customers write on WhatsApp', `The page sends people to WhatsApp${wa.l ? ` ("${wa.l}")` : ''}`, 'In a busy hour a message is easily missed', 'Each message gets a first answer at once and lands in one list with name, wish and day');
  const call = /[^.!?\n]{0,60}\b(call (us )?(now|today|to|for)\b|for (booking|bookings|enquir(y|ies)|appointments?|reservations?|orders?)[^.!?\n]{0,20}\b(call|contact|dial)\b)[^.!?\n]{0,50}/i.exec(t); if (call && !books && !asks) add('call', 'Booking and questions go by phone', `"${line(call[0], 110)}"`, 'Who calls when nobody can pick up may call somebody else', 'People pick a time or ask in a few taps, also at night, and it stands in one list');
  const back = /[^.!?\n]{0,50}\b(we|our team|executive|representative)\b[^.!?\n]{0,30}\b(get back to you|call you( back)?|contact you|reach you|revert)\b[^.!?\n]{0,40}/i.exec(t); if (back && !/\b(may|consent|authori[sz]e|agree|cookies?|privacy)\b/i.test(back[0])) add('back', 'Somebody calls back later', `"${line(back[0], 120)}"`, 'The person is waiting, and may ask the next company in the meantime', 'A first answer within a minute, and a reminder for the one who should call');
  const quote = links.find((x) => /\b(quote|quotation|price list|rate card)\b/i.test(x.l)) || (/\b(get|request|ask for) (a |your )?(free )?(quote|quotation|estimate)\b/i.exec(t) ? { l: /\b(get|request|ask for) (a |your )?(free )?(quote|quotation|estimate)\b/i.exec(t)[0] } : null); if (quote) add('quote', 'Prices are given one by one', `"${quote.l}"`, 'Each price is worked out and sent by a person', 'People say what they need, and a first quotation is ready for you to check and send');
  return out.slice(0, 3);
}
const TECH = /\b(software (development|company|solutions)|web(site)? (design|development) (company|agency|services)|digital marketing (agency|company|services)|seo services|it (services|solutions|company)|app development)\b/i, BIG = /\b([1-9]\d{1,3})\+? (cities|branches|stores|outlets|showrooms|clinics|hospitals|cent(?:re|er)s|locations across|offices)\b/i, NOPE = /no (unsolicited|cold|marketing|sales) (e-?mails?|calls?|offers?)|unsolicited (e-?mails?|offers?)[^.]{0,30}(not|will)/i;
/* one company: its first page and where one writes to it */
export async function readFirm(cfg, origin) {
  const get = (u) => safeFetch(u, { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost, maxBytes: 1_200_000, timeout: 9000 }).then((r) => (r.ok ? decode(r.text()) : ''), () => '');
  const home = await get(origin + '/'); if (home.length < 300) return null; const host = new URL(origin).hostname.replace(/^www\./, ''); let html = home; const own = (h) => siteMail(mailsIn(h), host) || mailsIn([...h.matchAll(/mailto:([^"'?>\s]+)/gi)].map((m) => m[1]).join(' '))[0] || ''; let mail = own(home);
  const more = [...home.matchAll(/<a\b[^>]*href=["']?([^"'>\s]+)/gi)].map((m) => { try { return new URL(m[1], origin + '/'); } catch { return null; } }).filter((u) => u && u.hostname.replace(/^www\./, '') === host && /contact|reach|enquir|book|appoint/i.test(u.pathname)).map((u) => u.origin + u.pathname);
  for (const u of [...new Set([...more, origin + '/contact'])].slice(0, 2)) { const h = await get(u); if (h) { html += '\n' + h; mail ||= own(h); } }
  return { host, html, mail, title: line(htmlToText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(home) || [])[1] || ''), 120), about: line(decode((/<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)/i.exec(home) || [])[1] || ''), 300), words: line(htmlToText(home), 1600) };
}
export async function lookAtFirm(ctx, uid, c, now = new Date(), { mine = false } = {}) {
  const { repo, cfg } = ctx; await remember(repo, uid, [c.url]); const no = (why) => { if (mine) throw fail(422, why); return false; }; if (!mine && (/\.(gov|nic|edu|ac|res|mil)(\.in)?$/i.test(new URL(c.url).hostname) || /\b(cloud|hosting|software|infotech|technolog(y|ies)|tech|web|digital|blood bank|hospitals?)\b/i.test(c.name || ''))) return false;
  const r = await readFirm(cfg, c.url); if (!r) return no('That site did not open for us.'); if (!mine && (TECH.test(r.title + ' ' + r.about + ' ' + r.words.slice(0, 600)) || BIG.test(r.words))) return false; if (NOPE.test(r.html)) return no('They write that they want no such mails.');
  if (!r.mail) return no('No mail address stands on that site.'); const signs = signsOf(r.html, c.url + '/'); if (!signs.length) return no('Nothing on that site looks like work done by hand.');
  const k = await known(repo, uid); if (k.mails.has(r.mail) || isBlocked(k.dnc, { email: r.mail })) return no('You already wrote to this address, or they asked not to be written to.');
  const company = c.name || line(r.title.split(/[|·:–-]/)[0], 60) || r.host, demo = (crypto.randomUUID() + crypto.randomUUID()).replace(/[^0-9a-f]/g, '').slice(0, 24);
  const x = { id: rid(), group: 'local', role: '', state: 'found', name: '', company, title: [c.what, c.city].filter(Boolean).join(' in ') || 'Company', kind: c.kind || 'trade', city: c.city || '', url: c.url, place: 'Open map', email: r.mail, says: [r.title, r.about, r.words].filter(Boolean).join('\n'), faults: signs, why: signs[0].title, gap: '', asks: '', score: 60 + signs.length * 8, found: now.toISOString(), demo, log: [], ...(mine ? { mine: true, place: 'you' } : {}) };
  log(x, 'Found', now); await repo.setSetting(uid, 'demo:' + demo, x.id); await save(repo, uid, x); return x;
}
/* a company the owner names */
export async function addFirm(ctx, uid, raw) { let u; try { u = siteUrl(raw).url; } catch { throw fail(400, 'Paste the address of their site.'); } const old = (await all(ctx.repo, uid)).find((x) => x.group === 'local' && normUrl(x.url) === normUrl(u.origin)); return old || lookAtFirm(ctx, uid, { url: u.origin, name: '', kind: 'trade', what: '', city: '' }, new Date(), { mine: true }); }
export async function nextFirm(ctx, uid, now = new Date()) { const { repo } = ctx, xs = await repo.getSetting(uid, 'bridge_firms', []), c = xs.shift(); if (!c) return null; await repo.setSetting(uid, 'bridge_firms', xs); return lookAtFirm(ctx, uid, c, now); }

/* ---------------- the clock: one thing at a time, and not while enough people wait ---------------- */
export async function bridgeTick(ctx, uid, xs, b, now) {
  if (!b.on || !hasAI(ctx.cfg)) return ''; const { repo } = ctx, st = await stateOf(repo, uid), ago = (k) => now - Date.parse(st[k] || 0); if (ago('bridge') < 9 * MIN) return ''; await mark(repo, uid, { bridge: now.toISOString() });
  const mine = xs.filter((x) => x.group === 'local'), bare = mine.find((x) => x.state === 'found' && (!x.tries || (x.tries < 8 && now - Date.parse(x.tried || 0) >= x.tries * 30 * MIN)));
  if (bare) { try { await write(ctx, uid, bare); return 'bridge:words'; } catch (e) { bare.tries = (bare.tries || 0) + 1; bare.tried = now.toISOString(); bare.error = line(e.message, 200); await save(repo, uid, bare); return ''; } }
  if (mine.filter((x) => ['found', 'ready', 'approved'].includes(x.state)).length >= b.per_day * 2 + 5) return '';
  if (!(await repo.getSetting(uid, 'bridge_firms', [])).length) { if (ago('look_b') < 60 * MIN) return ''; await mark(repo, uid, { look_b: now.toISOString() }); await findFirms(ctx, uid, now).catch((e) => ctx.log?.('bridge map: ' + e.message)); return ''; }
  for (let i = 0; i < 2; i++) { const x = await nextFirm(ctx, uid, now).catch((e) => { ctx.log?.('bridge site: ' + e.message); return false; }); if (x) return 'bridge:found'; if (x === null) break; } return '';
}

/* ---------------- the sample: a page with their name on it, where they can try the thing ---------------- */
export const SAMPLE = 'https://bridge.aicoworkerr.si/s/';
export const sampleLine = (x) => (x.demo ? `Here is a small sample with ${x.company} on it. You can press everything: ${SAMPLE}${x.demo}` : '');
const SCENES = {
  stay: ['Hi, do you have a double room on 14 January for two nights? Rahul', 'Hello Rahul! A double room, 14 January, two nights. I have noted it. We confirm in a few minutes.', ['Rahul', 'Double room, two nights', '14 January', 'Confirm the room']],
  food: ['Hello, a table for 6 on Saturday at 8? Neha', 'Hi Neha! Table for 6, Saturday, 8 pm. Noted. See you then.', ['Neha', 'Table for 6', 'Saturday, 8 pm', 'Keep the table']],
  clinic: ['Good morning, can I come on Tuesday evening? Amit', 'Good morning Amit! Tuesday evening is noted. We send you the exact time.', ['Amit', 'A visit', 'Tuesday evening', 'Send the time']],
  learn: ['When does the next batch start? For my daughter, Pooja', 'Hello Pooja! I have noted you for the next batch. We send the dates today.', ['Pooja', 'Next batch', 'Today', 'Send the dates']],
  fit: ['Is there a free slot tomorrow at 7? Karan', 'Hi Karan! Tomorrow at 7 is noted. We will see you.', ['Karan', 'A slot', 'Tomorrow, 7', 'Keep the slot']],
  travel: ['Four people, Goa, second week of February. What would it cost? Meera', 'Hello Meera! Four people, Goa, second week of February. You get a first plan today.', ['Meera', 'Goa, 4 people', 'Second week of February', 'Send the plan']],
  home: ['I need a price for a kitchen, 10 by 12 feet. Sanjay', 'Hello Sanjay! A kitchen, 10 by 12 feet. We send a first price today.', ['Sanjay', 'Kitchen, 10 by 12 ft', 'Today', 'Check the price, send it']],
  trade: ['Please send your rate for 50 pieces, delivery this month. Vikas', 'Hello Vikas! 50 pieces, delivery this month. You get the rate today.', ['Vikas', 'Rate for 50 pieces', 'This month', 'Check the rate, send it']],
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CSS = `*{box-sizing:border-box}body{margin:0;font:400 17px/1.5 Figtree,system-ui,sans-serif;color:#0B1433;background:#fff}
main{max-width:1080px;margin:0 auto;padding:clamp(28px,6vw,72px) 20px 40px}h1{font-size:clamp(2rem,5.4vw,3.6rem);line-height:1.04;letter-spacing:-.035em;margin:0 0 12px;max-width:16ch;text-wrap:balance}main>p{margin:0 0 34px;color:#47527A;font-size:1.13rem}
.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:22px;align-items:start}section{border-radius:26px;padding:22px;min-height:430px;display:flex;flex-direction:column}h2{font-size:1rem;font-weight:600;margin:0 0 16px}
.chat{background:linear-gradient(180deg,#1F5AF6,#143FC2);color:#fff}.log{flex:1;display:flex;flex-direction:column;gap:10px;justify-content:flex-end;margin:0 0 16px}.m{max-width:86%;padding:11px 15px;border-radius:18px;animation:in .5s cubic-bezier(.2,.9,.2,1) both}.m.c{align-self:flex-end;background:#fff;color:#0B1433;border-bottom-right-radius:5px}.m.a{align-self:flex-start;background:rgba(255,255,255,.18);border-bottom-left-radius:5px}
form{display:flex;gap:8px}input{flex:1;min-width:0;min-height:50px;border:0;border-radius:99px;padding:0 18px;font:inherit;background:#fff;color:#0B1433}button{font:600 1rem Figtree,system-ui,sans-serif;cursor:pointer;border:0;border-radius:99px;min-height:50px;padding:0 20px;background:#0B1433;color:#fff}:focus-visible{outline:3px solid #7FA8FF;outline-offset:2px}
.list{background:#EEF3FF}ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}.r{background:#fff;border-radius:18px;padding:16px 18px;display:grid;grid-template-columns:1fr auto;gap:2px 14px;align-items:center;animation:in .6s cubic-bezier(.2,.9,.2,1) both}.r b{font-size:1.1rem}.r span{grid-column:1;color:#47527A}.r em{grid-column:1;font-style:normal;color:#1F5AF6;font-weight:600}.r button{grid-column:2;grid-row:1/4;background:#1F5AF6;min-height:44px}.r.ok{opacity:.62}.r.ok button{background:#DCE6FF;color:#143FC2}
.none{margin:auto;color:#47527A}footer{max-width:1080px;margin:0 auto;padding:8px 20px 56px;color:#47527A}footer a{color:#143FC2;font-weight:600}footer p{margin:0 0 8px;max-width:64ch}.by{font-size:1.13rem;color:#0B1433}
@keyframes in{from{opacity:0;transform:translateY(16px) scale(.97)}}@media(max-width:760px){.two{grid-template-columns:minmax(0,1fr)}section{min-height:0}.list{min-height:210px}}@media(prefers-reduced-motion:reduce){*{animation:none!important}}`;
const JS = `const $=(s)=>document.querySelector(s),L=$('.log'),U=$('ul'),F=$('form'),I=$('input'),S=JSON.parse($('#s').textContent);
const say=(t,w)=>{const d=document.createElement('div');d.className='m '+w;d.textContent=t;L.append(d);while(L.children.length>6)L.firstChild.remove()};
const row=([who,what,when,next])=>{$('.none')?.remove();const l=document.createElement('li');l.className='r';for(const[t,x]of[['b',who],['span',[what,when].filter(Boolean).join(', ')],['em',next]]){const e=document.createElement(t);e.textContent=x;l.append(e)}const b=document.createElement('button');b.type='button';b.textContent='Done';b.onclick=()=>{l.classList.toggle('ok');b.textContent=l.classList.contains('ok')?'Finished':'Done'};l.append(b);U.prepend(l);while(U.children.length>5)U.lastChild.remove()};
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
const WHEN=/\\b(today|tonight|tomorrow|(?:next |this )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:this|next) (?:week|month)|\\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)(?:[ ,]*(?:at )?\\d{1,2}(?::\\d\\d)? ?(?:am|pm)?)?\\b/i;
const read=(t)=>{const w=(WHEN.exec(t)||[''])[0],n=(/(?:my name is|i am|this is|i'm)\\s+([A-Z][a-z]+)/.exec(t)||/[.?!,]\\s*([A-Z][a-z]{2,14})\\.?$/.exec(t)||[])[1]||'New customer';return[n,t.length>64?t.slice(0,62)+'\\u2026':t,'',w?'Confirm':'Answer today',w]};
F.onsubmit=async(e)=>{e.preventDefault();const t=I.value.trim();if(!t)return I.focus();I.value='';say(t,'c');const r=read(t);await wait(700);say((r[0]==='New customer'?'Hello!':'Hello '+r[0]+'!')+' Thank you, I have noted it'+(r[4]?' for '+r[4]:'')+'. We answer you shortly.','a');await wait(500);row(r)};
(async()=>{await wait(600);say(S[0],'c');await wait(1100);say(S[1],'a');await wait(800);row(S[2]);I.placeholder='Now you: write like a customer'})();
if(location.hash!=='#me'){let n=0;const c=setInterval(()=>{if(document.visibilityState==='visible'&&++n>=4){clearInterval(c);fetch(location.pathname,{method:'POST'}).catch(()=>{})}},1000)}`;
export function sampleHtml(x, nonce = '') {
  const s = SCENES[x.kind] || SCENES.trade; return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#1F5AF6"><title>A sample for ${esc(x.company)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap"><style nonce="${nonce}">${CSS}</style></head><body><main><h1>A sample for ${esc(x.company)}</h1><p>A customer writes. It answers, and your list fills itself.</p><div class="two"><section class="chat"><h2>Your customer</h2><div class="log" aria-live="polite"></div><form><input aria-label="Write like a customer" maxlength="200" autocomplete="off"><button>Send</button></form></section><section class="list"><h2>Your list</h2><ul></ul><p class="none">It fills by itself.</p></section></div></main>
<footer><p class="by">Made by Somesh Shukla in Indore. <a href="https://somesh.aicoworkerr.si/">See his work</a></p><p>This is a sample with made-up customers. It is not the website of ${esc(x.company)}, and nothing you type here is kept.</p></footer><script type="application/json" id="s">${JSON.stringify(s).replace(/</g, '\\u003c')}</script><script nonce="${nonce}">${JS}</script></body></html>`;
}
/* GET shows it, POST says that somebody looked for a few seconds */
export async function sampleRoute(ctx, { p, M, uid }) {
  const m = /^\/s\/([0-9a-f]{24})$/.exec(p); if (!m) return null; const { repo } = ctx; uid ??= await repo.firstUserId(); const id = await repo.getSetting(uid, 'demo:' + m[1], ''), x = id && (await repo.getSetting(uid, 'mr:' + id, null)); const plain = { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' };
  if (!x || x.demo !== m[1]) return new Response('This sample is not here any more.', { status: 404, headers: plain });
  if (M === 'POST') { if (x.sent && !(x.opened?.n >= 50)) { const at = new Date().toISOString(), first = !x.opened; if (first || Date.now() - Date.parse(x.opened.last) > 10 * MIN) { x.opened = { n: (x.opened?.n || 0) + 1, first: x.opened?.first || at, last: at }; log(x, first ? 'Opened the sample' : 'Opened the sample again'); await save(repo, uid, x); if (first) await ctx.notify?.(ctx, uid, { title: `${x.company} opened the sample`, body: 'Their answer comes here.', url: '/orbit/#bridge', tag: 'br-' + x.id }); } } return new Response(null, { status: 204 }); }
  if (M !== 'GET' && M !== 'HEAD') return new Response('method not allowed', { status: 405, headers: plain }); const nonce = rid();
  return new Response(M === 'HEAD' ? null : sampleHtml(x, nonce), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}' https://fonts.googleapis.com; script-src 'nonce-${nonce}'; font-src https://fonts.gstatic.com; connect-src 'self'; base-uri 'none'; form-action 'none'` } });
}
