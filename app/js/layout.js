window.DM = window.DM || {};

(function () {
  // Place dots near their anchor without overlapping each other. With sea: true (world map) dots
  // near a coast are nudged into the sea; with sea: false (Korean map) they stay on the region.
  // dots: [{ key, anchor:[x,y]|null, pin:[x,y]|null, cluster, landlocked, offmap }]
  // Returns Map key -> [x, y].
  DM.layoutDots = (dots, geo, field, r, { sea = true } = {}) => {
    const gap = r * 0.28;
    const minD = 2 * r + gap;
    const clearance = r * 0.85;
    const out = new Map();
    const nodes = [];
    const GOLD = Math.PI * (3 - Math.sqrt(5));

    // spiral start positions per cluster (deterministic)
    const byCluster = new Map();
    for (const d of dots) {
      if (!d.anchor) continue;
      if (!byCluster.has(d.cluster)) byCluster.set(d.cluster, []);
      byCluster.get(d.cluster).push(d);
    }
    for (const list of byCluster.values()) {
      let i = 0;
      for (const d of list) {
        const n = { d, x: 0, y: 0, ax: d.anchor[0], ay: d.anchor[1], fixed: !!d.pin, sea: true };
        if (d.pin) { n.x = d.pin[0]; n.y = d.pin[1]; }
        else {
          const rad = minD * 0.55 * Math.sqrt(i);
          n.x = n.ax + Math.cos(i * GOLD) * rad;
          n.y = n.ay + Math.sin(i * GOLD) * rad;
          i++;
        }
        // landlocked or far inland anchors: don't push to the sea
        const s = field.sample(n.ax, n.ay);
        n.sea = sea && !d.landlocked && s.d > -geo.W * 0.03;
        nodes.push(n);
      }
    }
    // pinned dots without anchors (unresolved but placed by hand)
    for (const d of dots) {
      if (!d.anchor && d.pin) nodes.push({ d, x: d.pin[0], y: d.pin[1], ax: d.pin[0], ay: d.pin[1], fixed: true, sea: false });
    }

    const free = nodes.filter((n) => !n.fixed);
    const ITER = 260;
    for (let it = 0; it < ITER; it++) {
      const k = it < ITER - 40 ? 0.05 : 0.0;
      for (const n of free) { n.x += (n.ax - n.x) * k; n.y += (n.ay - n.y) * k; }
      // collisions
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            if (a.fixed && b.fixed) continue;
            let dx = a.x - b.x, dy = a.y - b.y;
            if (Math.abs(dx) >= minD || Math.abs(dy) >= minD) continue;
            let dist = Math.hypot(dx, dy);
            if (dist >= minD) continue;
            if (dist < 1e-6) { const ang = (i * 7 + j * 13) % 360 * Math.PI / 180; dx = Math.cos(ang); dy = Math.sin(ang); dist = 1; }
            else { dx /= dist; dy /= dist; }
            const push = minD - dist;
            if (a.fixed) { b.x -= dx * push; b.y -= dy * push; }
            else if (b.fixed) { a.x += dx * push; a.y += dy * push; }
            else { a.x += dx * push / 2; a.y += dy * push / 2; b.x -= dx * push / 2; b.y -= dy * push / 2; }
          }
        }
      }
      // keep in the sea
      for (const n of free) {
        if (!n.sea) continue;
        const s = field.sample(n.x, n.y);
        if (s.d < clearance) {
          const m = Math.min(clearance - s.d, r * 3) * 0.6;
          n.x += s.ux * m; n.y += s.uy * m;
        }
      }
      for (const n of free) { n.x = DM.clamp(n.x, r, geo.W - r); n.y = DM.clamp(n.y, r, geo.H - r); }
    }
    for (const n of nodes) out.set(n.d.key, [n.x, n.y]);

    // unresolved & unpinned: tray in the top-left corner
    let t = 0;
    for (const d of dots) {
      if (d.anchor || d.pin || d.offmap) continue;
      out.set(d.key, [r * 2 + (t % 12) * minD, r * 2 + Math.floor(t / 12) * minD]);
      t++;
    }
    return out;
  };
})();
