// The one at the door. It looks at what you type and covers its eyes for the password: root gets .pk, card .pk-card.
const WHO = '<div class="pk-who" aria-hidden="true"><svg viewBox="0 0 190 150"><rect class="b" x="15" y="4" width="160" height="150" rx="52"/><g class="e"><path class="l" d="M70 58v24M120 58v24"/></g></svg></div><svg class="pk-hands" viewBox="0 0 190 150" aria-hidden="true"><rect class="h1" x="2" y="112" width="46" height="34" rx="17"/><rect class="h2" x="142" y="112" width="46" height="34" rx="17"/></svg>';
export function peek(root, card, mail, pass) {
  root.classList.add('pk'); card.classList.add('pk-card'); if (card.querySelector('.pk-who')) return; card.insertAdjacentHTML('afterbegin', WHO); const face = card.querySelector('.pk-who');
  const box = document.createElement('span'); box.className = 'pk-in'; pass.replaceWith(box); const eye = document.createElement('button'); eye.type = 'button'; eye.className = 'pk-eye'; eye.textContent = 'Show'; eye.setAttribute('aria-label', 'Show password'); box.append(pass, eye);
  const see = (on) => { pass.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); root.classList.toggle('look', on); };
  const at = (x, y) => { face.style.setProperty('--x', Math.max(-20, Math.min(20, x)) + 'px'); face.style.setProperty('--y', Math.max(-12, Math.min(16, y)) + 'px'); };
  const read = () => at(-18 + Math.min(1, (mail.selectionStart ?? mail.value.length) / 26 || mail.value.length / 26) * 36, 15);
  eye.onclick = () => { see(pass.type === 'password'); pass.focus(); };
  mail.addEventListener('input', read); mail.addEventListener('focus', read); mail.addEventListener('blur', () => at(0, 0));
  box.addEventListener('focusin', () => root.classList.add('shy')); box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget)) root.classList.remove('shy'); });
  root.addEventListener('pointermove', (e) => { if (document.activeElement === mail && mail.value) return; const r = face.getBoundingClientRect(); at((e.clientX - r.left - r.width / 2) / 22, (e.clientY - r.top - r.height / 2) / 22); }); see(false);
}
