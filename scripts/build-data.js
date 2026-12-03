// Generates app/data/*.js from world-atlas topojson + the sample map image,
// so the renderer can load them via <script> (works on file:// in Electron).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const wa = path.join(root, 'node_modules', 'world-atlas');
const out = path.join(root, 'app', 'data');
fs.mkdirSync(out, { recursive: true });
const read = (f) => fs.readFileSync(path.join(wa, f), 'utf8');
fs.writeFileSync(path.join(out, 'world-data.js'),
  '// Natural Earth via world-atlas (public domain)\n' +
  'window.DM_WORLD = {\n' +
  '  land50: ' + read('land-50m.json') + ',\n' +
  '  countries50: ' + read('countries-50m.json') + ',\n' +
  '  land110: ' + read('land-110m.json') + '\n};\n');
const img = process.argv[2] || path.join(root, 'assets', 'sample-world.webp');
if (fs.existsSync(img)) {
  const b64 = fs.readFileSync(img).toString('base64');
  fs.writeFileSync(path.join(out, 'sample-map.js'),
    'window.DM_SAMPLE_MAP = "data:image/webp;base64,' + b64 + '";\n');
}
console.log('ok');
