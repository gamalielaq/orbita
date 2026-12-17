// Run with Node; starts the real desktop application with an isolated profile.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launch, until } = require('./release-desktop.cjs');

async function run() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'Órbita CLI '));
  const cwd = path.join(profile, 'Carpeta con espacios');
  const pkg = path.join(profile, 'node_modules', '@openai', 'codex');
  let desktop;
  const target = process.argv[2] ? path.resolve(process.argv[2]) : null;
  const open = () => launch(profile, false, target ?? require('electron'), target ? [] : [path.resolve(__dirname, '..')]);
  try {
    await fs.mkdir(cwd);
    await fs.mkdir(path.join(pkg, 'bin'), { recursive: true });
    const wrapper = path.join(profile, 'codex.cmd');
    const entry = path.join(pkg, 'bin', 'codex.js');
    await fs.writeFile(wrapper, '@exit /b 99'); // Failure if ever executed.
    await fs.writeFile(path.join(pkg, 'package.json'), JSON.stringify({ name: '@openai/codex', bin: { codex: 'bin/codex.js' } }));
    await fs.writeFile(entry, `console.log(JSON.stringify({cwd:process.cwd(),entry:process.argv[1],argc:process.argv.length}));process.stdin.on('data',d=>{if(d.includes('salir'))process.exit(17);});`);
    await fs.writeFile(path.join(profile, 'terminal-agents.json'), JSON.stringify({ schemaVersion: 1, paths: { codex: wrapper, pi: path.join(profile, 'ausente.exe') }, agent: 'codex', profile: 'powershell' }));
    await fs.writeFile(path.join(profile, 'workspace.json'), JSON.stringify({ schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null, camera: { x: 0, y: 0, scale: 1 }, windows: [], defaultTerminal: { profile: 'powershell', cwd } }));
    desktop = await open();
    const js = desktop.evaluate;
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const frames = () => js(`[...document.querySelectorAll('orbita-terminal-view[data-session-id]')].map(e=>e.dataset.sessionId)`);
    await until(() => js(`!!document.querySelector('button[title="Lanzar agente CLI"]')`), Boolean, 'lanzador visible');
    const check = await js('window.desktop.terminal.agents.list()');
    assert.equal(check.value.agents.find(agent => agent.id === 'pi').available, false);
    await js(`window.cliOutput = {}; window.desktop.terminal.onData(e=>{window.cliOutput[e.id]=(window.cliOutput[e.id]??'')+e.data}); true`);
    const start = async count => {
      await click('button[title="Lanzar agente CLI"]');
      await until(() => js(`!!document.querySelector('orbita-agent-launch-dialog button[type=submit]:not(:disabled)')`), Boolean, 'lanzador listo');
      await click('orbita-agent-launch-dialog button[type=submit]');
      return until(frames, ids => ids.length === count, 'PTY nueva');
    };
    const [first] = await start(1);
    const [, second] = await start(2);
    assert.notEqual(first, second);
    for (const id of [first, second]) {
      const expected = JSON.stringify({ cwd, entry, argc: 2 });
      await until(() => js(`window.cliOutput[${JSON.stringify(id)}] ?? ''`), text => text.includes(expected), 'argv/cwd reales');
    }
    await js(`window.desktop.terminal.write(${JSON.stringify(first)},${JSON.stringify('salir\r')})`);
    await until(() => js(`document.querySelector('orbita-terminal-view .terminal-view-status').textContent`), text => text.includes('código 17'), 'salida real');
    assert.ok((await frames()).includes(second));
    await click('.workspace-switch-trigger');
    await js(`{const el = document.querySelector('#workspace-name-input'); el.value='Otra área'; el.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await click('.workspace-switch-panel button[type=submit]');
    await until(() => js(`document.querySelector('.workspace-slot:not([inert])')?.dataset.workspaceId`), id => !!id && id !== 'principal', 'cambio de workspace');
    assert.ok((await frames()).includes(second));
    await desktop.close(); desktop = null;
    desktop = await open();
    await desktop.evaluate(`document.querySelector('.workspace-switch-trigger').click()`);
    await desktop.evaluate(`[...document.querySelectorAll('.workspace-choice')].find(e=>e.textContent.includes('Principal')).click()`);
    await until(() => desktop.evaluate(`document.querySelectorAll('orbita-terminal-view .terminal-profile-button').length`), count => count === 2, 'restauración sin arranque automático');
    assert.deepEqual(await desktop.evaluate(`[...document.querySelectorAll('orbita-terminal-view[data-session-id]')].map(e=>e.dataset.sessionId)`), []);
    console.log('F17: fixture npm con argv/cwd reales, 2 PTY, exit 17, workspace y restauración manual.');
  } finally {
    if (desktop) await desktop.close().catch(() => {});
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
