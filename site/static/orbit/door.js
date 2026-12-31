// Which address this is, and one sign-in for all of them. aicoworkerr.si has the whole team; orbit.aicoworkerr.si has only Orbit, and so on.
export const TEAM = { orbit: 'jobs', radar: 'radar', builder: 'ideas', writer: 'writer', patch: 'patch', mingle: 'mingle', relay: 'relay', penny: 'penny', inbox: 'today', grow: 'grow', bridge: 'bridge', chief: 'chief', browser: '' };
const DOMAIN = 'aicoworkerr.si', dev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const ONLY = (() => { const s = dev ? new URLSearchParams(location.search).get('only') : location.hostname.endsWith('.' + DOMAIN) ? location.hostname.split('.')[0] : ''; return Object.hasOwn(TEAM, s || '') ? s : ''; })();
export const addressOf = (w) => (dev ? (w === 'browser' ? '/orbit/browser.html' : w ? `/orbit/?only=${w}` : '/orbit/') : w ? `https://${w}.${DOMAIN}/` : `https://${DOMAIN}/orbit/`);
export const nameOf = (w) => `${w}.${DOMAIN}`;
const call = (base, method, body, token) => fetch(base + '/api/session', { method, credentials: 'include', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
/* tell the other addresses that this person is signed in */
export const keep = (base, token) => call(base, 'POST', { keep: true }, token);
export const leave = (base) => call(base, 'DELETE');
/* signed in somewhere else already? null: could not ask. '' : signed in nowhere */
export async function known(base) { const r = await call(base, 'POST', {}); return r ? r.token || '' : null; }
