window.DM = window.DM || {};

(function () {
  const { $, esc } = DM;
  const app = DM.app;
  const S = () => app.state.settings;

  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
  const projOptions = (cur) => Object.entries(DM.PROJECTIONS).map(([k, p]) => opt(k, p.label, cur)).join('');

  // ======================= 지도 변경 =======================
  const dlgMap = $('#dlgMap');
  let selId = null;
  let draft = null;       // custom image map being edited
  let draftImg = null;

  function vectorThumb() {
    return `<svg class="thumb" viewBox="0 0 64 34"><rect width="64" height="34" fill="#fff"/><ellipse cx="32" cy="17" rx="30" ry="15.5" fill="#eef3fb" stroke="#c9d3e3"/><path d="M14 10c4-3 9-2 10 2s-3 6-6 5-7-3-4-7Zm16-2c5-2 10 0 12 3s-1 5-4 6-6 5-8 3-3-10 0-12Zm14 12c3-1 6 0 6 3s-4 3-6 1 0-4 0-4Z" fill="#c0c0c0"/></svg>`;
  }

  function renderMapList() {
    const cur = app.state.mapDef?.id;
    const items = app.allMaps().map((m) => {
      const thumb = m.kind === 'vector' ? vectorThumb() : m.kind === 'korea' ? DM.koreaThumb() : `<img src="${typeof m.src === 'function' ? m.src() : m.src}" alt="">`;
      const sub = m.kind === 'vector' ? '투영법·색상 선택' : m.kind === 'korea' ? '시도 경계 · 시군구 단위 인식' : m.builtin ? '기본 제공' : `${m.W}×${m.H} 이미지`;
      return `<button type="button" class="map-item${m.id === selId ? ' sel' : ''}${m.id === cur ? ' current' : ''}" data-id="${esc(m.id)}">${thumb}<span><div class="nm">${esc(m.name)}</div><div class="sub">${esc(sub)}</div></span></button>`;
    }).join('');
    $('#mapList').innerHTML = items + `<button type="button" class="btn" id="btnAddMap"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>이미지 지도 추가</button>
      <p class="note">세계지도 이미지(PNG/JPG/WEBP 등)를 추가하면 투영법과 위치를 자동으로 맞춥니다.</p>`;
    $('#mapList').querySelectorAll('.map-item').forEach((b) => (b.onclick = () => selectMap(b.dataset.id)));
    $('#btnAddMap').onclick = () => $('#fileMapImg').click();
  }

  async function selectMap(id) {
    selId = id;
    draft = null; draftImg = null;
    renderMapList();
    const m = app.allMaps().find((x) => x.id === id);
    if (!m) return;
    if (m.kind === 'vector') return renderVectorDetail();
    if (m.kind === 'korea') return renderKoreaDetail();
    if (m.builtin) return renderBuiltinImageDetail(m);
    draft = JSON.parse(JSON.stringify(m));
    draftImg = await DM.loadImage(m.src);
    renderImageDetail(false);
  }

  // Map preview redrawn at most once per frame (colour pickers fire many input events per second).
  // preview(false) only restyles the drawn shapes; preview(true) redraws them (projection, layers).
  function makePreview(svgSel, kind, read) {
    const def = { kind };
    let raf = 0, rebuild = true, geo = null;
    const draw = () => {
      raf = 0;
      const g = d3.select(svgSel);
      if (g.empty()) return;   // the detail pane was replaced before this frame
      const o = read();
      if (rebuild || !geo) {
        geo = DM.previewGeo(def, o);
        g.attr('viewBox', `0 0 ${geo.W} ${geo.H}`);
        DM.renderBackground(g, def, geo, o);
      } else {
        DM.recolorBackground(g, def, geo, o);
      }
      rebuild = false;
    };
    const preview = (full = true) => {
      if (full) rebuild = true;
      if (!raf) raf = requestAnimationFrame(draw);
    };
    preview.now = () => { if (raf) cancelAnimationFrame(raf); rebuild = true; draw(); };
    return preview;
  }

  function useButton(id) {
    const cur = app.state.mapDef?.id === id;
    return `<button class="btn primary" id="btnUseMap">${cur ? '적용' : '이 지도 사용'}</button>`;
  }

  function renderBuiltinImageDetail(m) {
    $('#mapDetail').innerHTML = `<h4>${esc(m.name)}</h4>
      <p class="note">처음에 받은 샘플 세계지도입니다 (Robinson 투영, 중심 경도 ${m.calib.lon0}°E, ${m.W}×${m.H}px).
      고해상도로 내려받을 때는 <b>벡터 지도</b>가 더 선명합니다.</p>
      <div class="calib-wrap"><img src="${m.src()}" style="width:100%;display:block" alt="샘플 지도"></div>
      <div class="dlg-foot">${useButton(m.id)}</div>`;
    $('#btnUseMap').onclick = () => { app.setMap(m.id); renderMapList(); dlgMap.close(); DM.toast('지도를 바꿨습니다.', 'ok'); };
  }

  function renderVectorDetail() {
    const v = { ...S().vector };
    const lonChoices = [[0, '0° (대서양 중심)'], [11, '11°E (샘플 지도와 동일)'], [150, '150°E (태평양 중심)'], [-90, '90°W (아메리카 중심)']];
    $('#mapDetail').innerHTML = `<h4>벡터 지도</h4>
      <p class="note">Natural Earth 해안선으로 그린 지도입니다. 어떤 해상도로 내려받아도 선명합니다.</p>
      <div class="field"><label>투영법</label><select id="vProj">${projOptions(v.proj)}</select></div>
      <div class="field"><label>중심 경도</label><div class="row">
        <select id="vLonSel">${lonChoices.map(([k, l]) => opt(k, l, v.lon0)).join('')}${lonChoices.some(([k]) => k === v.lon0) ? '' : opt(v.lon0, v.lon0 + '°', v.lon0)}</select>
        <input type="number" id="vLon" min="-180" max="180" step="1" value="${v.lon0}"> °</div></div>
      <div class="field"><label>색상</label><div class="row">
        육지 <input type="color" id="vLand" value="${v.land}">
        바다 <input type="color" id="vSea" value="${v.sea}">
        국경 <input type="color" id="vBorder" value="${v.border}">
        바깥 <input type="color" id="vOutside" value="${v.outside}"></div></div>
      <div class="field"><label>표시</label><div class="row">
        <label><input type="checkbox" id="vBorders"${v.borders ? ' checked' : ''}> 국경선</label>
        <label><input type="checkbox" id="vGrat"${v.graticule ? ' checked' : ''}> 경위선</label>
        <label><input type="checkbox" id="vCoast"${v.coast ? ' checked' : ''}> 해안선 강조</label></div></div>
      <div class="field"><label>프리셋</label><div class="row">
        <button class="btn small" data-preset="gray">샘플과 같은 회색</button>
        <button class="btn small" data-preset="blue">파란 바다</button>
        <button class="btn small" data-preset="mono">흑백 인쇄용</button></div></div>
      <svg id="vPreview" class="preview-svg"></svg>
      <div class="dlg-foot">${useButton('vector')}</div>`;
    const read = () => ({
      proj: $('#vProj').value, lon0: +$('#vLon').value || 0,
      land: $('#vLand').value, sea: $('#vSea').value, border: $('#vBorder').value, outside: $('#vOutside').value,
      borders: $('#vBorders').checked, graticule: $('#vGrat').checked, coast: $('#vCoast').checked ? '#8a8a8a' : '',
    });
    const preview = makePreview('#vPreview', 'vector', read);
    $('#vLonSel').onchange = () => { $('#vLon').value = $('#vLonSel').value; preview(); };
    // typing a longitude: wait until the number settles before re-projecting the whole world
    let lonTimer = 0;
    $('#vLon').addEventListener('input', () => { clearTimeout(lonTimer); lonTimer = setTimeout(preview, 200); });
    $('#vProj').addEventListener('input', () => preview());
    ['#vLand', '#vSea', '#vBorder', '#vOutside', '#vCoast'].forEach((s) => $(s).addEventListener('input', () => preview(false)));
    ['#vBorders', '#vGrat'].forEach((s) => $(s).addEventListener('input', () => preview()));
    const presets = {
      gray: { land: '#c0c0c0', sea: '#ffffff', border: '#ffffff', outside: '#ffffff' },
      blue: { land: '#e9e4d8', sea: '#cfe3f3', border: '#ffffff', outside: '#ffffff' },
      mono: { land: '#d9d9d9', sea: '#ffffff', border: '#ffffff', outside: '#ffffff' },
    };
    $('#mapDetail').querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => {
      const p = presets[b.dataset.preset];
      $('#vLand').value = p.land; $('#vSea').value = p.sea; $('#vBorder').value = p.border; $('#vOutside').value = p.outside;
      $('#vCoast').checked = b.dataset.preset === 'mono';
      preview(false);
    }));
    preview.now();
    $('#btnUseMap').onclick = () => {
      S().vector = read();
      app.saveSettings();
      app.setMap('vector');
      renderMapList(); dlgMap.close();
      DM.toast('벡터 지도를 적용했습니다.', 'ok');
    };
  }

  function renderKoreaDetail() {
    const v = { ...S().korea };
    $('#mapDetail').innerHTML = `<h4>한반도 (벡터)</h4>
      <p class="note">남북한 시도 경계가 들어 있는 한반도 지도입니다. 엑셀의 지역을 <b>시도·시군구</b> 단위(예: 경기도 화성시, 충북 음성, Gyeonggi-do)로 인식하고,
        닷을 해당 지역 위에 놓습니다. 한반도 밖 국가는 표시되지 않습니다.</p>
      <div class="field"><label>색상</label><div class="row">
        육지 <input type="color" id="kLand" value="${v.land}">
        바다 <input type="color" id="kSea" value="${v.sea}">
        주변국 <input type="color" id="kNb" value="${v.neighbor}">
        경계선 <input type="color" id="kBorder" value="${v.border}"></div></div>
      <div class="field"><label>표시</label><div class="row">
        <label><input type="checkbox" id="kProv"${v.provinces ? ' checked' : ''}> 시도 경계선</label>
        <label><input type="checkbox" id="kNat"${v.borders ? ' checked' : ''}> 국경선·휴전선</label>
        <label><input type="checkbox" id="kLabels"${v.labels ? ' checked' : ''}> 시도 이름</label>
        <label><input type="checkbox" id="kNbShow"${v.neighbors ? ' checked' : ''}> 주변국</label>
        <label><input type="checkbox" id="kCoast"${v.coast ? ' checked' : ''}> 해안선 강조</label></div></div>
      <div class="field"><label>프리셋</label><div class="row">
        <button class="btn small" data-preset="gray">샘플과 같은 회색</button>
        <button class="btn small" data-preset="blue">파란 바다</button>
        <button class="btn small" data-preset="mono">흑백 인쇄용</button></div></div>
      <svg id="kPreview" class="preview-svg korea-preview"></svg>
      <p class="note">지도 데이터: Natural Earth (퍼블릭 도메인), 시군구 위치·독도: 통계청 통계지리정보서비스 2018 (공공누리 제1유형)</p>
      <div class="dlg-foot">${useButton('korea')}</div>`;
    const read = () => ({
      land: $('#kLand').value, sea: $('#kSea').value, neighbor: $('#kNb').value, border: $('#kBorder').value,
      provinces: $('#kProv').checked, borders: $('#kNat').checked, labels: $('#kLabels').checked,
      neighbors: $('#kNbShow').checked, coast: $('#kCoast').checked ? '#8a8a8a' : '',
    });
    const preview = makePreview('#kPreview', 'korea', read);
    ['#kLand', '#kSea', '#kNb', '#kBorder', '#kCoast'].forEach((s) => $(s).addEventListener('input', () => preview(false)));
    ['#kProv', '#kNat', '#kLabels', '#kNbShow'].forEach((s) => $(s).addEventListener('input', () => preview()));
    const presets = {
      gray: { land: '#c0c0c0', sea: '#ffffff', neighbor: '#e2e2e2', border: '#ffffff' },
      blue: { land: '#e9e4d8', sea: '#cfe3f3', neighbor: '#f4f2ed', border: '#ffffff' },
      mono: { land: '#d9d9d9', sea: '#ffffff', neighbor: '#f0f0f0', border: '#ffffff' },
    };
    $('#mapDetail').querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => {
      const p = presets[b.dataset.preset];
      $('#kLand').value = p.land; $('#kSea').value = p.sea; $('#kNb').value = p.neighbor; $('#kBorder').value = p.border;
      $('#kCoast').checked = b.dataset.preset === 'mono';
      preview(false);
    }));
    preview.now();
    $('#btnUseMap').onclick = () => {
      S().korea = read();
      app.saveSettings();
      app.setMap('korea');
      renderMapList(); dlgMap.close();
      DM.toast('한반도 지도를 적용했습니다.', 'ok');
    };
  }

  function sphereWidth(proj) {
    const p = DM.PROJECTIONS[proj].make().scale(1).translate([0, 0]);
    const b = d3.geoPath(p).bounds({ type: 'Sphere' });
    return b[1][0] - b[0][0];
  }

  function renderImageDetail(isNew) {
    const c = draft.calib;
    const W = draft.W, H = draft.H;
    const sFull = W / sphereWidth(c.proj);
    $('#mapDetail').innerHTML = `<div class="field"><label>이름</label><input type="text" id="cName" value="${esc(draft.name)}"></div>
      <div class="calib-wrap"><canvas id="cCanvas"></canvas></div>
      <div class="progress" id="cProg" hidden><div></div></div>
      <p class="note" id="cNote">빨간 선(해안선)이 지도 이미지의 해안과 겹치도록 맞추세요. 파란 점선은 지구 외곽선입니다.</p>
      <div class="field"><label>투영법</label><div class="row"><select id="cProj">${projOptions(c.proj)}</select>
        <button class="btn small" id="cAuto">자동 맞춤</button></div></div>
      <div class="field"><label>중심 경도</label><div class="row"><input type="range" id="rLon" min="-180" max="180" step="0.5" value="${c.lon0}"><input type="number" id="nLon" step="0.5" value="${c.lon0}"></div></div>
      <div class="field"><label>크기</label><div class="row"><input type="range" id="rS" min="${sFull * 0.4}" max="${sFull * 2.5}" step="${sFull / 2000}" value="${c.s}"><input type="number" id="nS" step="0.1" value="${c.s.toFixed(2)}"></div></div>
      <div class="field"><label>가로 위치</label><div class="row"><input type="range" id="rX" min="${-W * 0.5}" max="${W * 1.5}" step="0.5" value="${c.cx}"><input type="number" id="nX" step="0.5" value="${c.cx.toFixed(1)}"></div></div>
      <div class="field"><label>세로 위치</label><div class="row"><input type="range" id="rY" min="${-H * 0.5}" max="${H * 1.5}" step="0.5" value="${c.cy}"><input type="number" id="nY" step="0.5" value="${c.cy.toFixed(1)}"></div></div>
      <div class="field"><label>세로 비율</label><div class="row"><input type="range" id="rA" min="0.6" max="1.4" step="0.001" value="${c.aspect || 1}"><input type="number" id="nA" step="0.001" value="${c.aspect || 1}"></div></div>
      <div class="dlg-foot">${isNew ? '' : '<button class="btn danger" id="cDel">삭제</button><span class="spacer"></span>'}
        <button class="btn primary" id="cSave">저장하고 사용</button></div>`;
    const cv = $('#cCanvas');
    const cw = Math.min(1600, W);
    cv.width = cw; cv.height = Math.round(H * cw / W);
    const draw = () => DM.drawCalibPreview(cv, draftImg, draft.calib);
    const bind = (r, n, key, fmt) => {
      const set = (v) => { draft.calib[key] = v; $('#' + r).value = v; $('#' + n).value = fmt ? fmt(v) : v; draw(); };
      $('#' + r).oninput = () => set(+$('#' + r).value);
      $('#' + n).onchange = () => set(+$('#' + n).value);
      return set;
    };
    const sets = {
      lon0: bind('rLon', 'nLon', 'lon0'),
      s: bind('rS', 'nS', 's', (v) => v.toFixed(2)),
      cx: bind('rX', 'nX', 'cx', (v) => v.toFixed(1)),
      cy: bind('rY', 'nY', 'cy', (v) => v.toFixed(1)),
      aspect: bind('rA', 'nA', 'aspect', (v) => v.toFixed(3)),
    };
    $('#cProj').onchange = () => {
      draft.calib.proj = $('#cProj').value;
      renderImageDetail(isNew);
    };
    $('#cName').oninput = () => { draft.name = $('#cName').value; };
    $('#cAuto').onclick = () => runAutoFit(isNew, false);
    if ($('#cDel')) $('#cDel').onclick = async () => {
      if (!confirm(`'${draft.name}' 지도를 삭제할까요?`)) return;
      await DM.mapStore.remove(draft.id);
      app.state.customMaps = app.state.customMaps.filter((m) => m.id !== draft.id);
      if (app.state.mapDef?.id === draft.id) app.setMap('sample');
      selId = 'sample'; renderMapList(); selectMap('sample');
    };
    $('#cSave').onclick = async () => {
      draft.name = $('#cName').value.trim() || '내 지도';
      const ok = await DM.mapStore.put(draft);
      if (!ok) { DM.toast('지도를 저장하지 못했습니다 (용량 초과일 수 있습니다).', 'error'); return; }
      const i = app.state.customMaps.findIndex((m) => m.id === draft.id);
      if (i >= 0) app.state.customMaps[i] = draft; else app.state.customMaps.push(draft);
      app.setMap(draft.id);
      selId = draft.id; renderMapList(); dlgMap.close();
      DM.toast('지도를 저장하고 적용했습니다.', 'ok');
    };
    draw();
    void sets;
  }

  async function runAutoFit(isNew, allProjections) {
    const prog = $('#cProg'), bar = prog.firstElementChild;
    prog.hidden = false; bar.style.width = '0%';
    $('#cAuto').disabled = true; $('#cSave').disabled = true;
    $('#cNote').textContent = '해안선을 맞추는 중입니다…';
    try {
      const only = allProjections ? null : $('#cProj').value;
      const res = await DM.autoFit(draftImg, (p) => { bar.style.width = Math.round(p * 100) + '%'; }, only);
      if (allProjections) {
        draft.calib = res.calib;
      } else {
        draft.calib = { ...res.calib, proj: only };
      }
      renderImageDetail(isNew);
      const quality = res.error < 1.5 ? '매우 잘 맞음' : res.error < 3 ? '잘 맞음' : res.error < 5 ? '대체로 맞음 — 확인 필요' : '잘 맞지 않음 — 투영법을 바꾸거나 직접 조정하세요';
      $('#cNote').textContent = `자동 맞춤 결과: ${DM.PROJECTIONS[draft.calib.proj].label}, 중심 경도 ${draft.calib.lon0}° · ${quality} (평균 오차 ${res.error.toFixed(1)}px)`;
    } catch (e) {
      console.error(e);
      $('#cNote').textContent = '자동 맞춤에 실패했습니다. 직접 조정하세요.';
      prog.hidden = true;
    } finally {
      if ($('#cAuto')) $('#cAuto').disabled = false;
      if ($('#cSave')) $('#cSave').disabled = false;
    }
  }

  $('#fileMapImg').onchange = async () => {
    const f = $('#fileMapImg').files[0];
    $('#fileMapImg').value = '';
    if (!f) return;
    try {
      const src = await DM.readFileAs(f, 'dataURL');
      const img = await DM.loadImage(src);
      const W = img.naturalWidth, H = img.naturalHeight;
      draft = {
        id: 'img-' + Date.now(), kind: 'image', name: f.name.replace(/\.[^.]+$/, ''), src, W, H,
        calib: { proj: 'robinson', lon0: 0, s: W / sphereWidth('robinson'), cx: W / 2, cy: H / 2, aspect: 1 },
      };
      draftImg = img;
      selId = null; renderMapList();
      renderImageDetail(true);
      await runAutoFit(true, true);
    } catch (e) {
      DM.toast(e.message, 'error');
    }
  };

  function openMap() {
    selId = app.state.mapDef?.id || 'sample';
    renderMapList();
    selectMap(selId);
    dlgMap.showModal();
  }
  $('#btnMap').onclick = openMap;

  // ======================= 설정 =======================
  const dlgSettings = $('#dlgSettings');
  function renderSettings() {
    const s = S();
    const ds = app.diseases();
    $('#settingsBody').innerHTML = `
      <div class="field"><label>닷 크기</label><div class="row"><input type="range" id="sDot" min="0.4" max="2.5" step="0.05" value="${s.dotScale}"><span id="sDotV">${Math.round(s.dotScale * 100)}%</span></div></div>
      <div class="field"><label>연도 기준</label><select id="sBasis">${opt('start', '시작 연도 (예: 1999~2003 → 1999)', s.yearBasis)}${opt('end', '마지막 연도 (예: 1999~2003 → 2003)', s.yearBasis)}</select></div>
      <div class="field"><label>색 농도 구분</label><div class="row">연하게 &lt; <input type="number" id="sT1" value="${s.t1}" step="1"> ≤ 중간 &lt; <input type="number" id="sT2" value="${s.t2}" step="1"> ≤ 진하게</div></div>
      <div class="field"><label>닷 합치기</label><label><input type="checkbox" id="sMerge"${s.merge ? ' checked' : ''}> 같은 질병·같은 지역은 닷 하나로 표시 (가장 이른 연도 색)</label></div>

      <div class="section-title">범례</div>
      <div class="field"><label>범례 표시</label><label><input type="checkbox" id="sLegend"${s.legend ? ' checked' : ''}> 지도에 범례 표시 (다운로드 이미지에도 포함)</label></div>
      <div class="field"><label>범례 크기</label><div class="row"><input type="range" id="sLegScale" min="0.5" max="2.5" step="0.05" value="${s.legendScale}"><span id="sLegV">${Math.round(s.legendScale * 100)}%</span></div></div>
      <div class="field"><label>범례 제목</label><input type="text" id="sLegTitle" value="${esc(s.legendTitle)}" placeholder="비워두면 제목 없음"></div>
      <div class="field"><label>시기 이름</label><div class="row">
        <input type="text" id="sE0" value="${esc(s.eraLabels[0])}" style="width:120px">
        <input type="text" id="sE1" value="${esc(s.eraLabels[1])}" style="width:120px">
        <input type="text" id="sE2" value="${esc(s.eraLabels[2])}" style="width:120px"></div></div>

      <div class="section-title">질병 색상</div>
      ${ds.length ? `<div class="colors">${ds.map((d, i) => {
        const c = app.colorOf(d);
        return `<input type="color" data-dz="${i}" value="${c}"><span>${esc(d)}</span><span class="shades">${[0, 1, 2].map((e) => `<span style="background:${DM.shade(c, e)}"></span>`).join('')}</span>`;
      }).join('')}</div>
      <div class="dlg-foot" style="justify-content:flex-start"><button class="btn small" id="sRainbow">무지개 색으로 되돌리기</button></div>` : '<p class="note">엑셀을 업로드하면 질병별 색상을 바꿀 수 있습니다.</p>'}

      <div class="section-title">위치 / 데이터</div>
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn small" id="sMatch">지역 매칭 확인</button>
        <button class="btn small" id="sTemplate">엑셀 템플릿 다운로드</button>
        <button class="btn small" id="sResetPins">닷 위치 모두 자동으로</button>
        <button class="btn small danger" id="sClear">불러온 데이터 지우기</button>
      </div>`;
    // The setting value updates immediately; the map redraws at most once per frame.
    const redraw = app.perFrame(() => { app.saveSettings(); app.refresh(); });
    const redrawLegend = app.perFrame(() => { app.saveSettings(); app.renderLegend(); });
    const live = (fn, draw = redraw) => () => { fn(); draw(); };
    $('#sDot').oninput = live(() => { s.dotScale = +$('#sDot').value; $('#sDotV').textContent = Math.round(s.dotScale * 100) + '%'; });
    $('#sBasis').onchange = live(() => { s.yearBasis = $('#sBasis').value; });
    $('#sT1').onchange = live(() => { s.t1 = +$('#sT1').value || 1990; });
    $('#sT2').onchange = live(() => { s.t2 = +$('#sT2').value || 2010; });
    $('#sMerge').onchange = live(() => { s.merge = $('#sMerge').checked; });
    $('#sLegend').onchange = live(() => { s.legend = $('#sLegend').checked; }, redrawLegend);
    $('#sLegScale').oninput = live(() => { s.legendScale = +$('#sLegScale').value; $('#sLegV').textContent = Math.round(s.legendScale * 100) + '%'; }, redrawLegend);
    $('#sLegTitle').oninput = live(() => { s.legendTitle = $('#sLegTitle').value; }, redrawLegend);
    ['sE0', 'sE1', 'sE2'].forEach((id, i) => { $('#' + id).oninput = live(() => { s.eraLabels[i] = $('#' + id).value; }, redrawLegend); });
    // Disease colours: only restyle dots and legend swatches (no matching or layout).
    const recolor = app.perFrame(() => { app.saveSettings(); app.recolorDots(); });
    $('#settingsBody').querySelectorAll('input[data-dz]').forEach((el) => {
      const shades = el.nextElementSibling.nextElementSibling.children;
      el.oninput = () => {
        s.colors[ds[+el.dataset.dz]] = el.value;
        for (let e = 0; e < 3; e++) shades[e].style.background = DM.shade(el.value, e);
        recolor();
      };
    });
    if ($('#sRainbow')) $('#sRainbow').onclick = () => { s.colors = {}; app.saveSettings(); app.recolorDots(); renderSettings(); };
    $('#sMatch').onclick = () => { dlgSettings.close(); openMatch(); };
    $('#sTemplate').onclick = () => DM.downloadTemplate();
    $('#sResetPins').onclick = () => {
      if (!confirm('수동으로 옮긴 닷 위치를 모두 지우고 자동 배치로 되돌릴까요?')) return;
      app.state.pins = {}; app.state.settings[app.legendKey()] = null;
      app.savePins(); app.saveSettings(); app.refresh();
      DM.toast('모든 닷을 자동 위치로 되돌렸습니다.', 'ok');
    };
    $('#sClear').onclick = () => {
      if (!confirm('불러온 엑셀 데이터를 화면에서 지울까요? (닷 위치 수정 내용은 유지됩니다)')) return;
      app.state.data = null; DM.store.del('lastData');
      app.setEditMode(false); app.refresh(); dlgSettings.close();
    };
  }
  $('#btnSettings').onclick = () => { renderSettings(); dlgSettings.showModal(); };

  // ======================= 다운로드 =======================
  const dlgExport = $('#dlgExport');
  let previewUrl = null;
  function renderExport() {
    const st = app.state;
    const prev = DM.store.get('export', { format: 'png', scale: 2, legend: true });
    const W = st.geo.W, H = st.geo.H;
    const isImage = st.mapDef.kind === 'image';
    $('#exportBody').innerHTML = `
      <img id="exPrev" class="preview-svg" alt="미리보기">
      <div class="field"><label>파일 형식</label><div class="row">
        <label><input type="radio" name="exFmt" value="png"${prev.format === 'png' ? ' checked' : ''}> PNG</label>
        <label><input type="radio" name="exFmt" value="jpg"${prev.format === 'jpg' ? ' checked' : ''}> JPG</label>
        <label><input type="radio" name="exFmt" value="svg"${prev.format === 'svg' ? ' checked' : ''}> SVG (벡터)</label></div></div>
      <div class="field" id="exScaleRow"><label>해상도</label><div class="row"><select id="exScale">
        ${[1, 2, 3, 4].map((k) => opt(k, `${k}배 — ${Math.round(W * k)} × ${Math.round(H * k)} px`, prev.scale)).join('')}</select></div></div>
      <div class="field"><label>범례</label><label><input type="checkbox" id="exLegend"${prev.legend ? ' checked' : ''}${st.settings.legend ? '' : ' disabled'}> 범례 포함${st.settings.legend ? '' : ' (설정에서 범례가 꺼져 있음)'}</label></div>
      ${st.hidden.size ? `<p class="note">범례에서 숨긴 질병 ${st.hidden.size}개는 이미지에 포함되지 않습니다.</p>` : ''}
      ${isImage ? '<p class="note">이미지 지도는 원본보다 크게 저장하면 배경이 흐려질 수 있습니다. 논문용 고해상도 그림은 <b>지도 변경 → 벡터 지도</b>를 추천합니다.</p>' : ''}
      <div class="dlg-foot"><button class="btn primary" id="exGo"><svg viewBox="0 0 24 24"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>다운로드</button></div>`;
    const read = () => ({
      format: $('#exportBody').querySelector('input[name=exFmt]:checked').value,
      scale: +$('#exScale').value,
      legend: $('#exLegend').checked,
    });
    const updatePrev = () => {
      const o = read();
      $('#exScaleRow').style.display = o.format === 'svg' ? 'none' : '';
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(new Blob([app.exportSVG({ legend: o.legend })], { type: 'image/svg+xml' }));
      $('#exPrev').src = previewUrl;
    };
    $('#exportBody').querySelectorAll('input,select').forEach((el) => el.addEventListener('change', updatePrev));
    updatePrev();
    $('#exGo').onclick = async () => {
      const o = read();
      DM.store.set('export', o);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const base = `disease-map${app.family() === 'korea' ? '_korea' : ''}_${stamp}`;
      $('#exGo').disabled = true;
      try {
        let saved;
        if (o.format === 'svg') {
          const make = () => new Blob([app.exportSVG({ legend: o.legend })], { type: 'image/svg+xml' });
          saved = await DM.saveBlob(make, base + '.svg', 'SVG 이미지', 'image/svg+xml', 'svg');
        } else {
          const mime = o.format === 'jpg' ? 'image/jpeg' : 'image/png';
          saved = await DM.saveBlob(() => app.exportRaster(o), `${base}.${o.format}`, o.format.toUpperCase() + ' 이미지', mime, o.format);
        }
        if (saved) { dlgExport.close(); DM.toast(`저장했습니다: ${saved}`, 'ok'); }
      } catch (e) {
        console.error(e);
        DM.toast('이미지를 만들지 못했습니다: ' + e.message, 'error', 6000);
      } finally {
        if ($('#exGo')) $('#exGo').disabled = false;
      }
    };
  }
  $('#btnDownload').onclick = () => {
    if (!app.state.data) DM.toast('엑셀을 업로드하지 않아 닷 없이 지도만 저장됩니다.');
    renderExport();
    dlgExport.showModal();
  };

  // ======================= 지역 매칭 =======================
  const dlgMatch = $('#dlgMatch');
  function openMatch() {
    const st = app.state;
    if (!st.data) { DM.toast('먼저 엑셀 파일을 업로드하세요.'); return; }
    $('#placeNames').innerHTML = DM.allPlaceNames().map((n) => `<option value="${esc(n)}">`).join('');
    const tokens = new Map();
    for (const d of st.dots) {
      const k = DM.normName(d.token);
      if (!tokens.has(k)) tokens.set(k, { token: d.token, n: 0, place: d.place, offmap: false });
      tokens.get(k).n++;
      if (d.offmap) tokens.get(k).offmap = true;
    }
    // unresolved first, then auto-corrected (worth a check), then the rest
    const rank = (p) => (!p ? 0 : p.how === 'exact' ? 3 : p.how === 'manual' ? 2 : 1);
    const rows = [...tokens.entries()].sort((a, b) => rank(a[1].place) - rank(b[1].place) || a[1].token.localeCompare(b[1].token));
    const tag = (r) => {
      const p = r.place;
      const t = !p ? '<span class="tag bad">미확인</span>'
        : p.how === 'manual' ? '<span class="tag man">수동 지정</span>'
          : p.how === 'exact' ? '<span class="tag ok">일치</span>'
            : p.how === 'ambiguous' ? '<span class="tag fix">같은 이름 여러 곳</span>'
              : '<span class="tag fix">자동 보정</span>';
      return t + (r.offmap ? ' <span class="tag">지도 밖</span>' : '');
    };
    const korea = app.family() === 'korea';
    $('#matchBody').innerHTML = `<p class="note">엑셀의 ${korea ? '지역(시도·시군구)' : 'Country'} 값이 어느 지역으로 인식됐는지 보여줍니다. 잘못 인식된 경우 오른쪽 칸에 지역 이름을 입력하세요(목록에서 선택${korea ? ', 예: 경기도 화성시' : ''}).
      목록에 없는 지역은 <b>수정 모드</b>에서 지도 왼쪽 위의 빨간 점선 닷을 직접 끌어다 놓으면 됩니다.${korea ? ' <b>지도 밖</b> 표시는 한반도 지도에 보이지 않는 지역입니다(세계지도에서는 표시됨).' : ''}</p>
      <table class="match-table"><thead><tr><th>엑셀 지역명</th><th>닷</th><th>인식 결과</th><th style="width:38%">지역 지정</th></tr></thead><tbody>
      ${rows.map(([k, r]) => `<tr><td>${esc(r.token)}</td><td>${r.n}</td><td>${r.place ? esc(r.place.name) : '-'} ${tag(r)}</td>
        <td><input list="placeNames" data-k="${esc(k)}" value="${esc(st.aliases[k] || '')}" placeholder="${r.place ? '자동: ' + esc(r.place.name) : '지역 이름 입력'}"></td></tr>`).join('')}
      </tbody></table>
      <div class="dlg-foot"><button class="btn primary" id="mDone">완료</button></div>`;
    $('#matchBody').querySelectorAll('input[data-k]').forEach((el) => {
      el.onchange = () => {
        const v = el.value.trim();
        if (!v) delete st.aliases[el.dataset.k];
        else if (DM.placeByName(v)) st.aliases[el.dataset.k] = DM.placeByName(v).name;
        else { DM.toast(`'${v}' 지역을 찾을 수 없습니다. 목록에서 선택하세요.`, 'error'); return; }
        app.saveAliases(); app.refresh(); openMatchKeepScroll();
      };
    });
    $('#mDone').onclick = () => dlgMatch.close();
    if (!dlgMatch.open) dlgMatch.showModal();
  }
  function openMatchKeepScroll() {
    const body = $('#matchBody');
    const top = body.scrollTop;
    openMatch();
    body.scrollTop = top;
  }

  // ======================= 시작 화면 =======================
  const dlgStart = $('#dlgStart');
  let worldThumb = null;
  function worldThumbSvg() {
    if (!worldThumb) {
      const p = d3.geoRobinson().rotate([-11, 0]).fitExtent([[4, 4], [196, 98]], { type: 'Sphere' });
      const path = d3.geoPath(p);
      worldThumb = `<svg viewBox="0 0 200 102" preserveAspectRatio="xMidYMid meet"><path d="${path({ type: 'Sphere' })}" fill="#fff" stroke="#c9d3e3"/><path d="${path(DM.world().land110)}" fill="#b9bec6"/></svg>`;
    }
    return worldThumb;
  }
  function renderStart() {
    const korea = app.family() === 'korea';
    dlgStart.querySelectorAll('.choice').forEach((b) => b.classList.toggle('sel', b.dataset.family === app.family()));
    $('#stColPlace').textContent = korea ? 'Region (지역)' : 'Country';
    $('#stColPlaceKo').textContent = korea ? '시도·시군구' : '지역(국가)';
    $('#stHint').innerHTML = korea
      ? '지역은 <b>경기도 화성시</b>, <b>충북 음성</b>, <b>Gyeonggi-do</b>처럼 적거나 <b>시도</b>·<b>시군구</b> 열을 따로 두어도 됩니다. 대한민국·북한처럼 나라 이름만 적으면 나라 가운데에 표시합니다.'
      : '지역은 국가 이름으로 적습니다. 한글 국가명과 흔한 오타도 자동으로 인식합니다.';
    $('#btnTemplateText').textContent = `엑셀 템플릿 (${korea ? '한반도' : '세계지도'})`;
    const d = app.state.data;
    const c = $('#btnContinue');
    c.hidden = !d;
    if (d) c.textContent = `이전 파일로 계속 — ${d.fileName} (${d.records.length}건)`;
  }
  function chooseFamily(fam) {
    if (fam !== app.family()) {
      if (fam === 'korea') app.setMap('korea');
      else {
        const id = S().worldMapId;
        app.setMap(app.allMaps().some((m) => m.id === id && DM.mapRegion(m) === 'world') ? id : 'sample');
      }
    }
    renderStart();
  }
  function openStart() {
    $('#thWorld').innerHTML = worldThumbSvg();
    $('#thKorea').innerHTML = DM.koreaThumb();
    renderStart();
    if (!dlgStart.open) dlgStart.showModal();
  }
  dlgStart.querySelectorAll('.choice').forEach((b) => (b.onclick = () => chooseFamily(b.dataset.family)));
  $('#btnStartUpload').onclick = () => app.openFilePicker();
  $('#btnContinue').onclick = () => dlgStart.close();
  $('#btnMapOnly').onclick = () => dlgStart.close();
  $('#brand').onclick = openStart;
  const startDrop = $('#startDrop');
  dlgStart.addEventListener('dragover', (e) => { e.preventDefault(); startDrop.classList.add('over'); });
  dlgStart.addEventListener('dragleave', (e) => { if (!dlgStart.contains(e.relatedTarget)) startDrop.classList.remove('over'); });
  dlgStart.addEventListener('drop', () => startDrop.classList.remove('over'));

  DM.dialogs = { openMatch, openMap, openStart };
  openStart();
})();
