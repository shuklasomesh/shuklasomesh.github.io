// The cloud browser needs browser/page.js as text. Run this after changing that file: node orbit-server/make-page-script.cjs
const fs = require('fs'), path = require('path'); const s = fs.readFileSync(path.join(__dirname, '../browser/page.js'), 'utf8').replace(/\r/g, '');
fs.writeFileSync(path.join(__dirname, 'page-script.mjs'), '// Made from browser/page.js by make-page-script.cjs. Do not edit.\nexport const ACW = ' + JSON.stringify(s) + ';\n');
