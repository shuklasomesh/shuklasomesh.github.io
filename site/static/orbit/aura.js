// The light round the edge of a window or of the whole screen. set('wake' | 'work' | 'listen' | 'done' | '')
export function makeAura(host = document.body) {
  const a = document.createElement('div'); a.className = 'aura'; a.setAttribute('aria-hidden', 'true'); a.append(document.createElement('i')); host.append(a); let now = '', t;
  return (s) => { if (s === now) return; now = s; clearTimeout(t); a.className = 'aura' + (s && s !== 'done' ? ' on' : '') + (s === 'wake' ? ' wake' : s === 'listen' ? ' listen' : s === 'done' ? ' on done' : ''); if (s === 'done') t = setTimeout(() => { if (now === 'done') { now = ''; a.className = 'aura'; } }, 1800); };
}
