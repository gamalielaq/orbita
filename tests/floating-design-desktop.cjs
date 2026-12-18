// Real application, isolated userData, public UI/bridge and native Chromium geometry.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launch, until } = require('./release-desktop.cjs');

async function run() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-floating-'));
  const folder = path.join(profile, 'orbita-runtime');
  const report = path.resolve('dist/floating-design');
  let desktop;
  await fs.mkdir(report, { recursive: true });
  await fs.rm(path.join(report, 'results.json'), { force: true });
  const evidence = { passed: false, captures: [], checks: {} };
  try {
    await fs.mkdir(folder);
    const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=Orbita Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd: folder, windowsHide: true, encoding: 'utf8' });
    git('init', '-b', 'main');
    await fs.writeFile(path.join(folder, 'fixture.txt'), 'Repositorio temporal de validación visual.');
    git('add', 'fixture.txt'); git('commit', '-m', 'fixture'); git('branch', 'feature/layout');
    const projectId = randomUUID();
    await fs.writeFile(path.join(profile, 'projects.json'), JSON.stringify({ schemaVersion: 1, revision: 0,
      projects: [{ id: projectId, name: 'Órbita Runtime', directory: folder }], activeProjectId: projectId, bindings: [] }));
    await fs.writeFile(path.join(profile, 'workspace.json'), JSON.stringify({ schemaVersion: 1, id: 'principal', name: 'Core Systems', activeId: null,
      windows: [], camera: { x: 0, y: 0, scale: 1 }, defaultTerminal: { profile: 'powershell', cwd: folder } }));
    desktop = await launch(profile, false, require('electron'), [path.resolve(__dirname, '..')]);
    await desktop.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const js = desktop.evaluate;
    const click = async selector => {
      await until(() => js(`!!document.querySelector(${JSON.stringify(selector)}) && !document.querySelector(${JSON.stringify(selector)}).disabled`), Boolean, selector);
      await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    };
    const settle = () => js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    const capture = async name => {
      await settle();
      const image = await desktop.send('Page.captureScreenshot');
      await fs.writeFile(path.join(report, name + '.png'), Buffer.from(image.data, 'base64'));
      evidence.captures.push(name);
    };
    const sessions = () => js(`[...document.querySelectorAll('orbita-terminal-view[data-session-id]')].map(e=>e.dataset.sessionId)`);
    const active = '.workspace-slot:not([inert])';
    const state = id => js(`window.desktop.terminal.getState(${JSON.stringify(id)}).then(r=>r.value)`);
    const colors = () => js(`({canvas:getComputedStyle(document.querySelector('.canvas-background')).backgroundColor,accent:getComputedStyle(document.documentElement).getPropertyValue('--orbita-accent').trim()})`);
    await js(`window.visualErrors=[];addEventListener('error',e=>window.visualErrors.push(e.message));addEventListener('unhandledrejection',e=>window.visualErrors.push(String(e.reason)));addEventListener('securitypolicyviolation',e=>window.visualErrors.push(e.violatedDirective));`);
    await until(() => js(`document.querySelector('.branch-current')?.textContent`), value => value === 'main', 'rama real en cabecera');
    assert.equal(await js(`document.querySelectorAll('.shell-title .workspace-switch-trigger').length`), 1);
    assert.equal(await js(`document.querySelectorAll('.shell-assistant,.shell-search,.shell-title [aria-disabled="true"]').length`), 0);
    assert.equal(await js(`document.querySelector('.shell-title').getBoundingClientRect().height`), 48);
    assert.equal(await js(`document.querySelector('workspace-viewport').getBoundingClientRect().left`), 0, 'lienzo full-bleed');
    assert.equal((await colors()).canvas, 'rgb(3, 4, 6)');
    await capture('01-empty');
    await click('.shell-title button[title="Nueva terminal"]');
    await until(sessions, ids => ids.length === 1, 'terminal desde cabecera');
    await click('.shell-title button[title="Nueva terminal"]');
    const ids = await until(sessions, ids => ids.length === 2, 'dos sesiones reales');
    await until(() => js(`document.querySelectorAll('.directory-crumbs').length`), count => count === 2, 'prompts nativos');
    await js(`window.visualNative=[...document.querySelectorAll('.terminal-emulator .xterm')];window.visualOutput={};window.desktop.terminal.onData(e=>window.visualOutput[e.id]=(window.visualOutput[e.id]??'')+e.data);`);
    for (const [index, id] of ids.entries()) {
      assert.ok((await state(id)).status === 'running');
      await js(`window.desktop.terminal.write(${JSON.stringify(id)},${JSON.stringify(`Write-Output 'TERMINAL-${index + 1}-LIVE'\r`)})`);
      await until(() => js(`window.visualOutput[${JSON.stringify(id)}]??''`), text => text.includes(`TERMINAL-${index + 1}-LIVE`), 'salida nativa');
    }
    const geometry = await js(`JSON.stringify([...document.querySelectorAll('spatial-window-frame')].map(e=>[e.style.left,e.style.top,e.style.width,e.style.height]))`);
    await capture('02-workspace');
    await click('.workspace-switch-trigger');
    assert.equal(await js(`document.querySelector('#workspace-switch-panel').closest('.oui-popover') !== null`), true);
    const palette = await js(`(() => {
      const color=(selector,property='backgroundColor')=>getComputedStyle(document.querySelector(selector))[property];
      return {canvas:color('.canvas-background'),header:color('.shell-title'),terminal:color('.terminal-emulator .xterm-scrollable-element'),
        elevated:color('.terminal-frame .spatial-window-header'),popover:color('#workspace-switch-panel'),card:color('#workspace-switch-panel .overview'),
        selection:color('.workspace-choice[aria-current]'),text:color('application-shell','color'),muted:color('#workspace-switch-panel .path','color'),
        accent:color('.shell-new-terminal'),onAccent:color('.shell-new-terminal','color'),success:color('.window-header-status.is-running','color'),
        warning:getComputedStyle(document.documentElement).getPropertyValue('--orbita-warning').trim()};
    })()`);
    assert.deepEqual(palette, { canvas: 'rgb(3, 4, 6)', header: 'rgb(8, 9, 12)', terminal: 'rgb(12, 13, 17)', elevated: 'rgb(19, 21, 27)',
      popover: 'rgb(20, 22, 29)', card: 'rgb(27, 30, 39)', selection: 'rgb(34, 38, 49)', text: 'rgb(243, 245, 248)',
      muted: 'rgb(142, 150, 164)', accent: 'rgb(0, 205, 255)', onAccent: 'rgb(3, 19, 26)', success: 'rgb(110, 231, 183)', warning: '#FCD34D' });
    evidence.palette = palette;
    await desktop.send('DOM.enable'); await desktop.send('CSS.enable');
    const { root } = await desktop.send('DOM.getDocument');
    const { nodeId } = await desktop.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.shell-settings' });
    await desktop.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    await until(() => js(`getComputedStyle(document.querySelector('.shell-settings')).backgroundColor`), value => value === 'rgb(34, 38, 49)', 'hover con la superficie de selección');
    await desktop.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
    evidence.checks.hoverPalette = 'Chromium CSS :hover emulation';
    await capture('03-workspaces');
    await desktop.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-contrast', value: 'more' }] });
    await until(() => js(`getComputedStyle(document.querySelector('#workspace-switch-panel .path')).color`), value => value === 'rgb(175, 181, 190)', 'texto secundario de alto contraste');
    assert.equal(await js(`getComputedStyle(document.querySelector('.shell-status')).color`), 'rgb(175, 181, 190)', 'alto contraste también en utilidades de texto');
    evidence.checks.highContrastSecondary = true;
    await capture('03a-high-contrast');
    await desktop.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-contrast', value: 'no-preference' }] });
    await until(() => js(`getComputedStyle(document.querySelector('#workspace-switch-panel .path')).color`), value => value === 'rgb(142, 150, 164)', 'restaurar contraste normal');
    await js(`document.querySelector('.workspace-switch-trigger').style.cssText='position:fixed;bottom:2px;right:2px;top:auto;left:auto'`);
    await js(`window.dispatchEvent(new Event('resize'))`);
    await until(() => js(`(() => {
      const anchor = document.querySelector('.workspace-switch-trigger').getBoundingClientRect();
      const panel = document.querySelector('#workspace-switch-panel').getBoundingClientRect();
      return panel.bottom <= anchor.top && panel.left >= 7 && panel.top >= 7 && panel.right <= innerWidth - 7;
    })()`), Boolean, 'posición alternativa junto al borde inferior derecho');
    await js(`document.querySelector('.workspace-switch-trigger').removeAttribute('style')`);
    await js(`document.querySelector('.workspace-switch-trigger').click()`);
    await click('button[aria-label="Seleccionar rama Git"]');
    await until(() => js(`document.querySelector('.project-branch-popover')?.closest('.oui-popover') != null`), Boolean, 'selector Git en top layer');
    await js(`document.querySelector('.project-branch-popover details').open=true`);
    assert.equal(await js(`document.querySelector('.project-branch-popover').textContent.includes('feature/layout')`), true);
    await capture('04-branches');
    await js(`document.querySelector('.branch-selector').click()`);
    await click('button[aria-label="Projects"]');
    await capture('05-projects');
    await click('button[aria-label="Close panel"]');
    await click('.shell-title button[title="Lanzar agente CLI"]');
    await until(() => js(`document.querySelector('orbita-agent-launch-dialog dialog:modal')?.textContent.includes('Comprobando') ?? true`), value => !value, 'detección real de agentes');
    await capture('06-agents');
    await click('dialog:modal button[aria-label="Cerrar lanzador"]');
    await click('button[aria-label="Settings"]');
    await capture('07-settings');
    await js(`{const e=document.querySelector('.settings-dialog main select');e.value='light';e.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await click('.settings-dialog button[type=submit]');
    await until(() => js('document.documentElement.classList.contains("dark")'), dark => !dark, 'tema claro real');
    await click('button[aria-label="Cerrar configuración"]');
    assert.equal((await colors()).canvas, 'rgb(245, 247, 251)');
    await capture('08-light');
    assert.deepEqual(await sessions(), ids);
    assert.equal(await js(`JSON.stringify([...document.querySelectorAll('spatial-window-frame')].map(e=>[e.style.left,e.style.top,e.style.width,e.style.height]))`), geometry);
    assert.equal(await js(`window.visualNative.every((e,i)=>e===document.querySelectorAll('.terminal-emulator .xterm')[i])`), true);
    evidence.checks.sessionsAndNodesRetained = true;

    await click('.workspace-switch-trigger'); await click('.workspace-new'); await click('.workspace-blank');
    await until(() => js(`document.querySelector('${active}')?.dataset.workspaceId`), id => id && id !== 'principal', 'cambiar espacio');
    assert.deepEqual(await sessions(), ids, 'sesiones en segundo plano');
    await click('.workspace-switch-trigger');
    await js(`document.querySelector('.workspace-choice').click()`);
    await until(() => js(`document.querySelector('${active}')?.dataset.workspaceId`), id => id === 'principal', 'volver al espacio');
    assert.deepEqual(await sessions(), ids);
    for (const id of ids) assert.equal((await state(id)).status, 'running');
    evidence.checks.workspaceContinuity = true;
    await desktop.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 640, deviceScaleFactor: 1, mobile: false });
    await until(() => js('innerWidth'), width => width === 480, 'viewport compacto emulado');
    await settle();
    const compact = await js(`(() => {
      const h=document.querySelector('.shell-title');const edge=innerWidth-parseFloat(getComputedStyle(h).paddingRight);
      return {width:innerWidth,height:innerHeight,overflow:document.scrollingElement.scrollWidth>innerWidth,
        fits:[...h.querySelectorAll('button')].filter(e=>e.getBoundingClientRect().width>0).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=edge+1})};
    })()`);
    await capture('09-compact');
    assert.equal(compact.overflow, false); assert.equal(compact.fits, true, 'cabecera dentro del viewport compacto');
    assert.deepEqual(await js('window.visualErrors'), []);
    evidence.checks.compact = { ...compact, authority: 'CDP viewport emulation' };
    evidence.checks.headerWorkspacesGitAgentsSettings = true;
    evidence.checks.noUnavailableHeaderFeatures = true;
    evidence.appVersion = await js('window.desktop.getVersion()');
    await desktop.close(); desktop = null;
    evidence.cleanExit = true; evidence.passed = true;
    await fs.writeFile(path.join(report, 'results.json'), JSON.stringify(evidence, null, 2));
    console.log('Floating design: cabecera/selector Git reales, agentes/configuración, temas, ventana compacta, nodos/PTY conservados y cierre exit 0.');
  } catch (error) {
    if (desktop) {
      console.error(await desktop.evaluate(`({errors:window.visualErrors,body:document.body.innerText.slice(0,2500)})`).catch(() => null));
      const image = await desktop.send('Page.captureScreenshot').catch(() => null);
      if (image) await fs.writeFile(path.join(report, 'failure.png'), Buffer.from(image.data, 'base64'));
    }
    await fs.writeFile(path.join(report, 'failed-run.json'), JSON.stringify({ ...evidence, error: String(error) }, null, 2));
    throw error;
  } finally {
    if (desktop) await desktop.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
