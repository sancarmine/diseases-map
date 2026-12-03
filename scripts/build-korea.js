// Builds app/data/korea-data.js — the Korean peninsula vector map (window.DM_KOREA).
//
// Sources (download once, pass the paths):
//   1) Natural Earth 1:10m admin-1 states/provinces (public domain)
//      https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//      -> provinces of South & North Korea, neighbouring land (China, Japan, Russia), borders
//   2) KOSTAT (통계청 통계지리정보서비스) 2018 시군구 boundaries, 공공누리 제1유형, via southkorea-maps
//      https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-topo-simple.json
//      -> a representative point for each 시군구 (used to place dots), and Dokdo
//
// Usage: node scripts/build-korea.js <ne_10m_admin_1_states_provinces.geojson> <skorea-municipalities-2018-topo-simple.json>
const fs = require('fs');
const path = require('path');
const topojson = require('topojson-client');

const [neFile, kostatFile] = process.argv.slice(2);
if (!neFile || !kostatFile) {
  console.error('usage: node scripts/build-korea.js <ne_10m_admin_1_states_provinces.geojson> <skorea-municipalities-2018-topo-simple.json>');
  process.exit(1);
}
const root = path.join(__dirname, '..');
const Q = 1000;                                   // coordinates stored as integer 1/1000 degrees (~100 m)
const CLIP = [119.5, 31, 135.5, 45.5].map((v) => Math.round(v * Q));   // neighbour land kept inside this box
const COUNTRY = { KOR: 'KR', PRK: 'KP', CHN: 'CN', JPN: 'JP', RUS: 'RU' };
const COS = Math.cos((37.5 * Math.PI) / 180);    // planar approximation for distances around Korea

// KOSTAT 시도 code -> ISO 3166-2 (Natural Earth)
const SIDO = { 11: 'KR-11', 21: 'KR-26', 22: 'KR-27', 23: 'KR-28', 24: 'KR-29', 25: 'KR-30', 26: 'KR-31', 29: 'KR-50',
  31: 'KR-41', 32: 'KR-42', 33: 'KR-43', 34: 'KR-44', 35: 'KR-45', 36: 'KR-46', 37: 'KR-47', 38: 'KR-48', 39: 'KR-49' };
// English names of the cities that KOSTAT splits into 일반구
const CITY_EN = { 수원시: 'Suwon', 성남시: 'Seongnam', 안양시: 'Anyang', 안산시: 'Ansan', 고양시: 'Goyang', 용인시: 'Yongin',
  청주시: 'Cheongju', 천안시: 'Cheonan', 전주시: 'Jeonju', 포항시: 'Pohang', 창원시: 'Changwon' };

// ---------- helpers ----------
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const quantRing = (ring) => {
  const out = [];
  for (const [x, y] of ring) {
    const p = [Math.round(x * Q), Math.round(y * Q)];
    const l = out[out.length - 1];
    if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
  }
  if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
  return out.length >= 4 ? out : null;
};
const signedArea = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
// d3-geo wants exterior rings clockwise (north up) and holes counter-clockwise.
const orient = (poly) => poly.map((r, i) => ((i === 0) === (signedArea(r) > 0) ? r.slice().reverse() : r));

function clipRing(ring, [x0, y0, x1, y1]) {
  let pts = ring.slice(0, -1);
  const edges = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [inside, cut] of edges) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i];
      if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); }
      else if (inside(a)) out.push(cut(a, b));
    }
    pts = out;
    if (!pts.length) return null;
  }
  pts = pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
  pts.push(pts[0].slice());
  return quantRing(pts.map(([x, y]) => [x / Q, y / Q]));
}

// Delta-encoded flat integer array: [x0, y0, dx1, dy1, ...]
const enc = (ring) => { const o = []; let px = 0, py = 0; for (const [x, y] of ring) { o.push(x - px, y - py); px = x; py = y; } return o; };

// Point of a polygon set that is farthest inside (pole of inaccessibility, grid refinement).
function pole(polys) {
  const rings = polys.flat().map((r) => r.map(([x, y]) => [x * COS, y]));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rings) for (const [x, y] of r) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const inside = (x, y) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x, y) => {
    let d = Infinity;
    for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
      const [ax, ay] = r[i], [bx, by] = r[i + 1];
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
      d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return d;
  };
  let best = null, cell = Math.max(maxX - minX, maxY - minY) / 24, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, span = 12;
  for (let it = 0; it < 4; it++) {
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      const x = cx + i * cell, y = cy + j * cell;
      if (!inside(x, y)) continue;
      const d = edgeDist(x, y);
      if (!best || d > best.d) best = { x, y, d };
    }
    if (!best) break;
    cx = best.x; cy = best.y; cell /= 4; span = 6;
  }
  if (!best) { const r = rings[0]; best = { x: r[0][0], y: r[0][1] }; }
  return [+(best.x / COS).toFixed(4), +best.y.toFixed(4)];
}
const area = (poly) => Math.abs(signedArea(poly[0])) - poly.slice(1).reduce((s, r) => s + Math.abs(signedArea(r)), 0);

// ---------- read sources ----------
const ne = JSON.parse(fs.readFileSync(neFile, 'utf8'));
const kt = JSON.parse(fs.readFileSync(kostatFile, 'utf8'));
const munis = topojson.feature(kt, kt.objects[Object.keys(kt.objects)[0]]).features;

const inClip = (g) => polysOf(g).some((p) => p[0].some(([x, y]) => x * Q > CLIP[0] && x * Q < CLIP[2] && y * Q > CLIP[1] && y * Q < CLIP[3]));
const feats = [];   // { c, props, polys (quantized) }
for (const f of ne.features) {
  const c = COUNTRY[f.properties.adm0_a3];
  if (!c) continue;
  const isKorea = c === 'KR' || c === 'KP';
  if (!isKorea && !inClip(f.geometry)) continue;
  const polys = polysOf(f.geometry).map((p) => p.map(quantRing).filter(Boolean)).filter((p) => p.length);
  feats.push({ c, props: f.properties, polys });
}

// Dokdo is not in Natural Earth 1:10m; take it from KOSTAT (울릉군, east of 131.8°E) and add to 경상북도.
const ulleung = munis.find((m) => m.properties.code === '37430');
const dokdo = polysOf(ulleung.geometry).filter((p) => p[0].every(([x]) => x > 131.8));
const gb = feats.find((f) => f.props.iso_3166_2 === 'KR-47');
const dokdoRings = dokdo.map((p) => p.map(quantRing).filter(Boolean)).filter((p) => p.length);
gb.polys.push(...dokdoRings);
let dokdoCenter = null;
if (dokdo.length) {
  const pts = dokdo.flatMap((p) => p[0]);
  dokdoCenter = [+(pts.reduce((s, q) => s + q[0], 0) / pts.length).toFixed(4), +(pts.reduce((s, q) => s + q[1], 0) / pts.length).toFixed(4)];
}

// ---------- borders: edges shared by two features ----------
const edges = new Map();
feats.forEach((f, fi) => {
  for (const poly of f.polys) for (const r of poly) for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1];
    const ka = a[0] + ',' + a[1], kb = b[0] + ',' + b[1];
    const key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    let e = edges.get(key);
    if (!e) { e = { a: ka < kb ? a : b, b: ka < kb ? b : a, f: new Set() }; edges.set(key, e); }
    e.f.add(fi);
  }
});
const segs = { prov: [], nat: [] };
for (const e of edges.values()) {
  if (e.f.size !== 2) continue;
  const [i, j] = [...e.f];
  const ci = feats[i].c, cj = feats[j].c;
  if (ci === cj) { if (ci === 'KR' || ci === 'KP') segs.prov.push(e); }
  else segs.nat.push(e);
}
const inBox = (p) => p[0] >= CLIP[0] && p[0] <= CLIP[2] && p[1] >= CLIP[1] && p[1] <= CLIP[3];
function chain(list) {
  list = list.filter((e) => inBox(e.a) || inBox(e.b));
  const adj = new Map();
  const k = (p) => p[0] + ',' + p[1];
  list.forEach((e, i) => { for (const p of [e.a, e.b]) { const kk = k(p); if (!adj.has(kk)) adj.set(kk, []); adj.get(kk).push(i); } });
  const used = new Uint8Array(list.length);
  const lines = [];
  const walk = (startIdx, from) => {
    const line = [from];
    let i = startIdx, cur = from;
    while (i != null && !used[i]) {
      used[i] = 1;
      const e = list[i];
      const next = k(e.a) === k(cur) ? e.b : e.a;
      line.push(next);
      cur = next;
      const nb = adj.get(k(cur));
      i = nb.length === 2 ? nb.find((x) => !used[x]) : null;
    }
    return line;
  };
  for (const [kk, idx] of adj) if (idx.length !== 2) for (const i of idx) if (!used[i]) {
    const e = list[i];
    lines.push(walk(i, k(e.a) === kk ? e.a : e.b));
  }
  list.forEach((e, i) => { if (!used[i]) lines.push(walk(i, e.a)); });
  return lines;
}

// ---------- output ----------
const provinces = feats.filter((f) => f.c === 'KR' || f.c === 'KP').map((f) => {
  const polys = f.polys.map(orient);
  const main = polys.slice().sort((a, b) => area(b) - area(a))[0];
  const p = f.props;
  return {
    iso: p.iso_3166_2, c: f.c, ko: p.name_ko, en: p.name_en,
    alt: [p.name, p.name_alt, p.woe_name, p.gn_name].filter(Boolean).join('|'),
    p: pole([main].map((poly) => poly.map((r) => r.map(([x, y]) => [x / Q, y / Q])))),
    g: polys.map((poly) => poly.map(enc)),
  };
});

const neighbors = {};
for (const f of feats.filter((x) => x.c !== 'KR' && x.c !== 'KP')) {
  for (const poly of f.polys) {
    const outer = clipRing(poly[0], CLIP);
    if (!outer) continue;
    const holes = poly.slice(1).map((r) => clipRing(r, CLIP)).filter(Boolean);
    (neighbors[f.c] = neighbors[f.c] || []).push(orient([outer, ...holes]).map(enc));
  }
}

// 시군구 representative points (+ parent cities for 일반구)
const cities = [];
const parents = new Map();
for (const m of munis) {
  const pr = m.properties;
  const iso = SIDO[pr.code.slice(0, 2)];
  const polys = polysOf(m.geometry).filter((p) => !(pr.code === '37430' && p[0].every(([x]) => x > 131.8)));
  const main = polys.slice().sort((a, b) => area(b) - area(a))[0];
  const ko = pr.name;
  const gu = ko.match(/^(.+시)(.+구)$/);
  if (gu && pr.code.slice(0, 2) !== '11') {
    const key = iso + '|' + gu[1];
    if (!parents.has(key)) parents.set(key, { iso, ko: gu[1], polys: [] });
    parents.get(key).polys.push(...polys);
    cities.push([gu[2], '', iso, ...pole([main]), gu[1]]);
  } else {
    cities.push([ko, pr.name_eng, iso, ...pole([main])]);
  }
}
for (const p of parents.values()) cities.push([p.ko, CITY_EN[p.ko] || '', p.iso, ...pole(p.polys)]);

const data = {
  q: Q,
  provinces,
  neighbors: Object.entries(neighbors).map(([c, g]) => ({ c, g })),
  borders: { prov: chain(segs.prov).map(enc), nat: chain(segs.nat).map(enc) },
  cities,                       // [name, english, province ISO, lon, lat, parent city (일반구 only)]
  dokdo: dokdoCenter,
  countries: { KR: [127.85, 36.4], KP: [126.95, 40.05] },   // anchors for country-level rows
};
const out = path.join(root, 'app', 'data', 'korea-data.js');
const header = '// Korean peninsula map. Generated by scripts/build-korea.js — do not edit.\n' +
  '// Natural Earth 1:10m admin-1 (public domain); 시군구 points & Dokdo: 통계청 통계지리정보서비스 2018 (공공누리 제1유형).\n';
fs.writeFileSync(out, header + 'window.DM_KOREA = ' + JSON.stringify(data) + ';\n');
console.log(`Built ${path.relative(root, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB): ` +
  `${provinces.length} provinces, ${data.neighbors.length} neighbours, ${cities.length} cities, ` +
  `borders prov ${data.borders.prov.length} / nat ${data.borders.nat.length} lines, dokdo ${JSON.stringify(dokdoCenter)}`);
