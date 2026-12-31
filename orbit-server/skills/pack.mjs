// The skills are Markdown files, so that anybody can read and change them. The server cannot open files, so this puts them into one module. Run it after a change: node skills/pack.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { parse } from '../skills.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
export const packed = () => `// Made by skills/pack.mjs from the files in skills/. Change those, not this.\nexport default ${JSON.stringify(fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n'))), null, 1)};\n`;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(dir, '..', 'skills.pack.mjs'), packed());
