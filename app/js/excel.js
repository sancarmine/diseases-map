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
      throw new Error('헤더(WOAH listed Diseases / Year / Country(또는 지역·시도·시군구) / Species / Reference)를 찾지 못했습니다. 첫 줄에 열 제목이 있는지 확인하거나, 처음 화면의 엑셀 템플릿을 받아 쓰세요.');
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
    if (!records.length) throw new Error('데이터 행이 없습니다. 열 제목 아래 행에 발생 기록을 적어 주세요.');
    return {
      sheetName: chosen.name,
      columns: Object.fromEntries(Object.entries(map).map(([k, c]) => [k, cellText(headerRow[c])])),
      records,
    };
  };

  // ---------- empty template to fill in ----------
  // Sheet 1 "데이터" holds only the header row, so the file is ready to fill and upload. Sheet 2
  // "작성 방법" explains each column and shows format examples (the parser reads the first sheet
  // that has a header row, so the examples are never loaded by accident).
  DM.XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  DM.makeTemplate = (family) => {
    const korea = family === 'korea';
    const head = ['WOAH listed Diseases', 'Year', korea ? 'Region' : 'Country', 'Species', 'Reference'];
    const widths = [{ wch: 30 }, { wch: 12 }, { wch: korea ? 30 : 24 }, { wch: 26 }, { wch: 34 }];
    const examples = korea ? [
      ['African swine fever', 2019, '경기도 파주시', 'Sus scrofa', '보고서·논문 이름', '기본 형식: 시도 + 시군구'],
      ['', 2020, '강원 화천', 'Sus scrofa', '', '질병명을 비우면 바로 위 행과 같은 질병 · 시도 약칭도 인식'],
      ['Foot and mouth disease', '2010~2011', 'Gyeonggi-do Icheon', 'Bos taurus', '', '범위 연도 · 로마자 지명'],
      ['Rabies', '', '강원도', 'Canis lupus familiaris', '', '시도만 적으면 시도 가운데 · 연도를 모르면 비움(점선 테두리)'],
      ['Brucellosis', '1979~', '북한', 'Bos taurus', '', '나라 이름만 적으면 나라 가운데'],
    ] : [
      ['African swine fever', 2019, 'Korea', 'Sus scrofa', '보고서·논문 이름', '기본 형식'],
      ['', 2020, 'Viet Nam', 'Sus scrofa', '', '질병명을 비우면 바로 위 행과 같은 질병'],
      ['Foot and mouth disease', '1999~2003', 'Spain, France', 'Bos taurus', '', '범위 연도 · 여러 나라는 쉼표로 나눔'],
      ['Rabies', '', '일본', 'Canis lupus familiaris', '', '연도를 모르면 비움(점선 테두리) · 한글 국가명 가능'],
      ['Bluetongue', '1979~', 'Austrailia', 'Ovis aries', '', '흔한 오타는 자동 보정 (Austrailia → Australia)'],
    ];
    const guide = [
      [`WOAH 질병 발생 지도 — 엑셀 작성 방법 (${korea ? '한반도 지도' : '세계지도'})`],
      [],
      ['1. 첫 번째 시트(데이터)의 1행 열 제목은 그대로 두고, 2행부터 한 줄에 발생 기록 하나씩 적습니다.'],
      ['2. 열 순서는 바꿔도 됩니다. 열을 더 넣으면(예: 추가 참고문헌, 비고) 지도에서 닷을 눌렀을 때 함께 보입니다.'],
      ['3. WOAH listed Diseases: 질병명. 위 행과 같은 질병이면 비워 두거나 셀을 병합해도 됩니다. 질병 7개까지 무지개색이 정해집니다.'],
      ['4. Year: 2019, 1999~2003, 1979~ 처럼 적습니다. 1990년 이전은 연하게, 1990~2009는 중간, 2010 이후는 진하게 표시합니다(설정에서 변경).'],
      korea
        ? ['5. Region: 경기도 화성시, 충북 음성, Gyeonggi-do Hwaseong처럼 시도·시군구를 적습니다. 열을 시도와 시군구 둘로 나눠도 됩니다(열 제목: 시도, 시군구).']
        : ['5. Country: 영어 또는 한글 국가명을 적습니다. 흔한 오타는 자동으로 고치고, 여러 나라는 쉼표로 나눕니다(예: Spain, France).'],
      ['6. Species: 종(숙주) · Reference: 참고자료. 비워 둬도 됩니다.'],
      [],
      ['아래는 작성 형식을 보여 주는 예시이며 실제 발생 기록이 아닙니다.'],
      [...head, '설명'],
      ...examples,
    ];
    const wb = XLSX.utils.book_new();
    const data = XLSX.utils.aoa_to_sheet([head]);
    data['!cols'] = widths;
    XLSX.utils.book_append_sheet(wb, data, '데이터');
    const help = XLSX.utils.aoa_to_sheet(guide);
    help['!cols'] = [...widths, { wch: 52 }];
    XLSX.utils.book_append_sheet(wb, help, '작성 방법');
    return new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true })], { type: DM.XLSX_MIME });
  };
})();
