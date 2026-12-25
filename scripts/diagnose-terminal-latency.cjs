// Isolated desktop diagnostic: measures frame creation and PTY startup separately.
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { launch, until } = require('../tests/release-desktop.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-terminal-latency-'));
  let desktop;
  try {
    desktop = await launch(profile, false, require('electron'), [root]);
    const evaluate = expression => desktop.evaluate(expression);
    await evaluate("window.__terminalDiagnostics=[];const original=console.error;console.error=(...args)=>{window.__terminalDiagnostics.push(args.map(arg=>arg?.stack??String(arg)).join(' ').slice(0,1800));original(...args)}");
    await evaluate("document.querySelector('.workspace-switch-trigger').click()");
    await until(() => evaluate("!!document.querySelector('.workspace-new')"), Boolean, 'selector de espacios', 5000);
    const canCreate = await evaluate("!document.querySelector('.workspace-new').disabled");
    if (!canCreate) throw new Error('El perfil temporal no permite crear espacios.');
    await evaluate("document.querySelector('.workspace-new').click()");
    await until(() => evaluate("!!document.querySelector('dialog.launcher[open]')"), Boolean, 'nuevo espacio', 5000);
    await evaluate("document.querySelector('dialog.launcher .workspace-blank').click()");
    await until(() => evaluate("document.querySelector('.workspace-switch-trigger')?.textContent.includes('Espacio en blanco')"), Boolean, 'espacio creado', 5000);
    await evaluate("document.querySelector('.workspace-switch-trigger').click()");
    await until(() => evaluate("!!document.querySelector('.workspace-choice')"), Boolean, 'lista de espacios', 5000);
    await evaluate("[...document.querySelectorAll('.workspace-choice')].find(button=>button.innerText.includes('Principal'))?.click()");
    await until(() => evaluate('!!document.querySelector(\'button[title="Nueva terminal"]\')'),
      Boolean, 'botón de terminal', 5000);
    await until(() => evaluate('document.querySelector(\'button[title="Nueva terminal"]\')?.disabled'),
      disabled => disabled === false, 'espacio listo', 5000).catch(async error => {
        console.log(JSON.stringify(await evaluate("({body:document.body.innerText.slice(0,1200),slots:[...document.querySelectorAll('.workspace-slot')].map(slot=>({id:slot.dataset.workspaceId,inert:slot.hasAttribute('inert'),viewportInert:slot.querySelector('workspace-viewport')?.hasAttribute('inert')})),header:document.querySelector('.shell-new-terminal')?.outerHTML,errors:window.__terminalDiagnostics.slice(0,2)})")));
        throw error;
      });
    const frames = '.workspace-slot:not([inert]) spatial-window-frame';
    const terminals = '.workspace-slot:not([inert]) orbita-terminal-view';
    const startCount = await evaluate(`document.querySelectorAll(${JSON.stringify(frames)}).length`);
    for (let index = 1; index <= 3; index++) {
      const started = Date.now();
      await evaluate('document.querySelector(\'button[title="Nueva terminal"]\').click()');
      const clickMs = Date.now() - started;
      await until(() => evaluate(`document.querySelectorAll(${JSON.stringify(frames)}).length`),
        count => count >= startCount + index, 'marco de terminal', 30000);
      const frameMs = Date.now() - started;
      await until(() => evaluate(`document.querySelectorAll(${JSON.stringify(terminals)}).length`),
        count => count >= startCount + index, 'vista de terminal', 30000);
      const viewMs = Date.now() - started;
      const session = await until(() => evaluate(`document.querySelectorAll(${JSON.stringify(terminals)})[${startCount + index - 1}]?.dataset.sessionId`),
        Boolean, 'sesión PTY', 30000);
      const ptyMs = Date.now() - started;
      console.log(JSON.stringify({ index, clickMs, frameMs, viewMs, ptyMs, sessionCreated: !!session }));
    }
    const selection = await evaluate("document.querySelector('.assistant-selection')?.innerText ?? ''");
    await evaluate("document.querySelector('.assistant-selection').click()");
    const agents = await until(() => evaluate("[...document.querySelectorAll('.assistant-selector .assistant-agent')].map(button=>button.innerText)"),
      entries => entries.length > 0, 'inventario automático', 30000);
    const errors = await evaluate('window.__terminalDiagnostics');
    assert.ok(selection.includes('Seleccionar agente y modelo'));
    assert.ok(agents.some(entry => entry.includes('Codex')));
    assert.ok(!errors.some(error => error.includes('NG0600')), 'Angular no debe escribir Signals durante un computed');
    console.log(JSON.stringify({ selection, agents, angularErrors: errors.length }));
    await desktop.close();
    desktop = undefined;
  } finally {
    if (desktop) await desktop.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
