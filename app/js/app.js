window.DM = window.DM || {};

(function () {
  const { $, store } = DM;

  const DEFAULT_SETTINGS = {
    dotScale: 1,
    yearBasis: 'start',          // 'start' | 'end'
    t1: 1990, t2: 2010,          // < t1 light, < t2 medium, otherwise dark
    merge: false,                // one dot per disease + place
    legend: true,
    legendScale: 1,
    legendPos: null,             // world maps: [fx, fy] fraction of map size; null = bottom-left
    legendPosKorea: null,        // same for the Korean map
    legendTitle: 'WOAH listed diseases',
    eraLabels: ['1960s–1980s', '1990s–2000s', '2010s–2020s'],
    colors: {},                  // disease -> base colour
    mapId: 'sample',
    worldMapId: 'sample',        // last world map used (start screen "세계지도")
    vector: { ...DM.DEFAULT_VECTOR },
    korea: { ...DM.DEFAULT_KOREA },
  };

  const state = {
    settings: { ...DEFAULT_SETTINGS, ...store.get('settings', {}) },
    pins: {},                    // pins of the current map family (world / korea), set by setMap
    aliases: store.get('aliases', {}),
    hidden: new Set(store.get('hidden', [])),
    data: store.get('lastData', null),
    customMaps: [],
    mapDef: null, geo: null, field: null,
    dots: [], positions: new Map(),
    editMode: false,
    undo: [],
    selectedKey: null,
  };
  state.settings.vector = { ...DM.DEFAULT_VECTOR, ...state.settings.vector };
  state.settings.korea = { ...DM.DEFAULT_KOREA, ...state.settings.korea };

  // World maps and the Korean map keep their own dot positions and legend position.
  const family = () => DM.mapRegion(state.mapDef);
  const pinsKey = () => (family() === 'korea' ? 'pinsKorea' : 'pins');
  const legendKey = () => (family() === 'korea' ? 'legendPosKorea' : 'legendPos');
  const mapOpts = (def) => (def.kind === 'korea' ? state.settings.korea : state.settings.vector);

  const svg = d3.select('#map');
  const viewport = d3.select('#viewport');
  const gBg = d3.select('#bg');
  const gDots = d3.select('#dots');
  const gLegend = d3.select('#legend');

  // ---------- persistence ----------
  const saveSettings = () => store.set('settings', state.settings);
  const savePins = () => store.set(pinsKey(), state.pins);
  const saveAliases = () => store.set('aliases', state.aliases);
  const saveHidden = () => store.set('hidden', [...state.hidden]);

  // ---------- data helpers ----------
  const diseases = () => {
    const seen = [];
    for (const r of state.data?.records || []) if (!seen.includes(r.disease)) seen.push(r.disease);
    return seen;
  };
  const colorOf = (disease) => {
    if (state.settings.colors[disease]) return state.settings.colors[disease];
    const i = diseases().indexOf(disease);
    const pal = [...DM.RAINBOW, ...DM.EXTRA_COLORS];
    return pal[(i < 0 ? 0 : i) % pal.length];
  };
  const basisYear = (y) => (state.settings.yearBasis === 'end' ? (y.end ?? y.start) : y.start);
  const eraOfValue = (v) => (v == null ? null : v < state.settings.t1 ? 0 : v < state.settings.t2 ? 1 : 2);
  const eraLabel = (era) => (era == null ? '연도 미상' : ['연하게 · ', '중간 · ', '진하게 · '][era] + state.settings.eraLabels[era]);
  const dotRadius = () => (state.geo ? state.geo.W * 0.0042 * state.settings.dotScale : 8);

  // Build dot list from records (one dot per record per place; or merged per disease+place).
  function buildDots() {
    const recs = state.data?.records || [];
    const raw = [];
    const dup = new Map();
    const resolved = new Map();   // the same place name usually appears in many rows
    const resolve = (token) => {
      if (!resolved.has(token)) resolved.set(token, DM.resolvePlace(token, state.aliases));
      return resolved.get(token);
    };
    for (const rec of recs) {
      const tokens = DM.splitPlaces(rec.country, state.aliases);
      for (const token of tokens.length ? tokens : [rec.country]) {
        raw.push({ rec, token, place: resolve(token) });
      }
    }
    const dots = [];
    if (state.settings.merge) {
      const groups = new Map();
      for (const it of raw) {
        const pk = it.place ? it.place.name : '?' + DM.normName(it.token);
        const key = `M|${it.rec.disease}|${pk}`;
        if (!groups.has(key)) groups.set(key, { key, disease: it.rec.disease, place: it.place, token: it.token, recs: [] });
        groups.get(key).recs.push(it.rec);
      }
      for (const g of groups.values()) {
        const vals = g.recs.map((r) => basisYear(r.year)).filter((v) => v != null);
        const v = vals.length ? (state.settings.yearBasis === 'end' ? Math.max(...vals) : Math.min(...vals)) : null;
        dots.push({ ...g, era: eraOfValue(v) });
      }
    } else {
      for (const it of raw) {
        const base = `${it.rec.disease}|${DM.normName(it.token)}|${it.rec.yearRaw}|${it.rec.species}`;
        const n = (dup.get(base) || 0) + 1;
        dup.set(base, n);
        dots.push({
          key: n > 1 ? `${base}#${n}` : base,
          disease: it.rec.disease, place: it.place, token: it.token, recs: [it.rec],
          era: eraOfValue(basisYear(it.rec.year)),
        });
      }
    }
    const W = state.geo?.W || 0, H = state.geo?.H || 0;
    for (const d of dots) {
      d.cluster = d.place ? d.place.name : '?' + DM.normName(d.token);
      // places outside the map frame (e.g. Spain on the Korean map) are not drawn
      const a = d.place && state.geo ? state.geo.project([d.place.lon, d.place.lat]) : null;
      const inside = !!a && a[0] >= -W * 0.01 && a[0] <= W * 1.01 && a[1] >= -H * 0.01 && a[1] <= H * 1.01;
      d.anchor = inside ? a : null;
      d.offmap = !!d.place && !inside;
      d.landlocked = !!(d.place && d.place.landlocked);
      d.pin = pinToXY(state.pins[d.key]);
      d.color = DM.shade(colorOf(d.disease), d.era ?? 1);
    }
    state.dots = dots;
  }

  function pinToXY(pin) {
    if (!pin || !state.geo) return null;
    if (pin.ll) return state.geo.project(pin.ll);
    if (pin.f) return [pin.f[0] * state.geo.W, pin.f[1] * state.geo.H];
    return null;
  }
  function setPin(key, xy) {
    const ll = state.geo.invert(xy);
    state.pins[key] = ll ? { ll: [+ll[0].toFixed(4), +ll[1].toFixed(4)] } : { f: [xy[0] / state.geo.W, xy[1] / state.geo.H] };
  }

  function relayout() {
    if (!state.geo) return;
    state.positions = DM.layoutDots(state.dots, state.geo, state.field, dotRadius(), { sea: family() !== 'korea' });
  }

  // ---------- rendering ----------
  const isShown = (d) => !state.hidden.has(d.disease) && (!d.offmap || !!d.pin);
  function renderDots() {
    const r = dotRadius();
    const visible = state.dots.filter(isShown);
    const sel = gDots.selectAll('circle.dot').data(visible, (d) => d.key);
    sel.exit().remove();
    const all = sel.enter().append('circle').attr('class', 'dot').merge(sel);
    all
      .attr('cx', (d) => state.positions.get(d.key)?.[0] ?? 0)
      .attr('cy', (d) => state.positions.get(d.key)?.[1] ?? 0)
      .attr('r', r)
      .attr('fill', (d) => d.color)
      .attr('stroke', (d) => (!d.anchor && !d.pin ? '#d92d20' : DM.strokeFor(d.color)))
      .attr('stroke-width', (d) => (!d.anchor && !d.pin ? r * 0.3 : r * 0.16))
      .attr('stroke-dasharray', (d) => (d.era == null || (!d.anchor && !d.pin) ? `${r * 0.45} ${r * 0.3}` : null))
      .classed('pinned', (d) => !!d.pin)
      .classed('selected', (d) => d.key === state.selectedKey)
      .on('click', onDotClick)
      .on('contextmenu', onDotContext)
      .call(dotDrag);
    // draw in disease order so colours stack predictably
    const order = diseases();
    all.sort((a, b) => order.indexOf(a.disease) - order.indexOf(b.disease));
  }

  // Legend drawn in map units so it exports exactly as seen.
  function renderLegend(g, forExport = false) {
    g.selectAll('*').remove();
    g.attr('transform', null);
    if (!state.geo || !state.data || !state.settings.legend) return null;
    const list = diseases().filter((d) => !forExport || !state.hidden.has(d));
    if (!list.length) return null;
    const fs = state.geo.W * 0.0085 * state.settings.legendScale;
    const r = fs * 0.42, gap = fs * 0.3, pad = fs * 0.75, rowH = fs * 1.5;
    const font = 'Segoe UI, Malgun Gothic, Arial, sans-serif';
    const bg = g.append('rect').attr('rx', fs * 0.35).attr('fill', '#ffffff').attr('fill-opacity', 0.92)
      .attr('stroke', '#c9ced6').attr('stroke-width', fs * 0.06);
    let y = pad;
    const title = state.settings.legendTitle.trim();
    if (title) {
      g.append('text').text(title).attr('x', pad).attr('y', y + fs * 0.9)
        .attr('font-family', font).attr('font-size', fs * 1.02).attr('font-weight', 700).attr('fill', '#1d2433');
      y += fs * 1.6;
    }
    for (const dz of list) {
      const row = g.append('g').attr('class', 'row').attr('transform', `translate(0,${y})`)
        .attr('opacity', state.hidden.has(dz) ? 0.3 : 1);
      row.append('rect').attr('x', pad * 0.5).attr('y', 0).attr('width', 10).attr('height', rowH).attr('fill', 'transparent').attr('class', 'hit');
      const base = colorOf(dz);
      [0, 1, 2].forEach((era) => {
        const c = DM.shade(base, era);
        row.append('circle').attr('class', 'sw').attr('cx', pad + r + era * (2 * r + gap)).attr('cy', rowH / 2).attr('r', r)
          .attr('fill', c).attr('stroke', DM.strokeFor(c)).attr('stroke-width', r * 0.16);
      });
      row.append('text').text(dz).attr('x', pad + 3 * (2 * r + gap) + gap).attr('y', rowH / 2 + fs * 0.35)
        .attr('font-family', font).attr('font-size', fs).attr('fill', '#1d2433');
      row.datum(dz).on('click', (e) => {
        if (state.editMode) return;
        e.stopPropagation();
        if (state.hidden.has(dz)) state.hidden.delete(dz); else state.hidden.add(dz);
        saveHidden(); renderDots(); renderLegend(gLegend); updateStatus();
      });
      y += rowH;
    }
    // shade key
    y += fs * 0.35;
    g.append('line').attr('x1', pad).attr('x2', pad).attr('y1', y).attr('y2', y).attr('stroke', '#d0d5dd').attr('stroke-width', fs * 0.05).attr('class', 'sep');
    y += fs * 0.45;
    const key = g.append('g').attr('transform', `translate(0,${y})`);
    let x = pad;
    const greys = ['#c9c9c9', '#8a8a8a', '#3d3d3d'];
    state.settings.eraLabels.forEach((label, i) => {
      key.append('circle').attr('cx', x + r).attr('cy', rowH / 2).attr('r', r).attr('fill', greys[i])
        .attr('stroke', DM.strokeFor(greys[i])).attr('stroke-width', r * 0.16);
      const t = key.append('text').text(label).attr('x', x + 2 * r + gap).attr('y', rowH / 2 + fs * 0.3)
        .attr('font-family', font).attr('font-size', fs * 0.82).attr('fill', '#475467');
      x += 2 * r + gap + t.node().getComputedTextLength() + fs * 0.9;
    });
    y += rowH;
    // size background to content
    let w = x - fs * 0.9 + pad;
    g.selectAll('text').each(function () {
      const bb = this.getBBox();
      const parentY = 0;
      w = Math.max(w, bb.x + bb.width + pad + parentY);
    });
    const h = y + pad * 0.6;
    bg.attr('width', w).attr('height', h);
    g.selectAll('rect.hit').attr('width', w - pad);
    g.select('line.sep').attr('x2', w - pad);
    // position
    const W = state.geo.W, H = state.geo.H;
    let pos = state.settings[legendKey()];
    let px = pos ? pos[0] * W : W * 0.012;
    let py = pos ? pos[1] * H : H - h - H * 0.02;
    px = DM.clamp(px, 0, Math.max(0, W - w)); py = DM.clamp(py, 0, Math.max(0, H - h));
    g.attr('transform', `translate(${px},${py})`);
    return { x: px, y: py, w, h };
  }

  function updateStatus() {
    const el = $('#status');
    if (!state.data) {
      el.innerHTML = `<span>엑셀 파일이 없습니다</span><span>지도: <b>${DM.esc(state.mapDef?.name || '')}</b></span>`;
      return;
    }
    const unresolved = new Set(state.dots.filter((d) => !d.place).map((d) => d.token));
    const unplaced = state.dots.filter((d) => !d.place && !d.pin).length;
    const hidden = state.dots.filter((d) => state.hidden.has(d.disease)).length;
    const pinned = state.dots.filter((d) => d.pin).length;
    const offmap = state.dots.filter((d) => d.offmap && !d.pin && !state.hidden.has(d.disease));
    const offNames = [...new Set(offmap.map((d) => d.place.name))];
    el.innerHTML = [
      `<span>파일: <b>${DM.esc(state.data.fileName)}</b></span>`,
      `<span>기록 <b>${state.data.records.length}</b>건 · 닷 <b>${state.dots.length}</b>개${hidden ? ` (숨김 ${hidden})` : ''}${pinned ? ` · 수동 위치 ${pinned}` : ''}</span>`,
      offmap.length ? `<span title="${DM.esc(offNames.join(', '))}">지도 밖 ${offmap.length}개 (${DM.esc(offNames.slice(0, 3).join(', '))}${offNames.length > 3 ? ' 등' : ''})</span>` : '',
      unresolved.size ? `<button class="warn" id="stWarn">위치 미확인 ${unresolved.size}곳 (${unplaced}개 닷) — 확인</button>` : '',
      `<button class="link" id="stMatch">지역 매칭 확인</button>`,
      `<span>지도: <b>${DM.esc(state.mapDef?.name || '')}</b></span>`,
    ].filter(Boolean).join('');
    $('#stMatch').onclick = () => DM.dialogs.openMatch();
    if ($('#stWarn')) $('#stWarn').onclick = () => DM.dialogs.openMatch();
  }

  function refresh({ layout = true } = {}) {
    buildDots();
    if (layout) relayout();
    renderDots();
    renderLegend(gLegend);
    updateStatus();
  }

  // Disease colour changed: restyle the drawn dots and legend swatches only (no matching or layout).
  function recolorDots() {
    for (const d of state.dots) d.color = DM.shade(colorOf(d.disease), d.era ?? 1);
    gDots.selectAll('circle.dot')
      .attr('fill', (d) => d.color)
      .attr('stroke', (d) => (!d.anchor && !d.pin ? '#d92d20' : DM.strokeFor(d.color)));
    gLegend.selectAll('g.row').each(function (dz) {
      const base = colorOf(dz);
      d3.select(this).selectAll('circle.sw').each(function (_, era) {
        const c = DM.shade(base, era);
        d3.select(this).attr('fill', c).attr('stroke', DM.strokeFor(c));
      });
    });
  }

  // Run fn at most once per animation frame (sliders and colour pickers fire many input events).
  function perFrame(fn) {
    let raf = 0;
    return () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; fn(); }); };
  }

  // ---------- map ----------
  function allMaps() { return [...DM.BUILTIN_MAPS, ...state.customMaps]; }

  function setMap(id, { save = true } = {}) {
    const def = allMaps().find((m) => m.id === id) || DM.BUILTIN_MAPS[0];
    const familyChanged = DM.mapRegion(def) !== family() || !state.mapDef;
    state.mapDef = def;
    DM.setPlaceRegion(DM.mapRegion(def));
    if (save) {
      state.settings.mapId = def.id;
      if (DM.mapRegion(def) === 'world') state.settings.worldMapId = def.id;
      saveSettings();
    }
    if (familyChanged) { state.pins = store.get(pinsKey(), {}); state.undo = []; }
    state.geo = DM.buildGeo(def, mapOpts(def));
    state.field = DM.buildField(state.geo);
    svg.attr('viewBox', `0 0 ${state.geo.W} ${state.geo.H}`).attr('preserveAspectRatio', 'xMidYMid meet');
    DM.renderBackground(gBg, def, state.geo, mapOpts(def));
    zoom.translateExtent([[0, 0], [state.geo.W, state.geo.H]]);
    svg.call(zoom.transform, d3.zoomIdentity);
    hidePopup();
    refresh();
  }

  // ---------- zoom / pan ----------
  const zoom = d3.zoom().scaleExtent([1, 20])
    .on('zoom', (e) => { viewport.attr('transform', e.transform); hidePopup(); });
  svg.call(zoom).on('dblclick.zoom', null);
  $('#zoomIn').onclick = () => svg.transition().duration(200).call(zoom.scaleBy, 1.5);
  $('#zoomOut').onclick = () => svg.transition().duration(200).call(zoom.scaleBy, 1 / 1.5);
  $('#zoomFit').onclick = () => svg.transition().duration(250).call(zoom.transform, d3.zoomIdentity);

  // ---------- popup ----------
  const popup = $('#popup');
  function hidePopup() {
    popup.hidden = true;
    if (state.selectedKey) { state.selectedKey = null; gDots.selectAll('circle.dot').classed('selected', false); }
  }
  function recHTML(rec, d) {
    const era = eraOfValue(basisYear(rec.year));
    const matchNote = d.place && DM.normName(d.place.name) !== DM.normName(d.token)
      ? `<div class="match">→ ${DM.esc(d.place.name)}${d.token !== rec.country ? '' : ''}</div>` : '';
    const extras = rec.extras?.length ? `<div class="extra">${rec.extras.map((x) => DM.esc(x.text)).join('\n\n')}</div>` : '';
    return `<div class="rec"><dl>
      <dt>연도</dt><dd>${rec.yearRaw ? DM.esc(rec.yearRaw) : ''}<span class="era">${DM.esc(eraLabel(era))}</span></dd>
      <dt>지역</dt><dd>${DM.esc(rec.country)}${matchNote}</dd>
      <dt>종</dt><dd class="sp">${DM.esc(rec.species || '-')}</dd>
      <dt>참고자료</dt><dd>${DM.esc(rec.reference || '-')}</dd>
    </dl>${extras}</div>`;
  }
  function showPopup(d, target) {
    const recs = d.recs;
    popup.innerHTML = `<button class="close" aria-label="닫기">×</button>
      <div class="p-head"><span class="sw" style="background:${d.color}"></span>
      <div class="p-title">${DM.esc(d.disease)}</div></div>
      ${recs.map((r) => recHTML(r, d)).join('')}
      <div class="p-foot">엑셀 ${recs.map((r) => r.row + '행').join(', ')}${!d.place ? ' · ⚠ 지역 위치를 찾지 못했습니다' : ''}</div>`;
    popup.querySelector('.close').onclick = hidePopup;
    popup.hidden = false;
    const stage = $('#stage').getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const pw = popup.offsetWidth, ph = popup.offsetHeight;
    let left = b.right - stage.left + 10;
    if (left + pw > stage.width - 8) left = b.left - stage.left - pw - 10;
    let top = b.top - stage.top + b.height / 2 - 30;
    top = DM.clamp(top, 8, Math.max(8, stage.height - ph - 8));
    popup.style.left = Math.max(8, left) + 'px';
    popup.style.top = top + 'px';
  }
  function onDotClick(e, d) {
    e.stopPropagation();
    if (state.editMode) return;
    if (e.defaultPrevented) return; // was a pan
    state.selectedKey = d.key;
    gDots.selectAll('circle.dot').classed('selected', (x) => x.key === d.key);
    showPopup(d, e.currentTarget);
  }
  svg.on('click', () => hidePopup());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hidePopup();
    if (state.editMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  });

  // ---------- edit mode ----------
  function pushUndo() {
    state.undo.push(JSON.stringify({ pins: state.pins, legendPos: state.settings[legendKey()] }));
    if (state.undo.length > 100) state.undo.shift();
    $('#btnUndo').disabled = false;
  }
  function undo() {
    const s = state.undo.pop();
    if (!s) return;
    const o = JSON.parse(s);
    state.pins = o.pins; state.settings[legendKey()] = o.legendPos;
    savePins(); saveSettings(); refresh();
    $('#btnUndo').disabled = !state.undo.length;
  }

  let dragGroup = null;
  const dotDrag = d3.drag()
    .filter((e) => state.editMode && !e.button)
    .subject((e, d) => { const p = state.positions.get(d.key); return { x: p[0], y: p[1] }; })
    .on('start', (e, d) => {
      const members = e.sourceEvent.shiftKey ? state.dots.filter((x) => x.cluster === d.cluster && isShown(x)) : [d];
      dragGroup = { moved: false, members: members.map((m) => ({ d: m, start: state.positions.get(m.key).slice() })), sx: e.x, sy: e.y };
      state.selectedKey = d.key;
      gDots.selectAll('circle.dot').classed('selected', (x) => members.includes(x));
    })
    .on('drag', (e) => {
      if (!dragGroup) return;
      const dx = e.x - dragGroup.sx, dy = e.y - dragGroup.sy;
      if (!dragGroup.moved && Math.hypot(dx, dy) < 0.5) return;
      if (!dragGroup.moved) { pushUndo(); dragGroup.moved = true; }
      for (const m of dragGroup.members) state.positions.set(m.d.key, [m.start[0] + dx, m.start[1] + dy]);
      gDots.selectAll('circle.dot')
        .filter((x) => dragGroup.members.some((m) => m.d === x))
        .attr('cx', (x) => state.positions.get(x.key)[0])
        .attr('cy', (x) => state.positions.get(x.key)[1]);
    })
    .on('end', () => {
      if (dragGroup && dragGroup.moved) {
        for (const m of dragGroup.members) setPin(m.d.key, state.positions.get(m.d.key));
        savePins();
        refresh();
      }
      state.selectedKey = null;
      gDots.selectAll('circle.dot').classed('selected', false);
      dragGroup = null;
    });

  function onDotContext(e, d) {
    e.preventDefault();
    if (!state.editMode || !state.pins[d.key]) return;
    pushUndo();
    delete state.pins[d.key];
    savePins(); refresh();
    DM.toast('자동 위치로 되돌렸습니다.');
  }

  const legendDrag = d3.drag()
    .filter((e) => state.editMode && !e.button)
    .subject(() => { const t = gLegend.attr('transform') || ''; const m = t.match(/translate\(([-\d.e]+),\s*([-\d.e]+)\)/); return { x: m ? +m[1] : 0, y: m ? +m[2] : 0 }; })
    .on('start', () => pushUndo())
    .on('drag', (e) => gLegend.attr('transform', `translate(${e.x},${e.y})`))
    .on('end', (e) => {
      state.settings[legendKey()] = [e.x / state.geo.W, e.y / state.geo.H];
      saveSettings(); renderLegend(gLegend);
    });
  gLegend.call(legendDrag);

  function setEditMode(on) {
    state.editMode = on;
    document.body.classList.toggle('editing', on);
    $('#btnEdit').classList.toggle('on', on);
    $('#editbar').hidden = !on;
    $('#btnUndo').disabled = !state.undo.length;
    hidePopup();
  }
  $('#btnEdit').onclick = () => {
    if (!state.data) { DM.toast('먼저 엑셀 파일을 업로드하세요.'); return; }
    setEditMode(!state.editMode);
  };
  $('#btnEditDone').onclick = () => setEditMode(false);
  $('#btnUndo').onclick = undo;
  $('#btnResetAll').onclick = () => {
    const n = state.dots.filter((d) => state.pins[d.key]).length;
    if (!n && !state.settings[legendKey()]) { DM.toast('이미 모두 자동 배치 상태입니다.'); return; }
    if (!confirm(`수동으로 옮긴 닷 ${n}개를 자동 위치로 되돌릴까요?\n(되돌리기로 취소할 수 있습니다)`)) return;
    pushUndo();
    for (const d of state.dots) delete state.pins[d.key];
    state.settings[legendKey()] = null;
    savePins(); saveSettings(); refresh();
  };

  // ---------- excel upload ----------
  async function loadExcel(file) {
    try {
      const buf = await DM.readFileAs(file, 'arrayBuffer');
      const parsed = DM.parseWorkbook(buf);
      state.data = { fileName: file.name, sheetName: parsed.sheetName, columns: parsed.columns, records: parsed.records };
      if (!store.set('lastData', state.data)) DM.toast('데이터가 커서 다음 실행 때 자동으로 불러오지 못할 수 있습니다.', 'error');
      hidePopup();
      refresh();
      if ($('#dlgStart').open) $('#dlgStart').close();
      const unresolved = new Set(state.dots.filter((d) => !d.place).map((d) => d.token));
      const offmap = state.dots.filter((d) => d.offmap).length;
      DM.toast(`${parsed.records.length}건을 불러왔습니다 (${diseases().length}개 질병, 닷 ${state.dots.length}개)` +
        (offmap ? ` · 지도 밖 ${offmap}개` : '') +
        (unresolved.size ? ` · 위치 미확인 ${unresolved.size}곳` : ''), unresolved.size ? 'info' : 'ok', 4500);
      if (unresolved.size) setTimeout(() => DM.dialogs.openMatch(), 600);
      return true;
    } catch (err) {
      console.error(err);
      DM.toast('엑셀을 읽을 수 없습니다: ' + err.message, 'error', 6000);
      return false;
    }
  }
  const fileInput = $('#fileExcel');
  const openFilePicker = () => fileInput.click();
  $('#btnUpload').onclick = openFilePicker;
  fileInput.onchange = () => { if (fileInput.files[0]) loadExcel(fileInput.files[0]); fileInput.value = ''; };

  // drag & drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#drop').hidden = false; } });
  window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#drop').hidden = true; });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; $('#drop').hidden = true;
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    if (/\.(xlsx|xls|xlsm|csv)$/i.test(f.name)) loadExcel(f);
    else DM.toast('엑셀 파일(.xlsx, .xls, .csv)만 업로드할 수 있습니다.', 'error');
  });

  // ---------- export ----------
  // Standalone SVG string of what is on screen (visible dots + optional legend).
  function exportSVG({ legend = true, scale = 1 } = {}) {
    const W = state.geo.W, H = state.geo.H;
    let legendMarkup = '';
    if (legend && state.settings.legend) {
      const tmp = viewport.append('g').attr('opacity', 0);
      renderLegend(tmp, true);
      const t = tmp.attr('transform');
      tmp.attr('opacity', null);
      legendMarkup = `<g transform="${t}">${tmp.node().innerHTML}</g>`;
      tmp.remove();
    }
    const dots = gDots.node().cloneNode(true);
    dots.querySelectorAll('circle').forEach((c) => { c.removeAttribute('class'); });
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.round(W * scale)}" height="${Math.round(H * scale)}" viewBox="0 0 ${W} ${H}">` +
      `<g>${gBg.node().innerHTML}</g><g>${dots.innerHTML}</g>${legendMarkup}</svg>`;
  }

  async function exportRaster({ legend, scale, format }) {
    const str = exportSVG({ legend, scale });
    const url = URL.createObjectURL(new Blob([str], { type: 'image/svg+xml' }));
    try {
      const img = await DM.loadImage(url);
      const cw = Math.round(state.geo.W * scale), ch = Math.round(state.geo.H * scale);
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, cw, ch);
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      return await new Promise((res) => cv.toBlob(res, mime, 0.95));
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------- init ----------
  async function init() {
    // Render with a built-in map right away; custom maps (IndexedDB) load afterwards.
    const wanted = state.settings.mapId;
    const builtin = DM.BUILTIN_MAPS.some((m) => m.id === wanted);
    setMap(builtin ? wanted : 'sample', { save: false });
    try {
      state.customMaps = await Promise.race([DM.mapStore.all(), new Promise((r) => setTimeout(() => r([]), 4000))]);
    } catch { state.customMaps = []; }
    if (!builtin && state.customMaps.some((m) => m.id === wanted)) setMap(wanted);
  }

  DM.app = {
    state, DEFAULT_SETTINGS,
    refresh, setMap, allMaps, relayout, renderDots, renderLegend: () => renderLegend(gLegend), updateStatus,
    saveSettings, savePins, saveAliases, saveHidden,
    diseases, colorOf, eraOfValue, exportSVG, exportRaster, dotRadius, setEditMode,
    family, legendKey, loadExcel, openFilePicker, recolorDots, perFrame,
  };
  init();
})();
