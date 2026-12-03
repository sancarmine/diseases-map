window.DM = window.DM || {};

(function () {
  const COLS = {
    disease: [/disease/i, /질병/, /병명/, /pathogen/i],
    year: [/^year/i, /year$/i, /연도/, /년도/, /발생\s*년/, /^date$/i],
    country: [/countr/i, /^region/i, /지역/, /국가/, /나라/, /location/i],
    species: [/species/i, /^host/i, /^종$/, /종명/, /숙주/],
    reference: [/referen/i, /^ref\b/i, /참고/, /문헌/, /citation/i, /^source$/i],
    // Korean data may split the location into 시도 / 시군구 columns (combined into one location)
    sido: [/^시\s*[·./]?\s*도/, /광역/, /^province/i, /^state$/i, /^sido$/i],
    sigungu: [/시\s*[·./]?\s*군\s*[·./]?\s*구/, /^시\s*[·./]?\s*군/, /^district/i, /^county/i, /^city$/i, /municipal/i, /sigungu/i],
  };

  function classify(cell) {
    const s = String(cell ?? '').trim();
    if (!s) return null;
    for (const key of Object.keys(COLS)) {
      if (COLS[key].some((re) => re.test(s))) return key;
    }
    return null;
  }

  // Copy merged-cell values into every cell of the merge range
  // (review tables often merge the disease column).
  function fillMerges(ws) {
    const merges = ws['!merges'] || [];
    for (const m of merges) {
      const tl = ws[XLSX.utils.encode_cell(m.s)];
      if (!tl) continue;
      for (let r = m.s.r; r <= m.e.r; r++) {
        for (let c = m.s.c; c <= m.e.c; c++) {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (!ws[ref]) ws[ref] = { ...tl };
        }
      }
    }
  }

  function cellText(v) {
    if (v == null) return '';
    if (v instanceof Date) return String(v.getFullYear());
    return String(v).replace(/\r\n?/g, '\n').trim();
  }

  function findHeader(rows) {
    let best = null;
    const limit = Math.min(rows.length, 20);
    for (let i = 0; i < limit; i++) {
      const map = {};
      (rows[i] || []).forEach((cell, c) => {
        const k = classify(cell);
        if (k && map[k] == null) map[k] = c;
      });
      const n = Object.keys(map).length;
      const hasPlace = map.country != null || map.sido != null || map.sigungu != null;
      if (hasPlace && (map.disease != null || n >= 3) && (!best || n > best.n)) {
        best = { row: i, map, n };
      }
    }
    return best;
  }

  // Parse year strings like 2005, "1999~2003", "1979~", "1998-1999", "1998-99", "1990s".
  DM.parseYear = (raw) => {
    const s = cellText(raw);
    if (!s) return { start: null, end: null, open: false };
    let nums = [];
    const short = s.match(/(?<!\d)(1[6-9]\d{2}|20\d{2})\s*[-~–—]\s*(\d{2})(?!\d)/);
    if (short) {
      const a = +short[1];
      nums = [a, Math.floor(a / 100) * 100 + +short[2]];
    }
    for (const m of s.matchAll(/(?<!\d)(1[6-9]\d{2}|20\d{2})(?!\d)/g)) nums.push(+m[1]);
    if (!nums.length) return { start: null, end: null, open: false };
    const open = /[~\-–—]\s*$/.test(s) || /present|current|현재|이후/i.test(s);
    return { start: Math.min(...nums), end: Math.max(...nums), open };
  };

  DM.parseWorkbook = (arrayBuffer) => {
    const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
    let chosen = null;
    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name];
      fillMerges(ws);
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true });
      const header = findHeader(rows);
      const offset = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.r : 0;
      if (header) { chosen = { name, rows, header, offset }; break; }
    }
    if (!chosen) {
      throw new Error('헤더(WOAH listed Diseases / Year / Country(또는 지역·시도·시군구) / Species / Reference)를 찾지 못했습니다. 첫 줄에 열 제목이 있는지 확인하세요.');
    }
    const { rows, header } = chosen;
    const map = header.map;
    const used = new Set(Object.values(map));
    const headerRow = rows[header.row];
    const records = [];
    let lastDisease = '';
    for (let i = header.row + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const get = (k) => (map[k] == null ? '' : cellText(r[map[k]]));
      let disease = get('disease');
      const sido = get('sido'), sigungu = get('sigungu');
      const country = sido || sigungu ? [sido, sigungu].filter(Boolean).join(' ') : get('country');
      const yearRaw = get('year');
      const species = get('species');
      const reference = get('reference');
      if (!disease && !country && !yearRaw && !species) continue;
      if (!disease) disease = lastDisease; else lastDisease = disease;
      if (!disease || !country) continue;
      const extras = [];
      r.forEach((cell, c) => {
        if (used.has(c)) return;
        const t = cellText(cell);
        if (t) extras.push({ label: cellText(headerRow[c]), text: t });
      });
      records.push({
        row: i + 1 + chosen.offset,
        disease: disease.replace(/\s+/g, ' '),
        yearRaw,
        year: DM.parseYear(yearRaw),
        country,
        species,
        reference,
        extras,
      });
    }
    if (!records.length) throw new Error('데이터 행이 없습니다.');
    return {
      sheetName: chosen.name,
      columns: Object.fromEntries(Object.entries(map).map(([k, c]) => [k, cellText(headerRow[c])])),
      records,
    };
  };
})();
