window.DM = window.DM || {};

(function () {
  const W_VECTOR = 2000;

  DM.PROJECTIONS = {
    robinson: { label: 'Robinson (로빈슨)', make: () => d3.geoRobinson() },
    naturalEarth: { label: 'Natural Earth', make: () => d3.geoNaturalEarth1() },
    equalEarth: { label: 'Equal Earth', make: () => d3.geoEqualEarth() },
    equirect: { label: '등장방형 (Equirectangular)', make: () => d3.geoEquirectangular() },
    miller: { label: 'Miller (밀러)', make: () => d3.geoMiller() },
    mercator: { label: 'Mercator (메르카토르)', make: () => d3.geoMercator() },
    mollweide: { label: 'Mollweide (몰바이데)', make: () => d3.geoMollweide() },
    winkel3: { label: 'Winkel Tripel', make: () => d3.geoWinkel3() },
    eckert4: { label: 'Eckert IV', make: () => d3.geoEckert4() },
    patterson: { label: 'Patterson', make: () => d3.geoPatterson() },
  };

  // Lazily decoded Natural Earth geometry.
  let world = null;
  DM.world = () => {
    if (world) return world;
    const W = window.DM_WORLD;
    const countries = W.countries50;
    world = {
      land: topojson.feature(W.land50, W.land50.objects.land),
      land110: topojson.feature(W.land110, W.land110.objects.land),
      countries: topojson.feature(countries, countries.objects.countries),
      borders: topojson.mesh(countries, countries.objects.countries, (a, b) => a !== b),
      topo: countries,
    };
    return world;
  };

  // Built-in maps. The sample image calibration was fitted with DM.autoFit.
  DM.BUILTIN_MAPS = [
    {
      id: 'sample', kind: 'image', name: '샘플 지도 (이미지)', builtin: true,
      src: () => window.DM_SAMPLE_MAP, W: 2000, H: 1015,
      calib: { proj: 'robinson', lon0: 11, s: 318.11, cx: 998.67, cy: 506.69, aspect: 1.003 },
    },
    {
      id: 'vector', kind: 'vector', name: '벡터 지도 (고해상도)', builtin: true,
    },
    {
      id: 'korea', kind: 'korea', region: 'korea', name: '한반도 (벡터)', builtin: true,
    },
  ];
  DM.DEFAULT_VECTOR = {
    proj: 'robinson', lon0: 11, land: '#c0c0c0', sea: '#ffffff', outside: '#ffffff',
    border: '#ffffff', borders: true, coast: '', graticule: false,
  };
  DM.DEFAULT_KOREA = {
    land: '#c0c0c0', sea: '#ffffff', neighbor: '#e2e2e2', border: '#ffffff',
    provinces: true, borders: true, neighbors: true, labels: false, coast: '',
  };
  DM.mapRegion = (def) => (def && def.region) || 'world';

  // Korean peninsula frame: Transverse Mercator on 127.6°E, 32.65°N – 43.35°N tall, Dokdo inside.
  const KOREA_W = 1700, KOREA_H = 2000, KOREA_LON = 127.6;
  function koreaProjection(W, H) {
    const p = d3.geoTransverseMercator().rotate([-KOREA_LON, -38]).precision(0.1);
    p.fitHeight(H, { type: 'LineString', coordinates: [[KOREA_LON, 32.65], [KOREA_LON, 43.35]] });
    const c = p([KOREA_LON, 38]), t = p.translate();
    return p.translate([t[0] + W / 2 - c[0], t[1]]).clipExtent([[0, 0], [W, H]]);
  }

  // Small outline of the peninsula for list thumbnails (cached SVG path).
  let koreaThumbPath = null;
  DM.koreaThumb = (w = 64, h = 34) => {
    if (!koreaThumbPath) {
      const K = DM.koreaGeo();
      const p = koreaProjection(100, 118);
      koreaThumbPath = { land: d3.geoPath(p)(K.provinces), nb: d3.geoPath(p)(K.neighbors) };
    }
    return `<svg class="thumb" viewBox="0 0 100 118" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"><rect width="100" height="118" fill="#eef3fb"/><path d="${koreaThumbPath.nb}" fill="#dde2ea"/><path d="${koreaThumbPath.land}" fill="#b9bec6"/></svg>`;
  };

  function affine(base, cx, cy, aspect) {
    if (aspect === 1) return base;
    const tr = d3.geoTransform({ point(x, y) { this.stream.point(x, cy + (y - cy) * aspect); } });
    return { stream: (out) => base.stream(tr.stream(out)) };
  }

  // Build the coordinate system for a map: W/H in map units, project/invert, path projection.
  DM.buildGeo = (mapDef, vectorOpts) => {
    if (mapDef.kind === 'image') {
      const c = mapDef.calib;
      const base = DM.PROJECTIONS[c.proj].make().rotate([-c.lon0, 0]).scale(c.s).translate([c.cx, c.cy]).precision(0.2);
      const aspect = c.aspect || 1;
      return finish(base, mapDef.W, mapDef.H, affine(base, c.cx, c.cy, aspect), c.cy, aspect);
    }
    if (mapDef.kind === 'korea') {
      const base = koreaProjection(KOREA_W, KOREA_H);
      return { ...finish(base, KOREA_W, KOREA_H, base, 0, 1), land: DM.koreaGeo().land, key: 'korea' };
    }
    const o = { ...DM.DEFAULT_VECTOR, ...(vectorOpts || {}) };
    const W = W_VECTOR, pad = 4;
    const base = DM.PROJECTIONS[o.proj].make().rotate([-o.lon0, 0]).precision(0.2);
    let H;
    if (o.proj === 'mercator') {
      // Mercator is unbounded: crop to 60°S – 84°N.
      const s = (W - 2 * pad) / (2 * Math.PI);
      const y = (lat) => -s * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const top = y(84), bottom = y(-60);
      H = Math.round(bottom - top + 2 * pad);
      base.scale(s).translate([W / 2, pad - top]).clipExtent([[0, 0], [W, H]]);
    } else {
      base.fitWidth(W - 2 * pad, { type: 'Sphere' });
      const b = d3.geoPath(base).bounds({ type: 'Sphere' });
      H = Math.round(b[1][1] - b[0][1] + 2 * pad);
      const t = base.translate();
      base.translate([t[0] + pad, t[1] - b[0][1] + pad]);
    }
    return { ...finish(base, W, H, base, 0, 1), key: `vector|${o.proj}|${o.lon0}` };
  };

  function finish(base, W, H, pathProj, cy, aspect) {
    const project = (ll) => {
      const p = base(ll);
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
      return aspect === 1 ? p : [p[0], cy + (p[1] - cy) * aspect];
    };
    const invert = (xy) => {
      if (!base.invert) return null;
      const ll = base.invert(aspect === 1 ? xy : [xy[0], cy + (xy[1] - cy) / aspect]);
      if (!ll || !isFinite(ll[0]) || !isFinite(ll[1]) || Math.abs(ll[1]) > 90) return null;
      const back = project(ll);
      if (!back || Math.hypot(back[0] - xy[0], back[1] - xy[1]) > 0.5) return null;
      return ll;
    };
    return { W, H, base, project, invert, pathProj, path: d3.geoPath(pathProj) };
  }

  // ---------- background SVG ----------
  // Path strings are the slow part (the world coastline alone is ~0.7 MB of path data), so they are
  // cached per map frame (geo.key) and layer. One decimal is far below a pixel on a 1700–2000 unit map.
  const pathCache = new Map();
  const PATH_CACHE_MAX = 24;

  // Drops projected points closer than tol map units to the last kept one (small previews only).
  function decimated(proj, tol) {
    const t2 = tol * tol;
    const thin = (out) => {
      let lx = 0, ly = 0, px = 0, py = 0, first = true, pending = false;
      return {
        point(x, y) {
          if (first || (x - lx) * (x - lx) + (y - ly) * (y - ly) >= t2) {
            out.point(x, y); lx = x; ly = y; first = false; pending = false;
          } else { px = x; py = y; pending = true; }
        },
        lineStart() { first = true; pending = false; out.lineStart(); },
        lineEnd() { if (pending) out.point(px, py); pending = false; out.lineEnd(); },
        polygonStart() { out.polygonStart(); },
        polygonEnd() { out.polygonEnd(); },
        sphere() { if (out.sphere) out.sphere(); },
      };
    };
    return { stream: (out) => proj.stream(thin(out)) };
  }

  // Same frame as DM.buildGeo, with paths thinned to about a pixel for a small preview.
  DM.previewGeo = (mapDef, opts) => {
    const geo = DM.buildGeo(mapDef, opts);
    return geo.key ? { ...geo, tol: geo.W / 800, key: geo.key + '|preview' } : geo;
  };

  function layerPath(geo, layer, make) {
    const gen = () => d3.geoPath(geo.tol ? decimated(geo.pathProj, geo.tol) : geo.pathProj).digits(1)(make()) || '';
    if (!geo.key) return gen();
    const k = geo.key + '|' + layer;
    let d = pathCache.get(k);
    if (d == null) {
      d = gen();
      pathCache.set(k, d);
      if (pathCache.size > PATH_CACHE_MAX) pathCache.delete(pathCache.keys().next().value);
    } else {   // keep recently used entries
      pathCache.delete(k); pathCache.set(k, d);
    }
    return d;
  }

  // Draws the map shapes. Colours are applied by DM.recolorBackground, so a colour change can restyle
  // the existing shapes instead of rebuilding them.
  DM.renderBackground = (g, mapDef, geo, vectorOpts) => {
    g.selectAll('*').remove();
    if (mapDef.kind === 'image') {
      const src = typeof mapDef.src === 'function' ? mapDef.src() : mapDef.src;
      g.append('image').attr('href', src).attr('x', 0).attr('y', 0)
        .attr('width', geo.W).attr('height', geo.H).attr('preserveAspectRatio', 'none');
      return;
    }
    if (mapDef.kind === 'korea') renderKorea(g, geo, vectorOpts);
    else {
      const o = { ...DM.DEFAULT_VECTOR, ...(vectorOpts || {}) };
      const w = DM.world();
      g.append('rect').attr('data-role', 'outside').attr('width', geo.W).attr('height', geo.H);
      g.append('path').attr('data-role', 'sea').attr('d', layerPath(geo, 'sphere', () => ({ type: 'Sphere' })));
      if (o.graticule) {
        g.append('path').attr('data-role', 'graticule').attr('d', layerPath(geo, 'graticule', () => d3.geoGraticule10()))
          .attr('fill', 'none').attr('stroke-width', 0.6);
      }
      g.append('path').attr('data-role', 'land').attr('d', layerPath(geo, 'land', () => w.land));
      if (o.borders) {
        g.append('path').attr('data-role', 'borders').attr('d', layerPath(geo, 'borders', () => w.borders))
          .attr('fill', 'none').attr('stroke-width', 0.7).attr('stroke-linejoin', 'round');
      }
    }
    DM.recolorBackground(g, mapDef, geo, vectorOpts);
  };

  // Applies colours (and the coastline stroke) to shapes drawn by DM.renderBackground.
  DM.recolorBackground = (g, mapDef, geo, opts) => {
    const role = (r) => g.selectAll(`[data-role="${r}"]`);
    if (mapDef.kind === 'korea') {
      const o = { ...DM.DEFAULT_KOREA, ...(opts || {}) };
      const u = geo.W / 1000;
      role('sea').attr('fill', o.sea);
      role('neighbors').attr('fill', o.neighbor);
      role('land').attr('fill', o.land).attr('stroke', o.coast || 'none').attr('stroke-width', o.coast ? 0.55 * u : 0);
      role('dokdo').attr('fill', o.land).attr('stroke', o.coast || 'none').attr('stroke-width', o.coast ? 0.4 * u : 0);
      role('provBorders').attr('stroke', o.border);
      role('natBorders').attr('stroke', o.border);
      role('labels').attr('fill', d3.interpolateLab(o.land, '#000')(0.55));
      return;
    }
    if (mapDef.kind === 'image') return;
    const o = { ...DM.DEFAULT_VECTOR, ...(opts || {}) };
    role('outside').attr('fill', o.outside);
    role('sea').attr('fill', o.sea);
    role('graticule').attr('stroke', d3.interpolateLab(o.sea, '#000')(0.12));
    role('land').attr('fill', o.land).attr('stroke', o.coast || 'none').attr('stroke-width', o.coast ? 0.7 : 0);
    role('borders').attr('stroke', o.border);
  };

  function renderKorea(g, geo, opts) {
    const o = { ...DM.DEFAULT_KOREA, ...(opts || {}) };
    const K = DM.koreaGeo();
    const u = geo.W / 1000;   // line widths scale with the map
    g.append('rect').attr('data-role', 'sea').attr('width', geo.W).attr('height', geo.H);
    if (o.neighbors) g.append('path').attr('data-role', 'neighbors').attr('d', layerPath(geo, 'neighbors', () => K.neighbors));
    g.append('path').attr('data-role', 'land').attr('d', layerPath(geo, 'provinces', () => K.provinces))
      .attr('stroke-linejoin', 'round');
    // Dokdo is far smaller than a pixel at this scale: draw it as a small island so it stays visible.
    if (K.dokdo) {
      const p = geo.project(K.dokdo);
      if (p) g.append('circle').attr('data-role', 'dokdo').attr('cx', p[0]).attr('cy', p[1]).attr('r', 1.6 * u);
    }
    if (o.provinces) {
      g.append('path').attr('data-role', 'provBorders').attr('d', layerPath(geo, 'provBorders', () => K.provBorders))
        .attr('fill', 'none').attr('stroke-width', 0.7 * u).attr('stroke-linejoin', 'round');
    }
    if (o.borders) {
      g.append('path').attr('data-role', 'natBorders').attr('d', layerPath(geo, 'natBorders', () => K.natBorders))
        .attr('fill', 'none').attr('stroke-width', 1.5 * u).attr('stroke-linejoin', 'round');
    }
    if (o.labels) {
      const fs = geo.W * 0.0105;
      const lab = g.append('g').attr('data-role', 'labels').attr('font-family', 'Malgun Gothic, Segoe UI, sans-serif')
        .attr('font-size', fs).attr('text-anchor', 'middle');
      for (const f of K.provinces.features) {
        const p = geo.project(f.properties.at);
        if (p) lab.append('text').attr('x', p[0]).attr('y', p[1] + fs * 0.35).text(f.properties.label);
      }
    }
  }

  // ---------- land mask + distance field for dot placement ----------
  // Grid cell value 1 = land or outside the globe (dots should avoid), 0 = sea.
  DM.buildField = (geo) => {
    const GW = 1000;
    const cw = geo.W / GW;
    const GH = Math.ceil(geo.H / cw);
    const cv = document.createElement('canvas');
    cv.width = GW; cv.height = GH;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, GW, GH);
    ctx.save();
    ctx.scale(1 / cw, 1 / cw);
    const path = d3.geoPath(geo.pathProj, ctx);
    ctx.fillStyle = '#fff'; ctx.beginPath(); path({ type: 'Sphere' }); ctx.fill();
    ctx.fillStyle = '#000'; ctx.beginPath(); path(geo.land || DM.world().land); ctx.fill();
    ctx.restore();
    const px = ctx.getImageData(0, 0, GW, GH).data;
    const land = new Uint8Array(GW * GH);
    for (let i = 0; i < land.length; i++) land[i] = px[i * 4] < 128 ? 1 : 0;
    const toLand = nearest(land, GW, GH, 1);   // for sea cells: nearest land cell
    const toSea = nearest(land, GW, GH, 0);    // for land cells: nearest sea cell
    return {
      GW, GH, cw, land,
      // signed distance (map units, + = sea) and unit direction pointing away from land
      sample(x, y) {
        const gx = DM.clamp(Math.floor(x / cw), 0, GW - 1);
        const gy = DM.clamp(Math.floor(y / cw), 0, GH - 1);
        const i = gy * GW + gx;
        const isLand = land[i] === 1;
        const src = isLand ? toSea : toLand;
        const nx = src.x[i], ny = src.y[i];
        if (nx < 0) return { d: isLand ? -1e9 : 1e9, ux: 0, uy: 0 };
        const cx = (gx + 0.5) * cw, cy = (gy + 0.5) * cw;
        const tx = (nx + 0.5) * cw, ty = (ny + 0.5) * cw;
        let dx = isLand ? tx - x : x - tx, dy = isLand ? ty - y : y - ty;
        let len = Math.hypot(dx, dy);
        if (len < 1e-6) { dx = cx - tx; dy = cy - ty; len = Math.hypot(dx, dy) || 1; }
        const dist = Math.hypot(cx - tx, cy - ty);
        return { d: isLand ? -dist : dist, ux: dx / len, uy: dy / len };
      },
      isLand(x, y) {
        const gx = Math.floor(x / cw), gy = Math.floor(y / cw);
        if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return true;
        return land[gy * GW + gx] === 1;
      },
    };
  };

  // Two-pass vector propagation: for every cell, coordinates of the nearest cell whose value === target.
  function nearest(grid, W, H, target) {
    const N = W * H;
    const nx = new Int16Array(N).fill(-1), ny = new Int16Array(N).fill(-1);
    const dd = new Float32Array(N).fill(Infinity);
    for (let i = 0; i < N; i++) if (grid[i] === target) { nx[i] = i % W; ny[i] = (i / W) | 0; dd[i] = 0; }
    const relax = (i, j, x, y) => {
      if (nx[j] < 0) return;
      const d = (nx[j] - x) ** 2 + (ny[j] - y) ** 2;
      if (d < dd[i]) { dd[i] = d; nx[i] = nx[j]; ny[i] = ny[j]; }
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (x > 0) relax(i, i - 1, x, y);
        if (y > 0) {
          relax(i, i - W, x, y);
          if (x > 0) relax(i, i - W - 1, x, y);
          if (x < W - 1) relax(i, i - W + 1, x, y);
        }
      }
      for (let x = W - 2; x >= 0; x--) relax(y * W + x, y * W + x + 1, x, y);
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (x < W - 1) relax(i, i + 1, x, y);
        if (y < H - 1) {
          relax(i, i + W, x, y);
          if (x < W - 1) relax(i, i + W + 1, x, y);
          if (x > 0) relax(i, i + W - 1, x, y);
        }
      }
      for (let x = 1; x < W; x++) relax(y * W + x, y * W + x - 1, x, y);
    }
    return { x: nx, y: ny };
  }

  // ---------- automatic calibration of a map image ----------
  // Detects colour edges in the image and searches projection / centre meridian /
  // scale / offset so that Natural Earth coastlines fall on those edges.
  DM.autoFit = async (img, onProgress = () => {}, onlyProj = null) => {
    const TW = Math.min(640, img.naturalWidth);
    const k = TW / img.naturalWidth;
    const TH = Math.max(2, Math.round(img.naturalHeight * k));
    const cv = document.createElement('canvas');
    cv.width = TW; cv.height = TH;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, TW, TH);
    ctx.drawImage(img, 0, 0, TW, TH);
    const px = ctx.getImageData(0, 0, TW, TH).data;

    // edges
    const edge = new Uint8Array(TW * TH);
    const diff = (a, b) => Math.max(Math.abs(px[a] - px[b]), Math.abs(px[a + 1] - px[b + 1]), Math.abs(px[a + 2] - px[b + 2]));
    for (let y = 0; y < TH; y++) {
      for (let x = 0; x < TW; x++) {
        const i = (y * TW + x) * 4;
        let d = 0;
        if (x < TW - 1) d = Math.max(d, diff(i, i + 4));
        if (y < TH - 1) d = Math.max(d, diff(i, i + TW * 4));
        if (d > 24) edge[y * TW + x] = 1;
      }
    }
    // chamfer distance transform to nearest edge
    const dist = new Float32Array(TW * TH);
    for (let i = 0; i < dist.length; i++) dist[i] = edge[i] ? 0 : 1e6;
    const A = 1, B = Math.SQRT2;
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const i = y * TW + x; let v = dist[i];
      if (x > 0) v = Math.min(v, dist[i - 1] + A);
      if (y > 0) { v = Math.min(v, dist[i - TW] + A); if (x > 0) v = Math.min(v, dist[i - TW - 1] + B); if (x < TW - 1) v = Math.min(v, dist[i - TW + 1] + B); }
      dist[i] = v;
    }
    for (let y = TH - 1; y >= 0; y--) for (let x = TW - 1; x >= 0; x--) {
      const i = y * TW + x; let v = dist[i];
      if (x < TW - 1) v = Math.min(v, dist[i + 1] + A);
      if (y < TH - 1) { v = Math.min(v, dist[i + TW] + A); if (x < TW - 1) v = Math.min(v, dist[i + TW + 1] + B); if (x > 0) v = Math.min(v, dist[i + TW - 1] + B); }
      dist[i] = v;
    }

    // coastline sample points (skip Antarctica, often cropped)
    const pts = [];
    for (const f of DM.world().land110.features) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) for (const ring of poly) for (const p of ring) if (p[1] > -60 && p[1] < 82) pts.push(p);
    }
    const step = Math.max(1, Math.floor(pts.length / 2200));
    const sample = pts.filter((_, i) => i % step === 0);

    const projected = (projKey, lon0) => {
      const p = DM.PROJECTIONS[projKey].make().rotate([-lon0, 0]).scale(1).translate([0, 0]).precision(1);
      const u = [], v = [];
      for (const ll of sample) {
        // drop points within 2° of the cut meridian (they may land on either side)
        let rel = ((ll[0] - lon0 + 540) % 360) - 180;
        if (Math.abs(Math.abs(rel) - 180) < 2) continue;
        const q = p(ll);
        if (q && isFinite(q[0]) && isFinite(q[1])) { u.push(q[0]); v.push(q[1]); }
      }
      const b = d3.geoPath(p).bounds({ type: 'Sphere' });
      return { u: Float64Array.from(u), v: Float64Array.from(v), b };
    };

    const score = (P, x, T) => {
      const [s, cx, cy, aspect] = x;
      if (s <= 0) return 1e9;
      let sum = 0;
      const n = P.u.length;
      for (let i = 0; i < n; i++) {
        const X = cx + s * P.u[i], Y = cy + s * aspect * P.v[i];
        if (X < 0 || Y < 0 || X >= TW - 1 || Y >= TH - 1) { sum += T * 0.7; continue; }
        const d = dist[(Y | 0) * TW + (X | 0)];
        sum += d < T ? d : T;
      }
      return sum / n;
    };

    const search = (f, x0, steps, minSteps, maxEval) => {
      let x = x0.slice(), fx = f(x), evals = 1;
      const st = steps.slice();
      while (evals < maxEval) {
        let improved = false;
        for (let i = 0; i < x.length; i++) {
          if (st[i] < minSteps[i]) continue;
          for (const sg of [1, -1]) {
            const y = x.slice(); y[i] += sg * st[i];
            const fy = f(y); evals++;
            if (fy < fx) { x = y; fx = fy; improved = true; break; }
          }
        }
        if (!improved) {
          let any = false;
          for (let i = 0; i < st.length; i++) { st[i] *= 0.5; if (st[i] >= minSteps[i]) any = true; }
          if (!any) break;
        }
      }
      return { x, fx };
    };

    const fitAt = (P, coarse) => {
      const b = P.b;
      const s0 = TW / (b[1][0] - b[0][0]);
      const x0 = [s0, TW / 2 - s0 * (b[0][0] + b[1][0]) / 2, TH / 2 - s0 * (b[0][1] + b[1][1]) / 2, 1];
      const inits = [x0, [x0[0], x0[1], -s0 * b[0][1], 1]];
      let best = null;
      for (const init of inits) {
        let r = search((x) => score(P, x, 24), init, [init[0] * 0.06, TW * 0.03, TH * 0.06, 0], [init[0] * 0.002, 0.3, 0.3, 1], coarse ? 160 : 400);
        r = search((x) => score(P, x, 8), r.x, [r.x[0] * 0.01, 2, 2, coarse ? 0 : 0.02], [r.x[0] * 0.0005, 0.1, 0.1, 0.002], coarse ? 120 : 500);
        if (!best || r.fx < best.fx) best = r;
      }
      return best;
    };

    const keys = onlyProj ? [onlyProj] : Object.keys(DM.PROJECTIONS);
    let best = null;
    let done = 0;
    const total = keys.length * 36 + 13;
    for (const key of keys) {
      for (let lon0 = -180; lon0 < 180; lon0 += 10) {
        const P = projected(key, lon0);
        const r = fitAt(P, true);
        if (!best || r.fx < best.fx) best = { key, lon0, ...r };
        done++;
      }
      onProgress(done / total);
      await DM.nextFrame();
    }
    // refine centre meridian to 1°
    const base = best.lon0;
    for (let lon0 = base - 6; lon0 <= base + 6; lon0++) {
      const P = projected(best.key, lon0);
      const r = fitAt(P, false);
      if (r.fx < best.fx) best = { key: best.key, lon0, ...r };
      done++;
      if (lon0 % 3 === 0) { onProgress(done / total); await DM.nextFrame(); }
    }
    onProgress(1);
    // Cylindrical projections: centre meridian and x offset are interchangeable —
    // pick the meridian that sits at the image centre.
    if (['equirect', 'miller', 'mercator', 'patterson'].includes(best.key)) {
      const rad = best.x[0] * Math.PI / 180;
      const lon0n = Math.round((best.lon0 + (TW / 2 - best.x[1]) / rad) * 2) / 2;
      best.x[1] += (lon0n - best.lon0) * rad;
      best.lon0 = lon0n;
    }
    const [s, cx, cy, aspect] = best.x;
    const lon0 = ((best.lon0 + 540) % 360) - 180;
    return {
      calib: { proj: best.key, lon0, s: s / k, cx: cx / k, cy: cy / k, aspect: Math.round(aspect * 1000) / 1000 },
      error: best.fx, // mean distance (px at 640 wide) between coastlines and image edges
    };
  };

  // Draw coastline overlay for calibration preview.
  DM.drawCalibPreview = (canvas, img, calib) => {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const k = W / img.naturalWidth;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);
    const base = DM.PROJECTIONS[calib.proj].make().rotate([-calib.lon0, 0])
      .scale(calib.s * k).translate([calib.cx * k, calib.cy * k]).precision(0.5);
    const proj = affine(base, calib.cx * k, calib.cy * k, calib.aspect || 1);
    const path = d3.geoPath(proj, ctx);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(220,30,60,0.9)';
    ctx.beginPath(); path(DM.world().land110); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,90,220,0.6)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); path({ type: 'Sphere' }); ctx.stroke();
    ctx.setLineDash([]);
  };
})();
