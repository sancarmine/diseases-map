window.DM = window.DM || {};

// 엑셀 템플릿 다운로드와 기술문의(롱암몽키) 창.
(function () {
  const { $, esc } = DM;
  const app = DM.app;

  // 문의 받는 곳: GitHub Issues와 인스타그램 DM (이메일은 쓰지 않음, 2026-12-08 결정).
  // email을 채우면 "메일로 보내기"(기본 버튼)와 회신 연락처 칸이 생기고, issues·instagram을 비우면 그 버튼을 숨깁니다.
  DM.SUPPORT = {
    name: '롱암몽키',
    email: '',
    issues: 'https://github.com/sancarmine/diseases-map/issues',
    instagram: '10n9_arm_monkey',   // @ 없이 계정 이름만
  };
  const S = DM.SUPPORT;

  // ======================= 엑셀 템플릿 =======================
  DM.downloadTemplate = async (family = app.family()) => {
    const name = `질병지도_엑셀템플릿_${family === 'korea' ? '한반도' : '세계지도'}.xlsx`;
    try {
      const saved = await DM.saveBlob(() => DM.makeTemplate(family), name, 'Excel 통합 문서', DM.XLSX_MIME, 'xlsx');
      if (saved) DM.toast(`엑셀 템플릿을 저장했습니다: ${saved}`, 'ok', 4500);
    } catch (e) {
      console.error(e);
      DM.toast('템플릿을 만들지 못했습니다: ' + e.message, 'error', 6000);
    }
  };
  $('#btnTemplate').onclick = () => DM.downloadTemplate();

  // ======================= 기술문의 =======================
  const dlg = $('#dlgSupport');
  const TYPES = ['오류 신고', '사용 방법', '엑셀·지역 인식', '기능 제안', '기타'];
  const DRAFT = 'supportDraft';
  const emptyDraft = () => ({ type: TYPES[0], title: '', body: '', contact: '', env: true });

  const appVersion = () => {
    const v = document.querySelector('meta[name="app-version"]')?.content;
    return v && v !== 'dev' ? 'v' + v : '개발 버전';
  };
  // exe writes the page to %LOCALAPPDATA%\DiseaseMap\DiseaseMap.html (see launcher/DiseaseMap.cs)
  const runMode = () => {
    if (window.desktop) return 'Electron';
    if (location.protocol !== 'file:') return '개발 서버';
    return /\/AppData\/Local\/DiseaseMap\/DiseaseMap\.html$/i.test(decodeURIComponent(location.pathname)) ? 'exe' : 'html 파일';
  };
  const browserName = () => {
    const ua = navigator.userAgent;
    const os = /Windows NT 10/.test(ua) ? 'Windows 10/11' : /Windows/.test(ua) ? 'Windows'
      : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    const known = [[/Edg\/(\d+)/, 'Edge'], [/Whale\/(\d+)/, 'Whale'], [/Chrome\/(\d+)/, 'Chrome'], [/Firefox\/(\d+)/, 'Firefox'], [/Version\/(\d+).*Safari/, 'Safari']];
    for (const [re, name] of known) {
      const m = ua.match(re);
      if (m) return `${name} ${m[1]}${os ? ' · ' + os : ''}`;
    }
    return ua;
  };
  // No file paths or file names: the text may be posted on a public page.
  function envLines() {
    const st = app.state;
    const lines = [
      `프로그램: WOAH 질병 발생 지도 ${appVersion()} (${runMode()})`,
      `브라우저: ${browserName()}`,
      `창 크기: ${innerWidth}×${innerHeight} (배율 ${Math.round(devicePixelRatio * 100)}%)`,
      `지도: ${app.family() === 'korea' ? '한반도' : '세계지도'} · ${st.mapDef?.name || '-'}`,
    ];
    if (st.data) {
      const unresolved = new Set(st.dots.filter((d) => !d.place).map((d) => d.token)).size;
      lines.push(`데이터: 기록 ${st.data.records.length}건 · 질병 ${app.diseases().length}개 · 닷 ${st.dots.length}개` +
        (unresolved ? ` · 위치 미확인 ${unresolved}곳` : ''));
    } else lines.push('데이터: 불러온 엑셀 없음');
    return lines;
  }

  function compose(d, { publicPost = false } = {}) {
    const firstLine = d.body.trim().split('\n')[0].slice(0, 40);
    const title = `[${d.type}] ${d.title.trim() || firstLine}`;
    const parts = [d.body.trim()];
    if (!publicPost && d.contact.trim()) parts.push(`회신 연락처: ${d.contact.trim()}`);
    if (d.env) parts.push('--- 사용 환경 ---\n' + envLines().join('\n'));
    return { title, body: parts.filter(Boolean).join('\n\n') };
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
    // A modal dialog makes the rest of the page inert, so the helper goes inside the dialog.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;opacity:0';
    dlg.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }

  // mailto: an anchor click keeps the page; Electron blocks navigation, so it gets window.open
  // (main.js passes mailto/http links to the system).
  function openExternal(url) {
    if (/^mailto:/i.test(url) && !window.desktop) {
      const a = document.createElement('a');
      a.href = url;
      dlg.appendChild(a);
      a.click();
      a.remove();
    } else window.open(url, '_blank', 'noopener');
  }
  const enc = (s) => encodeURIComponent(s.replace(/\r?\n/g, '\r\n'));

  const ICON_MAIL = '<svg viewBox="0 0 24 24"><path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/></svg>';
  const ICON_IG = '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="3.8"/><circle cx="17.1" cy="6.9" r=".7"/></svg>';
  const igProfile = () => `https://www.instagram.com/${encodeURIComponent(S.instagram)}/`;
  const igDM = () => `https://ig.me/m/${encodeURIComponent(S.instagram)}`;   // Instagram's link that opens a DM to the account
  const ICON_LINK = '<svg viewBox="0 0 24 24"><path d="M14 4h6v6m0-6-9 9m7 1v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  function render() {
    const d = { ...emptyDraft(), ...DM.store.get(DRAFT, {}) };
    $('#supContacts').innerHTML = [
      S.email ? `<span class="sc">${ICON_MAIL}<a href="mailto:${esc(S.email)}">${esc(S.email)}</a><button type="button" class="linkbtn" data-copy="${esc(S.email)}">복사</button></span>` : '',
      S.issues ? `<span class="sc">${ICON_LINK}<a href="${esc(S.issues)}" target="_blank" rel="noopener">GitHub Issues</a></span>` : '',
      S.instagram ? `<span class="sc">${ICON_IG}<a href="${esc(igProfile())}" target="_blank" rel="noopener" title="인스타그램">@${esc(S.instagram)}</a></span>` : '',
    ].join('');
    const notes = [
      S.email ? `<b>메일로 보내기</b>를 누르면 이 PC의 메일 프로그램(Outlook 등)이 내용이 채워진 채로 열립니다. 메일 프로그램이 없으면 <b>내용 복사</b> 후 웹 메일에 붙여 넣어 ${esc(S.email)}로 보내 주세요. 엑셀 파일이 필요하면 메일에 직접 첨부해 주세요.` : '',
      S.issues ? `<b>GitHub에 올리기</b>를 누르면 내용이 채워진 GitHub 새 이슈 페이지가 열립니다(GitHub 계정 필요). 답변은 그 이슈에 달리고 GitHub 알림으로 받습니다. 누구나 볼 수 있는 공개 게시판이니 ${S.email ? '회신 연락처는 빼고 올리며, ' : ''}공개하면 안 되는 자료는 적지 마세요.` : '',
      S.instagram ? `<b>인스타그램 DM</b>을 누르면 문의 내용을 복사하고 @${esc(S.instagram)}에게 보내는 DM 창을 엽니다(인스타그램 계정 필요). 메시지 칸에 붙여 넣어(Ctrl+V) 보내 주세요. DM은 공개되지 않습니다.` : '',
    ].filter(Boolean);
    $('#supForm').innerHTML = `
      <div class="field"><label for="supType">문의 유형</label><select id="supType">${TYPES.map((t) => `<option${t === d.type ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label for="supTitle">제목</label><input type="text" id="supTitle" value="${esc(d.title)}" placeholder="한 줄 요약 (비우면 내용 첫 줄)"></div>
      <div class="field top"><label for="supBody">내용</label><textarea id="supBody" rows="7" placeholder="어떤 상황에서 무엇이 안 되는지 적어 주세요.&#10;오류라면: 1) 한 일  2) 기대한 결과  3) 실제 결과(오류 문구)">${esc(d.body)}</textarea></div>
      ${S.email ? `<div class="field"><label for="supContact">회신 연락처</label><input type="text" id="supContact" value="${esc(d.contact)}" placeholder="이메일 또는 전화번호 (선택)"></div>` : ''}
      <div class="field top"><label>사용 환경</label><div>
        <label class="check"><input type="checkbox" id="supEnv"${d.env ? ' checked' : ''}> 아래 정보를 함께 보냄 (문제 확인에 도움이 됩니다)</label>
        <pre class="support-env" id="supEnvText"${d.env ? '' : ' hidden'}>${esc(envLines().join('\n'))}</pre></div></div>
      ${notes.map((n) => `<p class="note">${n}</p>`).join('')}
      <div class="dlg-foot">
        <button type="button" class="btn small ghost" id="supClear">새로 쓰기</button>
        <span class="spacer"></span>
        <button type="button" class="btn" id="supCopy">내용 복사</button>
        ${S.instagram ? `<button type="button" class="btn" id="supInsta">${ICON_IG}인스타그램 DM</button>` : ''}
        ${S.issues ? `<button type="button" class="btn${S.email ? '' : ' primary'}" id="supGithub">GitHub에 올리기</button>` : ''}
        ${S.email ? `<button type="button" class="btn primary" id="supMail">${ICON_MAIL}메일로 보내기</button>` : ''}
      </div>`;

    const read = () => ({
      type: $('#supType').value, title: $('#supTitle').value, body: $('#supBody').value,
      contact: $('#supContact') ? $('#supContact').value : '', env: $('#supEnv').checked,   // contact only with mail
    });
    const save = () => DM.store.set(DRAFT, read());   // the draft survives closing the dialog
    const ready = (d) => {
      if (d.body.trim() || d.title.trim()) return true;
      DM.toast('문의 내용을 적어 주세요.', 'error');
      $('#supBody').focus();
      return false;
    };
    $('#supForm').oninput = save;
    $('#supForm').onchange = save;
    $('#supEnv').onchange = () => { $('#supEnvText').hidden = !$('#supEnv').checked; save(); };
    $('#supContacts').querySelectorAll('[data-copy]').forEach((b) => {
      b.onclick = async () => DM.toast(await copyText(b.dataset.copy) ? '메일 주소를 복사했습니다.' : '복사하지 못했습니다.', 'ok');
    });
    $('#supClear').onclick = () => {
      const d = read();
      if ((d.body.trim() || d.title.trim()) && !confirm('작성 중인 문의 내용을 지울까요?')) return;
      DM.store.del(DRAFT);
      render();
      $('#supBody').focus();
    };
    $('#supCopy').onclick = async () => {
      const d = read();
      if (!ready(d)) return;
      const m = compose(d);
      const ok = await copyText(`${m.title}\n\n${m.body}`);
      const where = S.email ? '메일이나 메신저에' : S.instagram ? 'GitHub 이슈나 인스타그램 DM에' : 'GitHub 이슈나 메신저에';
      DM.toast(ok ? `문의 내용을 복사했습니다. ${where} 붙여 넣어 보내 주세요.` : '복사하지 못했습니다. 내용을 직접 선택해 복사해 주세요.', ok ? 'ok' : 'error', 5000);
    };
    if ($('#supMail')) $('#supMail').onclick = async () => {
      const d = read();
      if (!ready(d)) return;
      const m = compose(d);
      const subject = `[WOAH 질병 발생 지도] ${m.title}`;
      let url = `mailto:${S.email}?subject=${enc(subject)}&body=${enc(m.body)}`;
      // Some mail programs cut long mailto links (about 2,000 characters): put the text on the clipboard instead.
      if (url.length > 1800) {
        const ok = await copyText(m.body);
        url = `mailto:${S.email}?subject=${enc(subject)}` + (ok ? `&body=${enc('(문의 내용을 클립보드에 복사했습니다. 여기에 붙여 넣어 주세요: Ctrl+V)\n')}` : '');
        DM.toast(ok ? '내용이 길어서 클립보드에 복사했습니다. 메일 본문에 붙여 넣어 주세요.' : '내용이 길어 메일에 다 넣지 못했습니다. 내용 복사를 눌러 붙여 넣어 주세요.', 'info', 7000);
      } else DM.toast('메일 프로그램을 엽니다. 메일에서 보내기를 누르면 문의가 전달됩니다.', 'ok', 5000);
      openExternal(url);
    };
    // Instagram links cannot carry the message text: copy it first (the page must still have focus), then open the DM.
    if ($('#supInsta')) $('#supInsta').onclick = async () => {
      const d = read();
      if (!ready(d)) return;
      const m = compose(d);
      const ok = await copyText(`${m.title}

${m.body}`);
      DM.toast(ok ? `문의 내용을 복사했습니다. 열린 @${S.instagram} DM 창의 메시지 칸에 붙여 넣어(Ctrl+V) 보내 주세요.`
        : '복사하지 못했습니다. DM 창에 내용을 직접 적어 주세요.', ok ? 'info' : 'error', 8000);
      openExternal(igDM());
    };
    if ($('#supGithub')) $('#supGithub').onclick = async () => {
      const d = read();
      if (!ready(d)) return;
      const m = compose(d, { publicPost: true });
      let url = `${S.issues}/new?title=${enc(m.title)}&body=${enc(m.body)}`;
      let msg = 'GitHub 새 이슈 페이지를 엽니다. 로그인 후 Create를 누르면 올라갑니다.';
      if (url.length > 7000) {
        const ok = await copyText(m.body);
        url = `${S.issues}/new?title=${enc(m.title)}`;
        msg = ok ? '내용이 길어서 클립보드에 복사했습니다. GitHub 페이지의 본문 칸에 붙여 넣어 주세요.' : '내용이 길어 다 넣지 못했습니다. 내용 복사를 눌러 붙여 넣어 주세요.';
      }
      if (d.contact.trim()) msg += ' 공개 게시판이라 회신 연락처는 넣지 않았습니다.';
      DM.toast(msg, 'info', 7000);
      openExternal(url);
    };
  }

  function openSupport() {
    render();
    if (!dlg.open) dlg.showModal();
  }
  $('#btnSupport').onclick = openSupport;
  $('#btnStartSupport').onclick = openSupport;
  DM.dialogs.openSupport = openSupport;
})();
