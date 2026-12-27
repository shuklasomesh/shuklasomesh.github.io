import test from 'node:test'; import assert from 'node:assert/strict';
import { resumeFileName, resumePdf } from '../resume-pdf.mjs'; import { normalizeResume } from '../resume.mjs'; import STARTER from '../starter-resume.mjs';
import fs from 'node:fs';
const read = (b) => new TextDecoder().decode(b);
test('one page, real text, headings every applicant system knows, and a table of contents that points right', () => {
  const p = read(resumePdf(normalizeResume(STARTER))); assert.match(p, /\/Count 1 /); for (const h of ['SUMMARY', 'SKILLS', 'EXPERIENCE', 'PROJECTS', 'EDUCATION', 'CERTIFICATIONS']) assert.ok(p.includes(`(${h})`), h);
  const at = Number(/startxref\n(\d+)/.exec(p)[1]); assert.equal(p.slice(at, at + 4), 'xref'); [...p.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(p.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
});
test('brackets, accents and other alphabets do not break it; a long resume gets a second page', () => {
  const r = normalizeResume({ ...STARTER, name: 'Zoë (Test) \\ Łuk', headline: 'शिक्षा – “AI”' }); const p = read(resumePdf(r)); assert.ok(p.includes('Zo\\353 \\(Test\\) \\\\')); assert.ok(/^[\x00-\x7f]*$/.test(p)); assert.equal(resumeFileName(r), 'Zoe-Test-uk-Resume.pdf');
  const long = normalizeResume({ ...STARTER, experience: Array.from({ length: 8 }, (_, i) => ({ id: 'x' + i, role: 'R', org: 'O', when: '2020', bullets: Array(8).fill('word '.repeat(60)) })) }); assert.doesNotMatch(read(resumePdf(long)), /\/Count 1 /);
});
test('the starter resume on the site and on the server are the same, without phone or mail', () => { const s = fs.readFileSync(new URL('../../site/static/orbit/starter-resume.json', import.meta.url), 'utf8'); assert.deepEqual(JSON.parse(s), STARTER); assert.doesNotMatch(s, /@|\+\d{2}/); });
