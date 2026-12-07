# WOAH 질병 발생 지도

엑셀(WOAH listed Diseases / Year / Country / Species / Reference)을 올리면 질병 발생 지역에 색 점(닷)을 찍어 보여 주는 프로그램입니다. **세계지도**(국가 단위, 닷은 해안에)와 **한반도 지도**(시도·시군구 단위, 닷은 지역 위에) 중에서 고를 수 있습니다. 설치나 인터넷 연결 없이 동작합니다.

## 다운로드

둘 중 하나만 받으면 됩니다. 기능은 같습니다.

| 파일 | 크기 | 설명 |
|---|---|---|
| ⬇️ [**DiseaseMap.exe**](https://github.com/sancarmine/diseases-map/releases/latest/download/DiseaseMap.exe) | 약 2.9MB | Windows 실행 파일입니다. 더블클릭하면 설치 없이 **1~2초 안에** 열립니다. |
| ⬇️ [**DiseaseMap.html**](https://github.com/sancarmine/diseases-map/releases/latest/download/DiseaseMap.html) | 약 2.9MB | 같은 프로그램을 웹 페이지 파일 하나로 묶은 것입니다. 더블클릭하면 기본 브라우저(Edge/Chrome)의 탭으로 열립니다. exe가 막힌 PC에서 쓰세요. |

이전 버전과 변경 내역은 [Releases](https://github.com/sancarmine/diseases-map/releases)에 있습니다. 받은 파일은 그대로 다른 사람에게 보내도 됩니다.

### 실행할 때 참고

- **exe**는 Windows 10/11에 기본으로 깔린 **Microsoft Edge**의 앱 창(주소창·탭 없음)으로 프로그램을 엽니다. Edge가 없으면 Chrome, 둘 다 없으면 기본 브라우저를 씁니다.
- 브라우저가 exe를 받을 때 "자주 다운로드되지 않는 파일"이라고 경고하면 **⋯ → 유지**를 고르세요.
- 처음 실행할 때 "Windows의 PC 보호" 경고가 뜨면 **추가 정보 → 실행**을 누르세요.
- **스마트 앱 컨트롤**이 켜진 PC에서는 코드 서명이 없는 exe가 막힐 수 있습니다. 그때는 `DiseaseMap.html`을 쓰세요.
- exe는 프로그램 파일과 저장 데이터를 `%LOCALAPPDATA%\DiseaseMap`에 둡니다. 이 앱 전용 브라우저 프로필을 쓰므로 평소 쓰는 Edge의 탭·로그인·방문 기록과 섞이지 않고, 브라우저 기록을 지워도 닷 위치가 지워지지 않습니다. 이 프로필은 Microsoft 계정에 로그인하거나 동기화하지 않습니다.
- 설정과 수정한 닷 위치는 **PC마다 따로** 저장됩니다(exe와 html도 서로 따로 저장됩니다). html은 브라우저에 저장하므로 브라우저 기록을 지우면 함께 지워질 수 있습니다.

## 기능

- **시작 화면**: 처음 열면 ① 세계지도 / 한반도 중 하나를 고르고 ② 엑셀을 올리는 창이 뜹니다. 왼쪽 위 제목을 누르면 언제든 다시 열 수 있고, 이전에 올린 파일로 바로 계속할 수도 있습니다.
- **엑셀 업로드**: 버튼 또는 창에 끌어다 놓기. `.xlsx .xls .csv` 지원, 헤더 위치 자동 인식, 병합 셀 처리
- **엑셀 템플릿**: 시작 화면(또는 설정 → 위치 / 데이터)에서 고른 지도에 맞는 빈 엑셀을 받을 수 있음. 첫 시트에 열 제목만 들어 있어 채워서 바로 올리면 되고, 둘째 시트 "작성 방법"에 열별 설명과 작성 예시가 있음
- **닷 색상**: 질병 7개에 무지개색(빨·주·노·초·파·남·보)이 정해지고, 발생 연도에 따라 농도가 달라짐
  - 1990년 이전 → 연하게 · 1990~2009 → 중간 · 2010 이후 → 진하게 (설정에서 기준 연도 변경 가능)
  - `1999~2003`처럼 범위로 적힌 연도는 시작 연도 기준 (설정에서 마지막 연도로 변경 가능), 연도가 비어 있으면 점선 테두리
- **위치(세계지도)**: 국가별 대표 해안 좌표에 놓고, 닷끼리 겹치지 않게 바다 쪽으로 자동 배치
  - 오타 자동 보정(Tiwan→Taiwan, Austrailia→Australia 등), `Spain, France`처럼 여러 나라는 각각 표시
  - 상태 표시줄의 **지역 매칭 확인**에서 인식 결과를 보고 직접 바꿀 수 있음
- **한반도 지도**: 남북한 시도 경계·휴전선·독도가 들어 있는 벡터 지도
  - 지역 열에 `경기도 화성시`, `충북 음성`, `화성시`, `Gyeonggi-do`, `Hwaseong`처럼 적으면 시도·시군구로 인식해 그 지역 위에 닷을 놓음
  - `시도`, `시군구` 열을 따로 둬도 됨(두 열을 합쳐서 인식). 옛 이름(강원도, 전라북도)과 새 이름(강원특별자치도, 전북특별자치도) 모두 인식
  - `대한민국`·`북한`처럼 나라 이름만 적으면 나라 가운데에, `북한 강원도`는 북한 강원도에 표시. `고성`처럼 같은 이름이 여러 곳이면 **지역 매칭 확인**에 "같은 이름 여러 곳"으로 표시됨
  - 한반도 밖 나라(예: Japan)는 이 지도에서 숨기고 상태 표시줄에 "지도 밖 N개"로 알려 줌. 같은 엑셀을 세계지도로 바꾸면 한국 지역은 모두 대한민국으로 모아 표시
  - 시군구 경계는 2018년 기준이라 그 뒤 바뀐 소속(예: 2023년 대구로 옮긴 군위군)은 옛 소속 이름으로 나오지만 위치는 같음
  - 수정한 닷 위치와 범례 위치는 세계지도와 한반도 지도에 따로 저장됨
- **수정 모드**: 닷을 끌어 위치 조정 · Shift+끌기로 같은 지역 닷 함께 이동 · 우클릭으로 자동 위치 복귀 · Ctrl+Z 되돌리기 · 범례도 이동 가능
- **닷 클릭**: 질병명, 연도, 지역, 종, 참고자료(엑셀의 추가 참고문헌 열 포함) 표시
- **범례 클릭**: 해당 질병 표시/숨김 (숨긴 질병은 다운로드 이미지에서도 빠짐)
- **지도 변경**: 샘플 이미지 지도 / 벡터 지도(투영법 10종, 중심 경도, 색상) / 한반도 벡터 지도(색상, 시도 경계·휴전선·시도 이름·주변국 표시) / 내 이미지 지도 추가(투영법·위치 자동 맞춤 + 수동 미세 조정)
- **지도 다운로드**: PNG·JPG(1~4배 해상도) 또는 SVG(벡터). 논문용 고해상도 그림은 벡터 지도를 추천
- **기술문의**: 오른쪽 위 **기술문의** 버튼(또는 시작 화면 아래)에서 롱암몽키에 오류 신고·사용 방법·기능 제안을 보낼 수 있음. 문의 유형·제목·내용을 쓰면 프로그램 버전·브라우저·지도 종류·데이터 건수(파일 이름·경로는 빼고)를 함께 붙여 **GitHub에 올리기**(공개 게시판)나 **인스타그램 DM**([@10n9_arm_monkey](https://www.instagram.com/10n9_arm_monkey/), 내용을 복사해 두고 DM 창을 열어 줌), **내용 복사**로 보냄. 작성 중인 내용은 창을 닫아도 남아 있음

## 개발

```powershell
git clone https://github.com/sancarmine/diseases-map
cd diseases-map
npm run setup        # 처음 한 번: 패키지 설치, git 작성자 설정, 빌드 도구 확인
npm run serve        # http://127.0.0.1:5317 에서 브라우저로 확인
npm run build:exe    # release/DiseaseMap.html + release/DiseaseMap.exe (html을 담은 실행기)
npm run build:html   # release/DiseaseMap.html 만
node scripts/build-korea.js <ne_10m_admin_1_states_provinces.geojson> <skorea-municipalities-2018-topo-simple.json>  # (필요할 때만) app/data/korea-data.js 다시 만들기
npm run build:electron  # (선택) release/DiseaseMap-electron.exe: Edge가 필요 없는 Electron 버전, 약 98MB, 시작 20~40초
```

- `app/` : 프로그램 본체(HTML/JS). 라이브러리는 `app/vendor`, 지도 데이터는 `app/data`에 포함되어 오프라인에서 동작
- `app/js/geo-data.js` : 국가별 해안 기준 좌표와 별칭(한글 국가명 포함). 지역 추가는 여기에
- `app/js/support.js` : 엑셀 템플릿 다운로드와 기술문의 창. 문의 받는 곳은 파일 맨 위 `DM.SUPPORT`에서 바꿈(지금은 GitHub Issues와 인스타그램 DM. `email`을 채우면 메일 보내기가 생김)
- `scripts/make-logo.ps1` : `assets/longarmmonkey-logo.webp`에서 기술문의 창 로고 `app/longarmmonkey.png`를 만듦 (`powershell -ExecutionPolicy Bypass -File scripts/make-logo.ps1`)
- `app/js/korea.js` : 한반도 지명 사전(시도 약칭·로마자, 섬 이름 등)과 지역 인식. `app/data/korea-data.js`는 `scripts/build-korea.js`가 만든 한반도 경계 데이터
- `launcher/DiseaseMap.cs` : exe 실행기. Windows에 들어 있는 C# 컴파일러(.NET Framework 4)로 빌드하므로 따로 설치할 것이 없음
- `main.js`, `preload.js` : Electron 버전의 창과 "다른 이름으로 저장" 대화상자
- `질병지도 실행 (Edge).cmd` : 개발 폴더의 `app/`을 Edge 앱 창으로 여는 바로가기
- `CLAUDE.md`, `docs/HISTORY.md` : 다른 PC에서 Claude로 이어서 작업할 때 Claude가 읽는 작업 안내서와 지금까지의 작업 기록
- `release/`는 빌드 결과물이라 저장소에 올리지 않습니다. 새 버전은 빌드한 뒤 GitHub Release로 올리면 위 다운로드 링크가 자동으로 새 파일을 가리킵니다.

  ```powershell
  gh release create v1.0.1 release/DiseaseMap.exe release/DiseaseMap.html --title "v1.0.1" --notes "변경 내용"
  ```

- 지도 데이터
  - 세계지도·한반도 시도 경계: [Natural Earth](https://www.naturalearthdata.com/) (public domain). 세계지도는 world-atlas, 한반도는 [ne_10m_admin_1_states_provinces.geojson](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson)
  - 남한 시군구 위치·독도: 통계청 통계지리정보서비스 2018 (공공누리 제1유형, 출처 표시), [southkorea-maps](https://github.com/southkorea/southkorea-maps)의 [skorea-municipalities-2018-topo-simple.json](https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-topo-simple.json)

## 라이선스

이 프로그램의 코드는 [MIT 라이선스](LICENSE)로 공개합니다. 누구나 자유롭게 쓰고, 고치고, 다시 배포할 수 있으며, 그때 저작권 표시와 라이선스 문구를 함께 넣어 주면 됩니다.

함께 들어 있는 라이브러리와 지도 데이터는 각자의 라이선스를 따릅니다.

| 구성 요소 | 위치 | 라이선스 |
|---|---|---|
| [D3](https://d3js.org) 7.9.2, [d3-geo-projection](https://github.com/d3/d3-geo-projection) 4.0.1, [topojson-client](https://github.com/topojson/topojson-client) 3.1.0 | `app/vendor/` | ISC |
| [SheetJS](https://sheetjs.com) xlsx 0.18.5 | `app/vendor/` | Apache-2.0 |
| [Natural Earth](https://www.naturalearthdata.com/) 지도 데이터 ([world-atlas](https://github.com/topojson/world-atlas) 2.0.2 포함) | `app/data/world-data.js`, `app/data/korea-data.js` | public domain (world-atlas는 ISC) |
| 통계청 통계지리정보서비스 2018 시군구 경계 | `app/data/korea-data.js` | 공공누리 제1유형 (출처 표시) |
| 롱암몽키(Long Arm Monkey) 로고 | `app/longarmmonkey.png`, `assets/longarmmonkey-logo.webp` | 롱암몽키의 로고로, MIT 라이선스 대상이 아닙니다 |
