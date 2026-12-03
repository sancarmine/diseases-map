window.DM = window.DM || {};

(function () {
  let index = null;

  function build() {
    const byName = new Map();   // normalized alias -> place
    const places = [];
    for (const [name, lat, lon, ...aliases] of DM.PLACES) {
      const p = { name, lat, lon, kind: 'curated' };
      places.push(p);
      for (const a of [name, ...aliases]) {
        const k = DM.normName(a);
        if (k && !byName.has(k)) byName.set(k, p);
      }
    }
    // Natural Earth country names as a fallback (anchor = coast point nearest the centroid).
    const w = DM.world();
    const worldByName = new Map();
    for (const f of w.countries.features) {
      const nm = f.properties && f.properties.name;
      if (!nm) continue;
      const k = DM.normName(nm);
      const alias = DM.WORLD_NAME_ALIASES[k];
      if (alias) { const p = byName.get(DM.normName(alias)); if (p && !byName.has(k)) byName.set(k, p); continue; }
      if (byName.has(k)) continue;
      worldByName.set(k, { name: nm, feature: f, kind: 'world' });
    }
    const fuzzyKeys = [...byName.keys(), ...worldByName.keys()].filter((k) => /^[a-z ]+$/.test(k) && k.length >= 4);
    index = { byName, worldByName, places, fuzzyKeys };
    return index;
  }

  // Coastline point of a Natural Earth country closest to its centroid.
  function worldAnchor(entry) {
    if (entry.lat != null) return entry;
    const w = DM.world();
    const target = entry.feature;
    const coast = topojson.mesh(w.topo, w.topo.objects.countries, (a, b) => a === b && a.properties && a.properties.name === entry.name);
    const c = d3.geoCentroid(target);
    let best = null, bd = Infinity;
    for (const line of coast.coordinates || []) {
      for (const p of line) {
        const d = d3.geoDistance(p, c);
        if (d < bd) { bd = d; best = p; }
      }
    }
    const pt = best || c;
    entry.lon = pt[0]; entry.lat = pt[1];
    entry.landlocked = !best;
    return entry;
  }

  function lookupExact(k) {
    const ix = index || build();
    if (ix.byName.has(k)) return { ...ix.byName.get(k), how: 'exact' };
    if (ix.worldByName.has(k)) { const e = worldAnchor(ix.worldByName.get(k)); return { name: e.name, lat: e.lat, lon: e.lon, kind: 'world', how: 'exact' }; }
    return null;
  }

  // Which gazetteer comes first: 'world' (countries, dots on the coast) or 'korea' (시도/시군구, dots on the region).
  let region = 'world';
  DM.setPlaceRegion = (r) => { region = r === 'korea' ? 'korea' : 'world'; };
  DM.placeRegion = () => region;

  // On the world map a Korean region is shown at Korea; on the Korean map "Korea" means the whole country.
  const koreaToWorld = (p) => lookupExact(DM.normName(p.c === 'KP' ? 'North Korea' : 'Korea'));
  const worldToKorea = (p) => {
    if (p && (p.name === 'Korea' || p.name === 'North Korea')) {
      return DM.koreaPlaceByName(p.name === 'Korea' ? '대한민국' : '북한');
    }
    return p;
  };

  DM.placeByName = (name) => {
    if (region === 'korea') {
      const kr = DM.koreaPlaceByName(name);
      if (kr) return kr;
      const w = lookupExact(DM.normName(name));
      return w ? { ...worldToKorea(w), how: 'exact' } : null;
    }
    const w = lookupExact(DM.normName(name));
    if (w) return w;
    const kr = DM.koreaPlaceByName(name);
    return kr ? { ...koreaToWorld(kr), how: 'exact' } : null;
  };

  // All selectable place names (for manual matching UI)
  DM.allPlaceNames = () => {
    const ix = index || build();
    const names = new Set(ix.places.map((p) => p.name));
    for (const e of ix.worldByName.values()) names.add(e.name);
    const world = [...names].sort((a, b) => a.localeCompare(b));
    return region === 'korea' ? [...DM.koreaPlaceNames(), ...world] : world;
  };

  // Resolve a single place token. `aliases` = user overrides {normalizedToken: placeName | '__none__'}.
  DM.resolvePlace = (token, aliases = {}) => {
    const k = DM.normName(token);
    if (!k) return null;
    if (aliases[k]) {
      if (aliases[k] === '__none__') return null;
      const r = DM.placeByName(aliases[k]);
      if (r) return { ...r, how: 'manual' };
    }
    if (region === 'korea') {
      const kr = DM.resolveKorea(token);
      if (kr) return kr;
      const w = resolveWorld(token, aliases);
      return w ? { ...worldToKorea(w), how: w.how } : null;
    }
    const w = lookupExact(k);
    if (w) return w;
    const kr = DM.resolveKorea(token, { strict: true });
    if (kr) return { ...koreaToWorld(kr), how: kr.how === 'exact' ? 'exact' : 'contains' };
    return resolveWorld(token, aliases);
  };

  function resolveWorld(token, aliases) {
    const ix = index || build();
    const k = DM.normName(token);
    let r = lookupExact(k);
    if (r) return r;
    // "USA (California)" -> try inner part first, then outer
    const paren = String(token).match(/^(.*?)\(([^)]*)\)(.*)$/);
    if (paren) {
      r = DM.resolvePlace(paren[2], aliases) || DM.resolvePlace(paren[1] + ' ' + paren[3], aliases);
      if (r) return r;
    }
    // contains a known name as whole words ("south coast of France")
    let sub = null;
    for (const [alias, p] of ix.byName) {
      if (alias.length < 4 || !/^[a-z ]+$/.test(alias)) continue;
      if ((' ' + k + ' ').includes(' ' + alias + ' ') && (!sub || alias.length > sub.alias.length)) sub = { alias, p };
    }
    if (sub) return { ...sub.p, how: 'contains' };
    // typo tolerance ("Tiwan", "Austrailia", "Italiy", "Moroco", "Slovenian")
    if (/^[a-z ]+$/.test(k) && k.length >= 4) {
      const allow = k.length <= 5 ? 1 : k.length <= 9 ? 2 : 3;
      let best = null, bd = Infinity, tie = false;
      for (const cand of ix.fuzzyKeys) {
        if (Math.abs(cand.length - k.length) > allow) continue;
        const d = DM.levenshtein(k, cand);
        if (d < bd) { bd = d; best = cand; tie = false; }
        else if (d === bd && best && lookupExact(best).name !== lookupExact(cand).name) tie = true;
      }
      if (best && bd <= allow && !tie) return { ...lookupExact(best), how: 'fuzzy' };
    }
    return null;
  }

  // Split a Country cell into place tokens ("Spain, France" -> ["Spain", "France"]).
  DM.splitPlaces = (cell, aliases = {}) => {
    const s = String(cell ?? '').trim();
    if (!s) return [];
    // whole cell is one known name ("Trinidad and Tobago", "Bosnia & Herzegovina")
    const exact = (x) => { const r = DM.resolvePlace(x, aliases); return !!r && (r.how === 'exact' || r.how === 'manual'); };
    if (exact(s)) return [s];
    const parts = s.split(/\s*[,;/·、+&]\s*/).map((x) => x.trim()).filter(Boolean);
    const out = [];
    for (const p of parts) {
      if (/\s+and\s+/i.test(p) && !exact(p)) out.push(...p.split(/\s+and\s+/i).map((x) => x.trim()).filter(Boolean));
      else out.push(p);
    }
    return out;
  };
})();
