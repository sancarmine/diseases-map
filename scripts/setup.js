// 새 PC에서 저장소를 받은 뒤 처음 한 번 실행: npm run setup
//   1) Node 버전 확인
//   2) 이 저장소의 git 설정: 커밋 작성자를 GitHub CLI에 로그인한 계정의 noreply 주소로(실제 이메일 비공개)
//   3) 패키지 설치(npm ci, package-lock.json 그대로). Electron 실행 파일(약 100MB)은 기본으로 받지 않음
//   4) exe 빌드 도구(.NET Framework 4 csc.exe)와 GitHub 로그인 확인
// 옵션: --electron    Electron 실행 파일까지 받기(npm start, npm run build:electron 에 필요)
//       --no-install  패키지 설치 생략(build:html, build:exe, serve 는 패키지 없이도 동작)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const args = new Set(process.argv.slice(2));
const ok = (m) => console.log(`  [v] ${m}`);
const warn = (m) => console.log(`  [!] ${m}`);
const run = (cmd, cmdArgs, opts = {}) =>
  spawnSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8', windowsHide: true, ...opts });
const out = (r) => (r.status === 0 && r.stdout ? r.stdout.trim() : '');
let problems = 0;

console.log('\n1. Node');
const major = +process.versions.node.split('.')[0];
if (major >= 18) ok(`Node ${process.version}`);
else { warn(`Node ${process.version}: 18 이상이 필요합니다. https://nodejs.org 에서 LTS를 설치하세요.`); problems++; }

console.log('\n2. git 설정 (이 저장소에만 적용)');
if (out(run('git', ['rev-parse', '--is-inside-work-tree'])) !== 'true') {
  warn('git 저장소가 아닙니다. git clone 으로 받은 폴더에서 실행하세요.'); problems++;
} else {
  run('git', ['config', '--local', 'core.quotepath', 'false']);   // 한글 파일명을 그대로 표시
  const localEmail = out(run('git', ['config', '--local', 'user.email']));
  const gh = run('gh', ['api', 'user', '--jq', '[.login, .id] | @tsv']);
  const [login, id] = out(gh).split('\t');
  if (localEmail) {
    ok(`커밋 작성자: ${out(run('git', ['config', '--local', 'user.name']))} <${localEmail}> (이미 설정됨)`);
  } else if (login && id) {
    const email = `${id}+${login}@users.noreply.github.com`;
    run('git', ['config', '--local', 'user.name', login]);
    run('git', ['config', '--local', 'user.email', email]);
    ok(`커밋 작성자: ${login} <${email}> (GitHub noreply 주소)`);
  } else {
    const globalEmail = out(run('git', ['config', 'user.email']));
    if (globalEmail) warn(`커밋 작성자가 전역 설정(${globalEmail})으로 들어갑니다. 실제 이메일을 숨기려면 "gh auth login" 후 다시 실행하세요.`);
    else { warn('커밋 작성자가 없습니다. "gh auth login"으로 GitHub에 로그인한 뒤 다시 실행하세요.'); problems++; }
  }
}

console.log('\n3. 패키지');
if (args.has('--no-install')) {
  ok('설치 생략 (--no-install)');
} else {
  const env = { ...process.env };
  if (!args.has('--electron')) env.ELECTRON_SKIP_BINARY_DOWNLOAD = '1';
  console.log(`  npm ci 실행 중${args.has('--electron') ? ' (Electron 포함)' : ' (Electron 실행 파일 제외)'}...`);
  const r = spawnSync('npm ci --no-audit --no-fund', { cwd: root, env, stdio: 'inherit', shell: true });
  if (r.status === 0) ok('설치 완료');
  else { warn('npm ci 실패. 위 오류를 확인하세요. (build:html, build:exe, serve 는 패키지 없이도 됩니다)'); problems++; }
}

console.log('\n4. 빌드·배포 도구');
if (process.platform === 'win32') {
  const win = process.env.WINDIR || 'C:\\Windows';
  const csc = ['Framework64', 'Framework']
    .map((d) => path.join(win, 'Microsoft.NET', d, 'v4.0.30319', 'csc.exe'))
    .find((p) => fs.existsSync(p));
  if (csc) ok('exe 빌드 가능 (.NET Framework 4 C# 컴파일러 있음)');
  else { warn('.NET Framework 4 C# 컴파일러가 없어 npm run build:exe 를 쓸 수 없습니다. build:html 은 됩니다.'); problems++; }
} else {
  warn('Windows가 아니라서 npm run build:exe 는 안 됩니다. build:html, serve 는 됩니다.');
}
const ghStatus = run('gh', ['auth', 'status']);
if (ghStatus.error) warn('GitHub CLI(gh)가 없습니다. Release를 올릴 때 필요합니다: https://cli.github.com');
else if (ghStatus.status === 0) ok('GitHub CLI 로그인됨 (push, Release 가능)');
else warn('GitHub CLI에 로그인되어 있지 않습니다. push·Release 전에 "gh auth login"을 실행하세요.');

console.log(problems ? `\n확인할 항목 ${problems}개가 있습니다. 위의 [!] 표시를 보세요.` : '\n준비 완료.');
console.log('다음: npm run serve 로 http://127.0.0.1:5317 확인. 이 폴더에서 Claude를 열면 CLAUDE.md와 docs/HISTORY.md로 이어서 작업할 수 있습니다.\n');
process.exitCode = problems ? 1 : 0;
