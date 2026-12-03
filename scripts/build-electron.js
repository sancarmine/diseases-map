// Optional: builds release/DiseaseMap-electron.exe, a self-contained Electron version (about 98 MB)
// that does not need Edge/Chrome on the PC. It unpacks itself to a temp folder on every start,
// so it takes 20–40 s to open; release/DiseaseMap.exe (npm run build:exe) is the one to share.
// Usage: npm run build:electron
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const makeIco = require('./make-ico');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

makeIco(root);
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
execSync('npx electron-builder --win portable', { cwd: root, stdio: 'inherit' });

const built = path.join(root, 'dist', `DiseaseMap-${pkg.version}-portable.exe`);
fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const out = path.join(root, 'release', 'DiseaseMap-electron.exe');
fs.copyFileSync(built, out);
console.log(`\nBuilt ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
