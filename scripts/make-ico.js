// Writes build/icon.ico (one 256px PNG-in-ICO image) from build/icon.png. Used by both exe builds.
const fs = require('fs');
const path = require('path');

module.exports = function makeIco(root) {
  const png = fs.readFileSync(path.join(root, 'build', 'icon.png'));
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  const out = path.join(root, 'build', 'icon.ico');
  fs.writeFileSync(out, Buffer.concat([head, png]));
  return out;
};
