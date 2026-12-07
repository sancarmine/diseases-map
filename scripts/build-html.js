// Builds release/DiseaseMap.html: the whole app (styles, libraries, map data) in ONE file.
// Double-clicking it opens the program in the default browser — no exe, so Windows
// application-control policies (Smart App Control) cannot block it.
// Usage: npm run build:html
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appDir = path.join(root, 'app');
let html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');

const inlineSafe = (code) => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

// Images in the page markup (e.g. the 기술문의 logo). Done before the scripts are inlined, so
// `<img src="${...}">` inside JS template strings is left alone.
const imgTypes = { '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
html = html.replace(/<img src="(?!data:)([^"]+)"/g, (_, src) =>
  `<img src="data:${imgTypes[path.extname(src).toLowerCase()]};base64,${fs.readFileSync(path.join(appDir, src)).toString('base64')}"`);
html = html.replace(/<link rel="icon" type="image\/png" href="([^"]+)">/g, (_, href) =>
  `<link rel="icon" type="image/png" href="data:image/png;base64,${fs.readFileSync(path.join(appDir, href)).toString('base64')}">`);
// version shown in the 기술문의 dialog (the dev server shows "개발 버전")
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
html = html.replace('<meta name="app-version" content="dev">', `<meta name="app-version" content="${version}">`);
if (/<img src="(?!data:)/.test(html)) throw new Error('unresolved image reference');

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
  `<style>\n${fs.readFileSync(path.join(appDir, href), 'utf8')}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  const code = fs.readFileSync(path.join(appDir, src), 'utf8');
  if (/<!--/.test(code) && /\/[^/\n]*<!--/.test(code)) console.warn('check "<!--" inside', src);
  return `<script>/* ${src} */\n${inlineSafe(code)}\n</script>`;
});
if (/<script src=|<link rel="(stylesheet|icon)"[^>]* href="(?!data:)/.test(html)) throw new Error('unresolved external reference');

fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const out = path.join(root, 'release', 'DiseaseMap.html');
fs.writeFileSync(out, html);
console.log(`Built ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
