# CLAUDE.md

WOAH 질병 발생 엑셀을 세계지도/한반도 지도에 색 점(닷)으로 찍는 **오프라인 단일 HTML 앱**과, 그 HTML을 Edge 앱 창으로 여는 **Windows exe 실행기**입니다. 사용자는 한국어 사용자이고 화면 문구·README도 한국어입니다. 기능 설명은 README.md를 보세요.

## 이어서 작업하기

- 이전 대화 기록은 다른 PC로 넘어오지 않습니다. 지금까지의 요청, 결정과 이유, 남은 일은 **`docs/HISTORY.md`**에 있으니 작업 전에 읽으세요. 큰 작업을 마치면 그 파일의 **진행 기록**에 한두 줄 더하고, 결정이 바뀌면 표도 고치세요.
- 새 PC 준비: `git clone https://github.com/sancarmine/diseases-map` → 그 폴더에서 `npm run setup`. setup은 git 작성자를 GitHub CLI 로그인 계정의 noreply 주소로 설정하고, `npm ci`(Electron 실행 파일 제외, 필요하면 `--electron`)를 하고, exe 빌드 도구와 GitHub 로그인을 확인합니다.
- 두 PC를 오가므로 작업 시작 전에 `git pull`, 끝나면 커밋·푸시합니다. 커밋·푸시는 사용자가 요청할 때만 합니다.
- `build:html`, `build:exe`, `serve`는 node_modules 없이도 됩니다. `npm ci`가 필요한 것은 `build:data`, Electron, vendor 라이브러리 갱신뿐입니다.

## 구조

- 번들러 없음. `app/index.html`이 일반 `<script>`로 파일들을 순서대로 읽고, 모두 전역 `window.DM`에 붙습니다. **로드 순서가 의존성 순서**이므로 새 파일은 `index.html`의 적절한 위치에 추가하세요 (vendor → data → util → geo-data → excel → korea → maps → matcher → layout → app → dialogs → support).
- `app/js/`
  - `util.js` 공용 함수, `DM.store`(localStorage, 키 접두사 `dm.`; 큰 이미지는 IndexedDB)
  - `excel.js` 엑셀 파싱(SheetJS), 헤더 자동 인식, 빈 엑셀 템플릿 만들기(`DM.makeTemplate`: 1번 시트는 열 제목만, 2번 시트 "작성 방법"에 설명·예시)
  - `geo-data.js` 국가별 해안 기준 좌표·별칭 / `matcher.js` 국가명 인식(오타 보정)
  - `korea.js` 한반도 지형(`window.DM_KOREA` 디코딩)과 시도·시군구 지명 인식
  - `maps.js` 지도 정의·투영(`DM.buildGeo`), 배경 그리기(`DM.renderBackground`)와 색만 바꾸기(`DM.recolorBackground`)
  - `layout.js` 닷 겹침 방지 배치 / `app.js` 메인 화면·닷·범례(`DM.app`) / `dialogs.js` 시작 화면·지도 변경·설정 등 대화상자
  - `support.js` 엑셀 템플릿 다운로드(`DM.downloadTemplate`)와 **기술문의** 창(롱암몽키). 문의 받는 곳은 맨 위 `DM.SUPPORT`이고, 사용자 결정으로 **GitHub Issues와 인스타그램 DM(@10n9_arm_monkey)**을 씁니다(`email`은 비워 둠, 채우면 메일 보내기와 회신 연락처 칸이 생김). 오프라인 앱이라 직접 전송하지 않습니다. GitHub은 새 이슈 페이지를 내용이 채워진 채로 열고, 인스타그램은 링크에 글을 넣을 수 없어 내용을 클립보드에 복사한 뒤 `ig.me/m/<계정>` DM 창을 엽니다(복사가 먼저여야 함: 새 창이 뜨면 페이지 포커스가 없어 복사가 실패)
- `app/vendor/`는 node_modules에서 복사한 라이브러리(d3 7.9, d3-geo-projection, topojson-client, xlsx). 오프라인 동작을 위해 **CDN을 쓰지 말고** 여기에 둡니다.
- `app/data/`는 생성된 파일이지만 커밋합니다(다시 만들려면 원본 데이터가 필요해서).
  - `world-data.js` ← `npm run build:data` (node_modules/world-atlas)
  - `sample-map.js` ← 같은 명령, `assets/sample-world.webp`(사용자가 준 샘플 지도 이미지)
- `app/longarmmonkey.png`(기술문의 창 로고) ← `powershell -ExecutionPolicy Bypass -File scripts/make-logo.ps1`, `assets/longarmmonkey-logo.webp`(사용자가 준 롱암몽키 로고, 배경 투명). 여백을 자르고 320px로 줄여 검정+투명으로 저장합니다. Windows 기본 코덱(WIC)을 써서 설치할 것이 없습니다.
  - `korea-data.js` ← `scripts/build-korea.js` + 내려받은 원본 2개 (출처·URL은 README와 스크립트 머리말)

## 실행·빌드·배포

- 개발 확인: `npm run serve` → http://127.0.0.1:5317 (`app/`을 그대로 서비스). 미리보기 창 설정은 `.claude/launch.json`의 `disease-map`.
- `npm run build:html` → `release/DiseaseMap.html`: CSS·JS·아이콘·`index.html`의 `<img>`를 모두 인라인한 파일 하나. 외부 참조가 남으면 빌드가 실패합니다. `<meta name="app-version">`에 `package.json`의 `version`을 넣습니다(기술문의 창의 사용 환경에 표시, 개발 서버는 "개발 버전").
- `npm run build:exe` → html을 먼저 만든 뒤 `launcher/DiseaseMap.cs`를 **Windows에 기본 포함된 .NET Framework 4 csc.exe**로 컴파일해 html을 리소스로 넣습니다. Windows에서만 됩니다. exe 파일 버전은 `package.json`의 `version`을 씁니다.
- exe 동작: 실행하면 html을 `%LOCALAPPDATA%\DiseaseMap\DiseaseMap.html`에 쓰고(내용이 같으면 생략), Edge를 `--app` + 전용 프로필(`%LOCALAPPDATA%\DiseaseMap\Browser`, 동기화·자동 로그인 끔)로 엽니다. 그래서 exe·html·개발 서버의 저장 데이터(설정, 수정한 닷 위치)는 서로 따로입니다.
- `release/`는 git에 올리지 않습니다. 배포는 GitHub Release로 하며, README의 다운로드 링크는 `releases/latest/download/DiseaseMap.exe|html`이라 최신 Release를 자동으로 가리킵니다.
  1. `package.json`의 `version`을 올리고 `npm run build:exe`
  2. 커밋·푸시
  3. `gh release create v<버전> release/DiseaseMap.exe release/DiseaseMap.html --title "v<버전>" --notes "..."`

## 성능 관련 (되돌리지 말 것)

- 색상 `<input type="color">`의 `input` 이벤트는 한 프레임에 여러 번 옵니다. 지도 전체를 다시 그리면 세계 해안선 경로(약 1MB 문자열)를 매번 새로 만들어 크게 버벅입니다.
  - 색만 바뀌면 `DM.recolorBackground`(배경, `data-role` 속성으로 도형 선택)와 `DM.app.recolorDots`(닷·범례)로 **색 속성만** 바꿉니다.
  - 다시 그리기는 `DM.app.perFrame`(requestAnimationFrame)으로 프레임당 1번으로 묶습니다. 대화상자 미리보기는 `dialogs.js`의 `makePreview`가 같은 일을 합니다.
  - `maps.js`는 투영별 경로 문자열을 `geo.key`로 캐시합니다. 새 지도 종류를 추가하면 `buildGeo`에서 고유한 `key`를 주세요(없으면 캐시 안 함).
  - 미리보기는 `DM.previewGeo`로 1픽셀 미만 점을 생략합니다. 본 지도와 다운로드 이미지는 전체 해상도를 씁니다.

## 테스트할 때 주의

- Claude 데스크톱 앱의 미리보기(브라우저) 창이 숨겨져 있으면 rAF와 타이머가 크게 느려져 속도 측정이 틀어지고 rAF 기반 갱신이 안 일어난 것처럼 보입니다. `document.visibilityState`를 먼저 확인하세요.
- 미리보기 창은 `file://`의 `release/DiseaseMap.html`을 열지 못합니다. 확인하려면 `app/_release-check.html`로 잠시 복사해 개발 서버로 열고, 끝나면 지우세요(.gitignore에 있음).
- 처음 개발한 PC는 **스마트 앱 컨트롤**이 서명 없는 exe를 막아서 exe를 직접 실행해 보지 못했습니다. exe 변경은 빌드 성공과 html 쪽 동작으로 확인했습니다. 보안 설정을 끄는 방식으로 우회하지 마세요.
- `%LOCALAPPDATA%\DiseaseMap`에는 사용자의 실제 저장 데이터가 있을 수 있으니 묻지 않고 지우지 마세요.
- 테스트용 엑셀이 필요하면 페이지 안에서 SheetJS로 만들어 쓰면 됩니다(열: WOAH listed Diseases, Year, Country, Species, Reference).

## 기타

- 커밋 작성자는 GitHub noreply 주소(`150220345+sancarmine@users.noreply.github.com`)를 저장소 로컬 설정으로 씁니다(`npm run setup`이 설정). 사용자의 실제 이메일을 커밋에 넣지 마세요.
- 줄바꿈은 `.gitattributes`로 LF 통일(`.cmd`만 CRLF). 어느 PC에서 빌드해도 `release/DiseaseMap.html`이 같게 나옵니다.
- 라이선스는 MIT(`LICENSE`)입니다. README의 **라이선스** 표에 함께 들어 있는 라이브러리·지도 데이터와 각각의 라이선스를 적어 두었으니, `app/vendor`나 `app/data`에 새 외부 자료를 넣거나 버전을 바꾸면 그 표와 지도 데이터 출처 표기도 함께 고치세요.
