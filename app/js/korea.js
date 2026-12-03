window.DM = window.DM || {};

// Korean peninsula: map geometry (decoded from window.DM_KOREA) and a gazetteer that recognises
// 시도 / 시군구 names in Korean, short forms (충북, 경남 …) and romanisations.
(function () {
  // Short names and extra spellings per province (ISO 3166-2). The first entry is the map label.
  const SHORT = {
    'KR-11': ['서울', '서울시', 'Seoul', 'Soul'], 'KR-26': ['부산', '부산시', 'Busan', 'Pusan'],
    'KR-27': ['대구', '대구시', 'Daegu', 'Taegu'], 'KR-28': ['인천', '인천시', 'Incheon', 'Inchon'],
    'KR-29': ['광주', '광주광역시', 'Gwangju', 'Kwangju'], 'KR-30': ['대전', '대전시', 'Daejeon', 'Taejon'],
    'KR-31': ['울산', '울산시', 'Ulsan'], 'KR-50': ['세종', '세종시', 'Sejong'],
    'KR-41': ['경기', 'Gyeonggi', 'Kyonggi', 'Kyunggi'], 'KR-42': ['강원', '강원특별자치도', 'Gangwon', 'Kangwon'],
    'KR-43': ['충북', 'Chungbuk', 'Chungcheongbuk', 'North Chungcheong', 'Chungchongbuk'],
    'KR-44': ['충남', 'Chungnam', 'Chungcheongnam', 'South Chungcheong', 'Chungchongnam'],
    'KR-45': ['전북', '전북특별자치도', 'Jeonbuk', 'Jeollabuk', 'North Jeolla', 'Chollabuk'],
    'KR-46': ['전남', 'Jeonnam', 'Jeollanam', 'South Jeolla', 'Chollanam'],
    'KR-47': ['경북', 'Gyeongbuk', 'Gyeongsangbuk', 'North Gyeongsang', 'Kyongsangbuk'],
    'KR-48': ['경남', 'Gyeongnam', 'Gyeongsangnam', 'South Gyeongsang', 'Kyongsangnam'],
    'KR-49': ['제주', '제주도', 'Jeju', 'Cheju', 'Jeju Island', 'Jejudo'],
    'KP-01': ['평양', '평양시', 'Pyongyang'], 'KP-02': ['평남', 'South Pyongan', 'Pyongannam'],
    'KP-03': ['평북', 'North Pyongan', 'Pyonganbuk'], 'KP-04': ['자강', 'Chagang', 'Jagang'],
    'KP-05': ['황남', 'South Hwanghae', 'Hwanghaenam'], 'KP-06': ['황북', 'North Hwanghae', 'Hwanghaebuk'],
    'KP-07': ['강원', '북강원', 'Kangwon North Korea'], 'KP-08': ['함남', 'South Hamgyong', 'Hamgyongnam'],
    'KP-09': ['함북', 'North Hamgyong', 'Hamgyongbuk'], 'KP-10': ['양강', '양강도', '량강', 'Ryanggang', 'Yanggang'],
    'KP-13': ['라선', '나선', '라선시', 'Rason', 'Rajin Sonbong'],
  };
  const COUNTRIES = {
    KR: ['대한민국', '한국', '남한', 'Korea', 'South Korea', 'Republic of Korea', 'Korea Republic of', 'Korea Rep', 'ROK', 'S Korea'],
    KP: ['북한', '조선민주주의인민공화국', 'North Korea', 'DPRK', 'Korea DPR', 'Democratic Peoples Republic of Korea', 'Korea Democratic Peoples Republic of', 'N Korea'],
  };
  const KP_HINT = /북한|north korea|dprk|korea dpr|조선민주주의인민공화국/;
  const KR_HINT = /남한|대한민국|south korea|republic of korea/;
  const SUFFIX_KO = /(특별자치도|특별자치시|특별시|광역시|직할시)$/;
  const SUFFIX_EN = /( special self governing (province|city)| metropolitan city| special city| province| city| do| si| gun| gu)$/;

  const decode = (a, q) => {
    const r = [];
    let x = 0, y = 0;
    for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; r.push([x / q, y / q]); }
    return r;
  };

  // ---------- geometry ----------
  let geo = null;
  DM.koreaGeo = () => {
    if (geo) return geo;
    const K = window.DM_KOREA, q = K.q;
    const provinces = {
      type: 'FeatureCollection',
      features: K.provinces.map((p) => ({
        type: 'Feature',
        properties: { iso: p.iso, c: p.c, ko: p.ko, label: SHORT[p.iso]?.[0] || p.ko, at: p.p },
        geometry: { type: 'MultiPolygon', coordinates: p.g.map((poly) => poly.map((r) => decode(r, q))) },
      })),
    };
    const neighbors = {
      type: 'FeatureCollection',
      features: K.neighbors.map((n) => ({
        type: 'Feature', properties: { c: n.c },
        geometry: { type: 'MultiPolygon', coordinates: n.g.map((poly) => poly.map((r) => decode(r, q))) },
      })),
    };
    geo = {
      provinces, neighbors,
      provBorders: { type: 'MultiLineString', coordinates: K.borders.prov.map((r) => decode(r, q)) },
      natBorders: { type: 'MultiLineString', coordinates: K.borders.nat.map((r) => decode(r, q)) },
      land: { type: 'FeatureCollection', features: [...provinces.features, ...neighbors.features] },
      dokdo: K.dokdo,
    };
    return geo;
  };

  // ---------- gazetteer ----------
  const key = (s) => DM.normName(s).replace(/ /g, '');
  let ix = null;

  function build() {
    const K = window.DM_KOREA;
    const byKey = new Map();
    const byName = new Map();
    const places = [];
    const add = (p, names) => {
      places.push(p);
      byName.set(p.name, p);
      for (const nm of names) {
        if (!nm) continue;
        const n = DM.normName(nm);
        const variants = new Set([n.replace(/ /g, '')]);
        if (/[가-힣]/.test(n)) {
          const s = n.replace(/ /g, '').replace(SUFFIX_KO, '');
          if (s.length >= 2) variants.add(s);
        } else {
          let s = n;
          while (SUFFIX_EN.test(s)) s = s.replace(SUFFIX_EN, '');
          if (s.replace(/ /g, '').length >= 4) variants.add(s.replace(/ /g, ''));
          // KOSTAT romanisation without hyphen: "hwaseongsi" -> "hwaseong"
          const m = n.match(/^([a-z]{4,})(si|gun|gu)$/);
          if (m) variants.add(m[1]);
        }
        for (const v of variants) {
          if (!byKey.has(v)) byKey.set(v, []);
          if (!byKey.get(v).includes(p)) byKey.get(v).push(p);
        }
      }
    };
    for (const [c, names] of Object.entries(COUNTRIES)) {
      const [lon, lat] = K.countries[c];
      add({ name: names[0], lat, lon, kind: 'kr-country', c }, names);
    }
    const provByIso = {};
    // Natural Earth's alternative names contain a few mistakes (e.g. "Kwangju" under 전라남도),
    // so an alternative name is skipped when it is another province's main name.
    const primary = (p) => [p.ko, p.en, ...(SHORT[p.iso] || [])];
    const owner = new Map();
    for (const p of K.provinces) for (const n of primary(p)) if (!owner.has(key(n))) owner.set(key(n), p.iso);
    for (const p of K.provinces) {
      const kpGangwon = p.c === 'KP' && p.ko === '강원도';   // plain "강원도" means the South one
      const name = kpGangwon ? '강원도(북한)' : p.ko;
      const place = { name, lat: p.p[1], lon: p.p[0], kind: 'kr-province', c: p.c, iso: p.iso };
      provByIso[p.iso] = place;
      const alt = (p.alt || '').split('|').filter((n) => n && (!owner.has(key(n)) || owner.get(key(n)) === p.iso));
      let names = [...primary(p), ...alt];
      if (p.c === 'KP') names.push(...names.filter((n) => /[가-힣]/.test(n)).map((n) => '북한 ' + n));
      if (kpGangwon) names = [name, ...names.filter((n) => n !== '강원도')];
      add(place, names);
    }
    // KP 강원도 is reachable as "강원도(북한)", "북한 강원도", "Kangwon (North Korea)"; plain "강원도" = South.
    for (const [nm, en, iso, lon, lat, parent] of K.cities) {
      const prov = provByIso[iso];
      if (!prov || (iso === 'KR-50' && nm === '세종시')) continue;
      const full = parent ? `${parent} ${nm}` : nm;
      const place = { name: `${prov.name} ${full}`, lat, lon, kind: 'kr-city', c: 'KR', iso, short: full };
      const names = [nm, full, en];
      if (!parent && /[시군구]$/.test(nm) && nm.length >= 3) names.push(nm.slice(0, -1));
      if (parent) names.push(parent + nm);
      add(place, names);
    }
    // islands written instead of their 시군
    const ISLANDS = { 울릉도: '경상북도 울릉군', 백령도: '인천광역시 옹진군', 연평도: '인천광역시 옹진군', 강화도: '인천광역시 강화군',
      거제도: '경상남도 거제시', 남해도: '경상남도 남해군', 안면도: '충청남도 태안군', Ulleungdo: '경상북도 울릉군', Geojedo: '경상남도 거제시' };
    for (const [island, nm] of Object.entries(ISLANDS)) if (byName.get(nm)) add(byName.get(nm), [island]);
    if (K.dokdo) add({ name: '경상북도 울릉군 독도', lat: K.dokdo[1], lon: K.dokdo[0], kind: 'kr-city', c: 'KR', iso: 'KR-47', short: '독도' }, ['독도', 'Dokdo', 'Liancourt Rocks']);
    const latinKeys = [...byKey.keys()].filter((k) => /^[a-z]{5,}$/.test(k));
    ix = { byKey, byName, places, provByIso, latinKeys };
    return ix;
  }

  // Choose among places sharing a name: country > province (South first) > city; flag real ambiguity.
  const rank = (p) => (p.kind === 'kr-country' ? 0 : p.kind === 'kr-province' ? (p.c === 'KR' ? 1 : 2) : 3);
  function pick(cands, ctx) {
    if (!cands || !cands.length) return null;
    let c = ctx ? cands.filter((p) => p.c === ctx) : cands;
    if (!c.length) c = cands;
    c = c.slice().sort((a, b) => rank(a) - rank(b));
    const top = c.filter((p) => rank(p) === rank(c[0]));
    return { place: top[0], amb: top.length > 1 };
  }
  const result = (r, how) => (r ? { ...r.place, how: r.amb ? 'ambiguous' : how } : null);

  // Resolve one location token, e.g. "경기 화성", "경기도 화성시 봉담읍", "Hwaseong, Gyeonggi-do", "충북", "북한 강원도".
  // strict: only names that are clearly Korean (used on the world map).
  DM.resolveKorea = (token, { strict = false } = {}) => {
    const I = ix || build();
    const s = DM.normName(token);
    if (!s) return null;
    const ctx = KP_HINT.test(s) ? 'KP' : KR_HINT.test(s) ? 'KR' : null;
    let r = pick(I.byKey.get(s.replace(/ /g, '')), ctx);
    if (r) return result(r, 'exact');
    const words = s.replace(KP_HINT, ' ').replace(KR_HINT, ' ').split(' ').filter(Boolean);
    if (!words.length) return ctx ? result(pick(I.byKey.get(key(COUNTRIES[ctx][0]))), 'exact') : null;
    // province named somewhere in the token (longest span of up to 3 words)
    let prov = null, span = null;
    for (let len = Math.min(3, words.length); len >= 1 && !prov; len--) {
      for (let i = 0; i + len <= words.length; i++) {
        const cands = (I.byKey.get(words.slice(i, i + len).join('')) || []).filter((p) => p.kind === 'kr-province' && (!ctx || p.c === ctx));
        if (cands.length) { prov = pick(cands).place; span = [i, i + len]; break; }
      }
    }
    const rest = prov ? [...words.slice(0, span[0]), ...words.slice(span[1])] : words;
    const cityIn = (k, iso) => (I.byKey.get(k) || []).filter((p) => p.kind === 'kr-city' && (!iso || p.iso === iso));
    if (prov) {
      if (!rest.length) return { ...prov, how: 'exact' };
      let c = cityIn(rest.join(''), prov.iso);
      if (c.length) return result(pick(c), 'exact');
      for (let i = 0; i < rest.length; i++) {           // extra words such as 읍/면/동 or "Korea"
        for (const k of [rest.slice(i, i + 2).join(''), rest[i]]) {
          c = cityIn(k, prov.iso);
          if (c.length) return result(pick(c), 'contains');
        }
      }
      c = cityIn(rest.join(''));                         // province changed since 2018 (e.g. 대구 군위군)
      if (c.length === 1) return { ...c[0], how: 'contains' };
      return { ...prov, how: 'contains' };
    }
    if (strict && !/[가-힣]/.test(s)) return null;
    for (let i = 0; i < words.length; i++) {
      for (const k of [words.slice(i, i + 2).join(''), words[i]]) {
        r = pick(I.byKey.get(k), ctx);
        if (r) return result(r, 'contains');
      }
    }
    // typo tolerance for romanised names ("Gyeongii", "Chungchungbuk")
    const k = s.replace(/ /g, '');
    if (!strict && /^[a-z]{5,}$/.test(k)) {
      const allow = k.length <= 7 ? 1 : 2;
      let best = null, bd = Infinity, tie = false;
      for (const cand of I.latinKeys) {
        if (Math.abs(cand.length - k.length) > allow) continue;
        const d = DM.levenshtein(k, cand);
        if (d < bd) { bd = d; best = cand; tie = false; } else if (d === bd) tie = true;
      }
      if (best && bd <= allow && !tie) return result(pick(I.byKey.get(best)), 'fuzzy');
    }
    return null;
  };

  DM.koreaPlaceByName = (name) => {
    const I = ix || build();
    const p = I.byName.get(String(name).trim());
    return p ? { ...p, how: 'exact' } : null;
  };
  DM.koreaPlaceNames = () => (ix || build()).places.map((p) => p.name);
  DM.koreaShortName = (iso) => SHORT[iso]?.[0];
})();
