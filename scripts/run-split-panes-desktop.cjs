// No implicit build. Run only after the coordinator has prepared/reviewed dist.
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const approved = 'C:\\Users\\ACER\\AppData\\Local\\Temp\\opencode';
const entry = path.join(root, 'dist/desktop/tests/split-panes-desktop.cjs');
const required = {
  primary: ['source-context-after-cd', 'agent-like-before-split', 'both-axes-both-children', 'shared-git-invalidation', 'independent-cwd-breadcrumbs', 'native-focus-input-routing', 'native-divider-resize-cancel', 'canvas-retains-sessions', 'minimum-leaf-internal-scroll', 'close-original-collapse', 'resplit-surviving-leaf', 'sqlite-snapshot', 'coordinated-shutdown-drain'],
  restore: ['sqlite-reopen-new-sessions', 'all-leaves-release-git', 'coordinated-shutdown-drain'],
  agent: ['real-codex-resolved', 'real-codex-tui-live', 'real-agent-split-no-agent-copy', 'real-codex-concurrent-git', 'real-agent-close-shell-survives', 'coordinated-shutdown-drain'],
};
const runId = randomUUID();
const startedAt = new Date().toISOString();
let report;

function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(path.join(directory, item.name)) : [path.join(directory, item.name)]);
}
function preflight() {
  assert.equal(process.platform, 'win32', 'Recorrido ConPTY solo Windows.');
  assert.ok(fs.statSync(approved).isDirectory(), 'Temporal aprobado debe existir.');
  assert.ok(fs.existsSync(entry), 'Falta build desktop coordinado; el runner no compila.');
  assert.ok(fs.statSync(entry).mtimeMs >= fs.statSync(path.join(root, 'tests/split-panes-desktop.cts')).mtimeMs, 'Test compilado obsoleto; solicitar build al coordinador.');
  for (const source of [...files(path.join(root, 'src/main')), ...files(path.join(root, 'src/core')), ...files(path.join(root, 'src/shared'))].filter(file => /\.(?:cts|ts)$/.test(file))) {
    const compiled = path.join(root, 'dist/desktop', path.relative(root, source)).replace(/\.cts$/, '.cjs').replace(/\.ts$/, '.js');
    assert.ok(fs.existsSync(compiled) && fs.statSync(compiled).mtimeMs >= fs.statSync(source).mtimeMs, `Desktop obsoleto: ${path.relative(root, source)}`);
  }
  const preload = path.join(root, 'dist/desktop/src/preload/index.cjs');
  assert.ok(fs.statSync(preload).mtimeMs >= fs.statSync(path.join(root, 'src/preload/index.cts')).mtimeMs, 'Preload obsoleto.');
  const renderer = path.join(root, 'dist/renderer/browser/index.html');
  const newestSource = Math.max(...files(path.join(root, 'src/renderer')).map(file => fs.statSync(file).mtimeMs));
  assert.ok(fs.statSync(renderer).mtimeMs >= newestSource, 'Renderer obsoleto; solicitar build al coordinador.');
}

function isolatedEnvironment(profile) {
  // Allow only runtime/toolchain location variables; never inherit agent tokens/auth paths.
  const allowed = /^(?:PATH|PATHEXT|SystemRoot|WINDIR|COMSPEC|SystemDrive|ProgramFiles|ProgramFiles\(x86\)|ProgramW6432|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|OS|LANG|LC_ALL)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
  const home = path.join(profile, 'home');
  const dirs = { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData/Roaming'), LOCALAPPDATA: path.join(home, 'AppData/Local'),
    TEMP: path.join(profile, 'tmp'), TMP: path.join(profile, 'tmp'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local/share'),
    CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, '.claude') };
  for (const directory of Object.values(dirs)) fs.mkdirSync(directory, { recursive: true });
  return { ...env, ...dirs, HOMEDRIVE: path.parse(home).root.slice(0, 2), HOMEPATH: home.slice(2), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'), GIT_TERMINAL_PROMPT: '0',
    ORBITA_SPLIT_NODE: process.execPath, ORBITA_SPLIT_PROFILE: profile, ORBITA_SPLIT_REPORT: report, ORBITA_SPLIT_RUN_ID: runId };
}

async function phase(stage, env) {
  const timeout = Number(process.env.ORBITA_SPLIT_TIMEOUT_MS ?? 240000);
  assert.ok(Number.isInteger(timeout) && timeout >= 30000 && timeout <= 600000, 'Timeout entre 30000 y 600000 ms.');
  const started = Date.now();
  const stdout = fs.createWriteStream(path.join(report, `${stage}-stdout.log`), { flags: 'wx' });
  const stderr = fs.createWriteStream(path.join(report, `${stage}-stderr.log`), { flags: 'wx' });
  const child = spawn(require('electron'), [entry], { cwd: root, env: { ...env, ORBITA_SPLIT_STAGE: stage }, windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] });
  let timedOut = false, forced = false, spawnError = null, hardTimer;
  const logFailure = error => {
    spawnError = `No se pudo guardar log: ${error.message}`;
    fs.writeFileSync(path.join(report, 'stop-request.txt'), spawnError);
    console.error(spawnError);
  };
  stdout.on('error', logFailure); stderr.on('error', logFailure);
  child.stdout.on('data', data => { stdout.write(data); process.stdout.write(data); });
  child.stderr.on('data', data => { stderr.write(data); process.stderr.write(data); });
  const timer = setTimeout(() => {
    timedOut = true;
    fs.writeFileSync(path.join(report, 'stop-request.txt'), `timeout ${stage} ${new Date().toISOString()}`);
    console.error('Timeout: se solicita cierre coordinado al harness propio.');
    hardTimer = setTimeout(() => {
      if (child.exitCode !== null || !child.pid) return;
      forced = true;
      // Emergency only: terminate exactly the tree spawned by this runner, never by image name.
      execFile(path.join(process.env.SystemRoot, 'System32/taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, error => { if (error) console.error('No se pudo terminar el árbol propio:', error.message); });
    }, 20000);
  }, timeout);
  child.on('error', error => { spawnError = error.message; });
  const exit = await new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
  clearTimeout(timer); clearTimeout(hardTimer);
  await Promise.all([new Promise(resolve => stdout.end(resolve)), new Promise(resolve => stderr.end(resolve))]);
  let value, reportError = null;
  try {
    const file = path.join(report, `${stage}.json`);
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(fs.statSync(file).mtimeMs >= started, 'Reporte fresco.');
    assert.equal(value.runId, runId); assert.equal(value.stage, stage);
    if (stage === 'agent' && value.status === 'unavailable') {
      assert.equal(value.optionalUnavailable, true); assert.equal(value.agentEvidence?.availability, 'not-installed');
      assert.deepEqual(value.agentEvidence.candidates, []);
      throw new Error('Optional unavailable: Codex no instalado; no se declara aprobación del caso real.');
    }
    assert.equal(value.status, 'passed');
    assert.ok(Date.parse(value.startedAt) >= started - 1000 && Date.parse(value.finishedAt) >= Date.parse(value.startedAt));
    assert.equal(value.drained, true); assert.equal(value.coordinatedClose, true); assert.equal(value.closeSubmissionSeen, true); assert.equal(value.sessions, 0);
    assert.ok(Object.values(value.git).every(count => count === 0));
    assert.deepEqual(value.consoleErrors, []);
    for (const name of required[stage]) assert.ok(value.checks.some(check => check.name === name), `Falta evidencia ${name}`);
    if (stage === 'restore') assert.ok(value.checks.some(check => ['gitbash-observed-cwd', 'gitbash-unavailable'].includes(check.name)), 'Falta resultado explícito Git Bash.');
    assert.ok(value.screenshots.length > 0, 'Falta captura útil.');
    for (const name of value.screenshots) {
      assert.equal(path.basename(name), name);
      const image = fs.readFileSync(path.join(report, name));
      assert.ok(image.length > 1024 && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `PNG inválido: ${name}`);
    }
  } catch (error) { reportError = error.message; }
  const result = { stage, ...exit, timedOut, forced, spawnError, reportError, elapsedMs: Date.now() - started,
    optionalUnavailable: stage === 'agent' && value?.status === 'unavailable' && value?.agentEvidence?.availability === 'not-installed',
    passed: exit.code === 0 && !timedOut && !spawnError && !reportError };
  fs.writeFileSync(path.join(report, `${stage}-exit.json`), JSON.stringify(result, null, 2));
  return result;
}

const nativeCases = {
  'test:directories': { source: 'directory-desktop', success: 'Selector: PowerShell real', drain: 'directories', timeout: 100000 },
  'test:terminal-usability': { source: 'terminal-usability-desktop', success: 'Terminales: entrada nativa', drain: 'terminal-usability', timeout: 140000 },
  'test:workspace-terminal': { source: 'workspace-terminal-desktop', success: 'Workspace: cuatro PTY reales', drain: 'workspace-terminal', timeout: 130000 },
};

async function nativeRegressions() {
  const single = process.argv.indexOf('--regression');
  const scripts = single === -1 ? Object.keys(nativeCases) : [process.argv[single + 1]];
  for (const script of scripts) assert.ok(Object.hasOwn(nativeCases, script), `Regresión no autorizada: ${script}`);
  const npmCli = process.env.npm_execpath;
  assert.ok(npmCli && path.isAbsolute(npmCli), 'Invocar mediante npm run test:split-panes:desktop -- --regressions');
  assert.ok(fs.statSync(approved).isDirectory());
  report = fs.mkdtempSync(path.join(approved, 'orbita-native-regressions-'));
  console.log(`Regresiones: evidencia de este intento ${report}`);
  preflight();
  const results = [];
  for (const script of scripts) {
    const spec = nativeCases[script];
    const source = path.join(root, `tests/${spec.source}.cts`), compiled = path.join(root, `dist/desktop/tests/${spec.source}.cjs`);
    assert.ok(fs.statSync(compiled).mtimeMs >= fs.statSync(source).mtimeMs, `Falta build desktop de ${spec.source}`);
    const directory = path.join(report, spec.drain); fs.mkdirSync(directory);
    const profile = path.join(directory, 'sandbox'); fs.mkdirSync(profile);
    const artifacts = path.join(directory, 'artifacts'); fs.mkdirSync(artifacts);
    const env = { ...isolatedEnvironment(profile), ORBITA_DESKTOP_REPORT: artifacts };
    const stdout = fs.createWriteStream(path.join(directory, 'stdout.log'), { flags: 'wx' });
    const stderr = fs.createWriteStream(path.join(directory, 'stderr.log'), { flags: 'wx' });
    let text = '', error = null, timedOut = false, forced = false, hardTimer;
    const began = Date.now();
    console.log(`Ejecutando npm run ${script}`);
    const child = spawn(process.execPath, [npmCli, 'run', script], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    stdout.on('error', failure => { error = failure.message; }); stderr.on('error', failure => { error = failure.message; });
    child.on('error', failure => { error = failure.message; });
    child.stdout.on('data', data => { text = (text + data).slice(-65536); stdout.write(data); process.stdout.write(data); });
    child.stderr.on('data', data => { stderr.write(data); process.stderr.write(data); });
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(`Timeout de ${script}; se termina únicamente su árbol propio.`);
      if (child.pid && child.exitCode === null) {
        forced = true;
        execFile(path.join(process.env.SystemRoot, 'System32/taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, failure => { if (failure) console.error(failure.message); });
      }
      hardTimer = setTimeout(() => { if (child.exitCode === null) child.kill(); }, 10000);
    }, spec.timeout);
    const exit = await new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
    clearTimeout(timer); clearTimeout(hardTimer);
    await Promise.all([new Promise(resolve => stdout.end(resolve)), new Promise(resolve => stderr.end(resolve))]);
    const assertions = text.includes(spec.success), drained = text.includes(`Native shutdown/drain: ${spec.drain}; sessions=0`);
    const passed = exit.code === 0 && !exit.signal && assertions && drained && !error && !timedOut;
    const result = { script, ...exit, assertions, drained, timedOut, forced, error, passed, elapsedMs: Date.now() - began, directory };
    results.push(result);
    fs.writeFileSync(path.join(directory, 'exit.json'), JSON.stringify(result, null, 2));
    fs.writeFileSync(path.join(report, 'run.json'), JSON.stringify({ runId, startedAt, finishedAt: new Date().toISOString(), status: results.every(item => item.passed) && results.length === scripts.length ? 'passed' : 'failed',
      environment: { platform: process.platform, arch: process.arch, node: process.version, windows: require('node:os').release(), electron: require('electron/package.json').version }, results }, null, 2));
    console.log(`${passed ? 'PASS' : 'FAIL'} npm run ${script}: ${directory}`);
    if (!passed) { process.exitCode = 1; break; }
  }
}

async function run() {
  if (process.argv.includes('--regressions') || process.argv.includes('--regression')) return nativeRegressions();
  assert.ok(fs.statSync(approved).isDirectory(), 'Temporal aprobado debe existir.');
  report = fs.mkdtempSync(path.join(approved, 'orbita-split-panes-'));
  console.log(`Split panes: evidencia de este intento ${report}`);
  fs.writeFileSync(path.join(report, 'run.json'), JSON.stringify({ runId, startedAt, status: 'preflight', root }, null, 2));
  preflight();
  const agentOnly = process.argv.includes('--agent-only');
  const phases = [];
  if (!agentOnly) {
    const profile = path.join(report, 'profile'); fs.mkdirSync(profile);
    const env = isolatedEnvironment(profile);
    phases.push(await phase('primary', env));
    if (phases[0].passed) phases.push(await phase('restore', env));
  }
  if (agentOnly || phases.every(item => item.passed)) {
    const agentProfile = path.join(report, 'profile-agent'); fs.mkdirSync(agentProfile);
    phases.push(await phase('agent', isolatedEnvironment(agentProfile)));
  }
  const passed = phases.length === (agentOnly ? 1 : 3) && phases.every(phase => phase.passed);
  fs.writeFileSync(path.join(report, 'run.json'), JSON.stringify({ runId, startedAt, finishedAt: new Date().toISOString(), status: passed ? 'passed' : 'failed',
    environment: { platform: process.platform, arch: process.arch, node: process.version }, root, agentOnly, phases }, null, 2));
  console.log(`${passed ? 'PASS' : 'FAIL'} Split panes: ${report}`);
  if (!passed) process.exitCode = 1;
}
run().catch(error => {
  console.error(error);
  if (report) {
    const failure = { runId, startedAt, finishedAt: new Date().toISOString(), status: 'failed', root, error: error.stack };
    fs.writeFileSync(path.join(report, 'runner-error.json'), JSON.stringify(failure, null, 2));
    fs.writeFileSync(path.join(report, 'run.json'), JSON.stringify(failure, null, 2));
  }
  process.exitCode = 1;
});
