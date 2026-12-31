const { readCatalog } = require('../dist/desktop/tests/read-catalog.cjs');
// Real executable, no Electron test entry point and no test IPC in production.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const exe = path.resolve(process.argv[2] || '');
const report = path.resolve(process.argv[3] || 'dist/release-validation/packaged');
let child, socket, currentApp;
async function until(read, check, label, timeout = 45000) {
  let value;
  for (const end = Date.now() + timeout; Date.now() < end;) {
    value = await read(); if (check(value)) return value; await delay(100);
  }
  throw new Error(label + ': ' + JSON.stringify(value));
}
async function launch(profile, defaultProfile = false, executable = exe, entryArgs = [], extraEnv = {}) {
  const server = net.createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port; await new Promise(resolve => server.close(resolve));
  if (!defaultProfile) await fs.mkdir(path.join(profile, 'shell-roaming'), { recursive: true });
  const env = { ...process.env, ...(!defaultProfile ? { APPDATA: path.join(profile, 'shell-roaming') } : {}), ...extraEnv };
  if (process.env.ORBITA_RELEASE_NO_NODE === '1') env.PATH = [path.join(process.env.SystemRoot, 'System32'), path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0')].join(';');
  child = spawn(executable, [...entryArgs, '--workspace', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(!defaultProfile ? ['--user-data-dir=' + profile] : []), '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port], { stdio: ['ignore', 'ignore', 'pipe'], env });
  let stderr = '';
  child.stderr.on('data', data => {
    stderr = (stderr + data).slice(-4096);
    if (require.main === module) fs.appendFile(path.join(report, 'electron.log'), data).catch(() => {});
  });
  const target = await until(async () => {
    if (child.exitCode !== null) throw new Error(`Electron terminó (${child.exitCode}): ${stderr}`);
    return fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => []);
  }, targets => targets.some(t => t.url.startsWith('workspace://app/')), 'CDP / UI local').catch(error => {
    child.kill();
    throw new Error(`${error.message}\n${stderr}`);
  });
  socket = new WebSocket(target.find(t => t.url.startsWith('workspace://app/')).webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0; const pending = new Map();
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); if (data.id && pending.has(data.id)) { const { resolve, reject, timer } = pending.get(data.id); pending.delete(data.id); clearTimeout(timer); data.error ? reject(new Error(JSON.stringify(data.error))) : resolve(data.result); } });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 30000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  await send('Page.bringToFront');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
  await until(() => evaluate('!!document.querySelector("workspace-viewport:not([inert])")'), Boolean, 'Angular hidratado');
  const ownedChild = child, ownedSocket = socket;
  return { send, evaluate, async close() {
    const exited = ownedChild.exitCode !== null ? Promise.resolve(ownedChild.exitCode)
      : new Promise(resolve => ownedChild.once('exit', (code, signal) => resolve(code ?? signal)));
    let timer;
    try {
      await evaluate('window.close()').catch(() => {});
      const code = await Promise.race([exited, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('El ejecutable no terminó al cerrar')), 15000); })]);
      assert.equal(code, 0, 'el ejecutable debe terminar limpiamente, no solo completar las aserciones');
    } finally { clearTimeout(timer); ownedSocket.close(); }
  } };
}
async function run() {
  await fs.mkdir(report, { recursive: true });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-release-'));
  const manual = path.join(profile, 'manual ñ'); const visual = path.join(manual, 'visual'); const missing = path.join(profile, 'eliminado');
  await Promise.all([fs.mkdir(visual, { recursive: true }), fs.mkdir(missing)]);
  const open = () => launch(profile, false, exe, process.env.ORBITA_RELEASE_ENTRY ? [path.resolve(process.env.ORBITA_RELEASE_ENTRY)] : []);
  let app = currentApp = await open();
  const evalJs = (...args) => app.evaluate(...args);
  const version = await evalJs('window.desktop.getVersion()');
  assert.equal(version, process.env.ORBITA_EXPECTED_VERSION ?? require('../package.json').version);
  assert.deepEqual(await evalJs('[typeof require,typeof process,location.origin]'), ['undefined', 'undefined', 'workspace://app']);
  const frames = () => evalJs(`[...document.querySelectorAll('spatial-window-frame')].map(e=>({id:e.dataset.windowId,session:e.querySelector('orbita-terminal-view').dataset.sessionId,title:e.querySelector('.window-title-label').textContent.trim(),running:e.querySelector('.terminal-view-status').textContent.includes('En ejecución')}))`);
  const disk = async () => {
    const collection = await readCatalog(profile);
    if (collection) return collection.workspaces.find(entry => entry.layout.id === collection.activeId)?.layout ?? null;
    return fs.readFile(path.join(profile, 'workspace.json'), 'utf8').then(JSON.parse).catch(() => null);
  };
  for (const shell of ['powershell', 'powershell', 'cmd', 'powershell']) {
    await evalJs(`(()=>{const e=document.querySelector('select[aria-label="Shell de nuevas terminales"]');e.value=${JSON.stringify(shell)};e.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('button[title="Nueva terminal"]').click()})()`);
    await delay(180);
  }
  const initial = await until(frames, value => value.length === 4 && value.every(f => f.running), 'cuatro PTY reales');
  const write = async (index, command) => { const result = await evalJs(`window.desktop.terminal.write(${JSON.stringify(initial[index].session)},${JSON.stringify(command + '\r')})`); assert.equal(result.ok, true); };
  const state = index => evalJs(`window.desktop.terminal.getState(${JSON.stringify(initial[index].session)})`);
  const psLiteral = text => "'" + text.replaceAll("'", "''") + "'";
  await write(0, 'Set-Location -LiteralPath ' + psLiteral(manual));
  await write(1, 'Set-Location -LiteralPath ' + psLiteral(manual));
  await write(2, 'cd /d "' + manual + '"');
  await write(3, 'Set-Location -LiteralPath ' + psLiteral(missing));
  for (let i = 0; i < 4; i++) await until(() => state(i), result => result.ok && result.value.cwd === (i === 3 ? missing : manual), 'cwd manual confirmado ' + i);
  const geometry = () => evalJs(`(()=>{const e=document.querySelector('spatial-window-frame:last-of-type');return {x:parseFloat(e.style.left),y:parseFloat(e.style.top),width:parseFloat(e.style.width),height:parseFloat(e.style.height)}})()`);
  const gesture = async (point, dx, dy) => {
    await app.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await delay(80);
    await app.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + dx, y: point.y + dy, button: 'left', buttons: 1 });
    await delay(80);
    await app.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x + dx, y: point.y + dy, button: 'left', clickCount: 1 });
    await delay(100);
  };
  const priorGeometry = await geometry();
  const grip = await evalJs(`(()=>{const r=document.querySelector('spatial-window-frame:last-of-type .spatial-window-grip').getBoundingClientRect();return {x:r.left+100,y:r.top+15}})()`);
  await gesture(grip, 30, 20);
  await until(geometry, value => value.x !== priorGeometry.x && value.y !== priorGeometry.y, 'arrastrar marco instalado');
  const moved = await geometry();
  const edge = await evalJs(`(()=>{const r=document.querySelector('spatial-window-frame:last-of-type').getBoundingClientRect();return {x:r.left-3,y:r.top-3}})()`);
  await gesture(edge, -30, -20);
  await until(geometry, value => value.width > moved.width && value.height > moved.height, 'resize exterior instalado');
  await evalJs(`document.querySelector(${JSON.stringify(`spatial-window-frame[data-window-id="${initial[2].id}"] .xterm-helper-textarea`)}).focus({preventScroll:true})`);
  await app.send('Input.insertText', { text: 'echo RELEASE-NATIVE-INPUT' });
  await app.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await app.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await until(() => evalJs(`document.querySelector(${JSON.stringify(`spatial-window-frame[data-window-id="${initial[2].id}"]`)}).innerText`), text => text.includes('RELEASE-NATIVE-INPUT'), 'entrada nativa xterm instalada');
  await write(2, 'exit');
  await until(frames, value => !value[2].running, 'salida natural CMD conserva marco');
  const owner = `spatial-window-frame[data-window-id="${initial[1].id}"]`;
  // Use the real floating selector to choose a child; no fake directory confirmation.
  await until(() => evalJs(`!!document.querySelector(${JSON.stringify(owner + ' .directory-trigger')})`), Boolean, 'breadcrumb');
  await evalJs(`document.querySelector(${JSON.stringify(owner + ' .directory-trigger')}).click()`);
  await until(() => evalJs(`!![...document.querySelectorAll('.directory-menu .directory-entry')].find(e=>e.title===${JSON.stringify(visual)} && !e.disabled) && !document.querySelector('.directory-menu [role=status]')`), Boolean, 'opción visual inmediata');
  await evalJs(`[...document.querySelectorAll('.directory-menu .directory-entry')].find(e=>e.title===${JSON.stringify(visual)}).click()`);
  await until(() => state(1), result => result.ok && result.value.cwd === visual, 'cwd del selector confirmado');
  await until(() => evalJs(`document.querySelector('.directory-exploring')?.title===${JSON.stringify(visual)} && document.activeElement===document.querySelector('.directory-menu input')`), Boolean, 'explorador sigue abierto con filtro enfocado');
  await app.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await app.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(() => evalJs(`!document.querySelector('.directory-menu') && document.activeElement===document.querySelector(${JSON.stringify(owner + ' .terminal-emulator .xterm-helper-textarea')})`), Boolean, 'selector inmediato devuelve foco a su xterm');
  assert.equal((await state(0)).value.cwd, manual, 'cwd vecino conservado');
  assert.equal((await frames())[1].session, initial[1].session, 'selector no recrea la PTY');
  await evalJs(`document.querySelector('button[title="Acercar"]').click();document.querySelector('.workspace-viewport').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))`);
  await until(disk, value => value?.windows.length === 4 && value.windows[1].terminal.cwd === visual && value.windows[2].terminal.cwd === manual, 'autosave con cwd real');
  const before = await disk();
  const screenshot = await app.send('Page.captureScreenshot'); await fs.writeFile(path.join(report, 'running.png'), Buffer.from(screenshot.data, 'base64'));
  // Actual available agent binary, version only: never start/resume authenticated conversations.
  await write(0, 'codex.cmd --version');
  const output = () => evalJs(`[...document.querySelectorAll(${JSON.stringify(`spatial-window-frame[data-window-id="${initial[0].id}"] .xterm-rows > div`)})].map(e=>e.textContent).join('\\n')`);
  let codex = false; try { await until(output, text => /codex-cli\s+\d/i.test(text), 'Codex --version', 12000); codex = true; } catch { /* Optional installed agent; report unavailable. */ }
  await write(1, 'opencode --version');
  const cliOutput = () => evalJs(`[...document.querySelectorAll(${JSON.stringify(`spatial-window-frame[data-window-id="${initial[1].id}"] .xterm-rows > div`)})].map(e=>e.textContent).join('\\n')`);
  let opencode = false; try { await until(cliOutput, text => /(?:^|\n)\s*\d+\.\d+\.\d+\s*(?:\n|$)/.test(text), 'OpenCode --version', 12000); opencode = true; } catch { /* Report, do not install agents. */ }
  await delay(500);
  const pidFile = path.join(profile, 'fixture.pid');
  const fixture = `[IO.File]::WriteAllText(${psLiteral(pidFile)},[string]$PID);[Console]::Write(([string][char]27+'[?1049h'));[Console]::WriteLine('RELEASE-CLI-FIXTURE');$null=[Console]::ReadLine()`;
  await write(0, 'powershell.exe -NoLogo -NoProfile -EncodedCommand ' + Buffer.from(fixture, 'utf16le').toString('base64'));
  const fixturePid = Number(await until(() => fs.readFile(pidFile, 'utf8').catch(() => ''), Boolean, 'CLI interactiva hija'));
  await app.close();
  await delay(1200);
  const stillRunning = execFileSync(path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-Command', `if(Get-Process -Id ${fixturePid} -ErrorAction SilentlyContinue){'alive'}`], { encoding: 'utf8' }).trim();
  assert.equal(stillRunning, '', 'cerrar termina la CLI hija propia');
  const saved = await disk();
  assert.deepEqual(saved.windows.map(w => w.terminal.cwd), [manual, visual, manual, missing]);
  await fs.rmdir(missing);
  app = currentApp = await open();
  const restored = await until(frames, value => value.length === 4 && value.filter(f => f.running).length === 3, 'recuperación aislando cwd inexistente');
  assert.deepEqual(restored.map(f => f.id), initial.map(f => f.id));
  assert.deepEqual(restored.map(f => f.title), initial.map(f => f.title));
  assert.ok(restored.slice(0, 3).every((f, i) => f.session !== initial[i].session));
  const after = await disk();
  for (const key of ['camera', 'defaultTerminal', 'activeId']) assert.deepEqual(after[key], saved[key]);
  assert.deepEqual(after.windows, saved.windows);
  const freshOutput = await output(); assert.ok(!/codex-cli\s+\d/i.test(freshOutput), 'no se repiten comandos');
  const repair = await evalJs('document.querySelectorAll(".terminal-repair").length'); assert.equal(repair, 1);
  await app.close();
  await fs.writeFile(path.join(report, 'results.json'), JSON.stringify({ exe, profile, version, platform: process.platform, arch: process.arch, fourPtys: true, manualCwdPowerShell: true, manualCwdCmd: true, visualCwd: true, newPtysOnRestore: true, noCommandReplay: true, missingCwdIsolated: true, layoutCameraProfilesPreserved: true, moveAndOutsideResize: true, cwdSurvivesNaturalShellExit: true, nativeXtermInput: true, httpHttpsBlockedInRenderer: true, codexVersion: codex, opencodeVersion: opencode, activeChildTerminated: true, externalNodeRemovedFromPath: process.env.ORBITA_RELEASE_NO_NODE === '1', saved }, null, 2));
  console.log('PASS', report, 'profile:', profile);
}
module.exports = { launch, until };
if (require.main === module) run().catch(async error => { console.error(error); if (currentApp && child?.exitCode === null) {
  try { const diagnostic = await currentApp.evaluate(`({hidden:document.hidden,focus:document.hasFocus(),visibility:document.visibilityState,body:document.body.innerText,menus:document.querySelectorAll('orbita-directory-picker').length})`); await fs.writeFile(path.join(report, 'failure.json'), JSON.stringify(diagnostic,null,2)); const image=await currentApp.send('Page.captureScreenshot');await fs.writeFile(path.join(report,'failure.png'),Buffer.from(image.data,'base64')); } catch {}
} if (currentApp && child?.exitCode === null) await currentApp.close().catch(() => {}); if (socket) socket.close(); if (child && child.exitCode === null) { /* Only this harness-owned process. */ child.kill(); } process.exitCode = 1; });
