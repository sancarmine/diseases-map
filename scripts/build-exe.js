// Builds the shareable single file release/DiseaseMap.exe (about 3 MB).
// The exe carries release/DiseaseMap.html inside and opens it in an Edge app window
// (see launcher/DiseaseMap.cs), so it starts in a second or two and needs no install.
// It is compiled with the C# compiler that ships with Windows (.NET Framework 4.x): nothing to install.
// Usage: npm run build:exe
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const makeIco = require('./make-ico');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

require('./build-html');   // refresh release/DiseaseMap.html first
const html = path.join(root, 'release', 'DiseaseMap.html');
const ico = makeIco(root);

const win = process.env.WINDIR || 'C:\\Windows';
const csc = ['Framework64', 'Framework']
  .map((d) => path.join(win, 'Microsoft.NET', d, 'v4.0.30319', 'csc.exe'))
  .find((p) => fs.existsSync(p));
if (!csc) throw new Error('C# compiler (.NET Framework 4) not found');

// File properties shown in Explorer (Details tab)
const v = pkg.version.split('.').concat(['0', '0', '0']).slice(0, 4).join('.');
const info = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'diseasemap-')), 'AssemblyInfo.cs');
fs.writeFileSync(info, [
  'using System.Reflection;',
  '[assembly: AssemblyTitle("WOAH 질병 발생 지도")]',
  '[assembly: AssemblyDescription("WOAH 질병 발생 지도")]',
  '[assembly: AssemblyProduct("DiseaseMap")]',
  '[assembly: AssemblyCompany("DiseaseMap")]',
  '[assembly: AssemblyCopyright("")]',
  `[assembly: AssemblyVersion("${v}")]`,
  `[assembly: AssemblyFileVersion("${v}")]`,
  `[assembly: AssemblyInformationalVersion("${pkg.version}")]`,
  '',
].join('\r\n'), 'utf8');

const out = path.join(root, 'release', 'DiseaseMap.exe');
execFileSync(csc, [
  '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
  `/out:${out}`, `/win32icon:${ico}`, `/resource:${html},DiseaseMap.html`,
  '/reference:System.Windows.Forms.dll',
  path.join(root, 'launcher', 'DiseaseMap.cs'), info,
], { stdio: 'inherit' });
fs.rmSync(path.dirname(info), { recursive: true, force: true });

console.log(`Built ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
