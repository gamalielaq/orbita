// Real packaged executable and public bridge; seeds only a schema-validated user registry.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { launch, until } = require('./release-desktop.cjs');
const { ProjectStore } = require('../dist/desktop/src/core/persistence/project-store.cjs');
const { ProjectManager } = require('../dist/desktop/src/core/projects/project-manager.cjs');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const report = path.resolve('dist/phase-12-validation/packaged-projects');
let desktop;
(async () => {
  await fs.mkdir(report, { recursive: true });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-projects-exe-'));
  const directory = path.join(profile, "Proyecto [x] O'Brien"); const manual = path.join(profile, 'manual');
  await fs.mkdir(directory); await fs.mkdir(manual); await fs.writeFile(path.join(directory, 'sentinel.txt'), 'intacto');
  const manager = new ProjectManager(new ProjectStore(profile));
  const seeded = await manager.register('Proyecto EXE', directory, 0, () => true); await manager.drain();
  const id = seeded.catalog.projects[0].id;
  const exe = path.resolve(process.argv[2]);
  desktop = await launch(profile, false, exe);
  const js = expression => desktop.evaluate(expression);
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const state = async () => { const result = await js('window.desktop.projects.loadProjects()'); assert.equal(result.ok, true); return result.value; };
  const sessionIds = () => js('[...document.querySelectorAll("orbita-terminal-view")].map(e=>e.dataset.sessionId).filter(Boolean)');
  const terminal = async sessionId => { const result = await js(`window.desktop.terminal.getState(${JSON.stringify(sessionId)})`); assert.equal(result.ok, true); return result.value; };
  await until(state, value => value.observations[0]?.availability === 'available', 'directorio disponible en EXE');
  await click('button[aria-label="Projects"]');
  await until(() => js('document.querySelector("#orbita-project-panel section").matches(":popover-open")'), Boolean, 'panel EXE');
  await click('.project-terminal');
  const firstSession = (await until(sessionIds, ids => ids.length === 1, 'PTY EXE'))[0];
  await until(() => js('document.querySelector("orbita-terminal-view").innerText'), text => text.includes('❯') && text.includes('En ejecución'), 'prompt EXE');
  assert.equal((await terminal(firstSession)).cwd, directory, 'ruta literal confirmada en EXE');
  const before = await terminal(firstSession);
  await click('button[aria-label="Editar Proyecto EXE"]');
  await js(`{const e=document.querySelector('#project-name');e.value='Proyecto EXE editado';e.dispatchEvent(new Event('input',{bubbles:true}));window.__draft=e;}`);
  await click('button[aria-label="Pin panel"]');
  assert.equal(await js('window.__draft===document.querySelector("#project-name")'), true);
  await click('button[aria-label="Unpin panel"]');
  await click('.project-editor button[type="submit"]');
  await until(state, value => value.catalog.projects[0].name === 'Proyecto EXE editado', 'edición EXE');
  assert.deepEqual(await terminal(firstSession), before);
  await js(`window.desktop.terminal.write(${JSON.stringify(firstSession)},${JSON.stringify(`Set-Location -LiteralPath '${manual.replaceAll("'", "''")}'; Write-Output 'EXE_F12_CWD'\r`)})`);
  await until(() => terminal(firstSession), value => value.cwd === manual, 'cwd manual EXE');
  const catalog = await state(); const frame = catalog.catalog.bindings[0].windowId;
  await delay(800);
  const screenshot = await desktop.send('Page.captureScreenshot'); await fs.writeFile(path.join(report, 'projects.png'), Buffer.from(screenshot.data, 'base64'));
  await desktop.close(); desktop = await launch(profile, false, exe);
  const restored = await until(sessionIds, ids => ids.length === 1 && ids[0] !== firstSession, 'nueva PTY EXE restaurada');
  assert.equal((await terminal(restored[0])).cwd, manual);
  const recovered = await state(); assert.equal(recovered.catalog.projects[0].id, id); assert.equal(recovered.catalog.activeProjectId, id);
  assert.equal(recovered.catalog.bindings[0].windowId, frame);
  assert.equal(recovered.catalog.projects[0].directory, directory);
  await click('button[aria-label="Projects"]');
  await click('button[aria-label="Quitar Proyecto EXE editado"]'); await click('.project-remove-confirmation button:last-child');
  await until(state, value => value.catalog.projects.length === 0, 'baja EXE');
  assert.equal((await terminal(restored[0])).status, 'running');
  assert.equal(await fs.readFile(path.join(directory, 'sentinel.txt'), 'utf8'), 'intacto');
  await desktop.close(); desktop = undefined;
  await fs.writeFile(path.join(report, 'results.json'), JSON.stringify({ exe, profile, seededRegistryNotNativeDialog: true, projectUiAndCoreInExe: true,
    literalInitialCwdWithBracketsAndApostrophe: true, editingAndDockingPreservePty: true, projectAndBindingRestored: true,
    lastConfirmedCwdRestoredInFreshPty: true, removalKeepsFilesAndSession: true }, null, 2));
  console.log('PASS F12 paquete real:', report);
})().catch(async error => {
  console.error(error);
  if (desktop) { try { await desktop.close(); } catch {} }
  process.exitCode = 1;
});
