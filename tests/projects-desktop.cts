import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import type { ProjectDirectorySelection, ProjectResult, ProjectState } from '../src/shared/project-api.js';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';
import type { WorkspaceSnapshot } from '../src/shared/workspace-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-projects-desktop-'));
app.setPath('userData', profile);
const report = resolve('dist/phase-12-validation');
const quote = JSON.stringify;
async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 25000; Date.now() < end;) { const value = await read(); if (check(value)) return value; await delay(60); }
  throw new Error(`No se verificó: ${label}`);
}
function unwrap<T>(result: ProjectResult<T> | TerminalResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.value;
}
let main: BrowserWindow | undefined;
let closeSessions: (() => void) | undefined;
async function run(): Promise<void> {
  await app.whenReady(); await mkdir(report, { recursive: true });
  const directoryA = join(profile, 'Proyecto A [local]'); const directoryB = join(profile, 'Proyecto B');
  const relocated = join(profile, 'Nueva ubicación'); const manual = join(profile, 'cd manual');
  const linked = join(profile, 'Árbol paralelo');
  for (const directory of [directoryA, directoryB, relocated, manual]) await mkdir(directory);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=Orbita Fixture', '-c', 'user.email=orbita@example.invalid', ...args],
    { cwd: directoryA, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
  git('init', '-b', 'principal');
  await writeFile(join(directoryA, 'conservar.txt'), 'No borrar ni modificar');
  git('add', '--', 'conservar.txt'); git('commit', '-m', 'fixture'); git('branch', 'secundaria');
  registerUiProtocol(); main = createWindow(); const window = main;
  const errors: string[] = [];
  window.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  window.webContents.setBackgroundThrottling(false);
  registerDesktopIpc(() => main ?? null);
  let nextSelection: string | null = null;
  let releasePicker: ((value: string | null) => void) | undefined;
  let deferPicker = false;
  let pickerCalls = 0;
  let acceptGit = false;
  let gitPrompts = 0;
  const projects = registerProjectIpc(profile, () => main ?? null, async owner => {
    assert.equal(owner, window); pickerCalls++;
    if (deferPicker) return new Promise<string | null>(resolve => { releasePicker = resolve; });
    return nextSelection;
  }, async (owner, branch) => { assert.equal(owner, window); assert.equal(branch, 'secundaria'); gitPrompts++; return acceptGit; },
  async (owner, branch, destination) => { assert.equal(owner, window); assert.equal(branch, 'paralela'); assert.equal(destination, linked); return true; });
  let refresh = () => {};
  const terminal = registerTerminalIpc(undefined, () => refresh(), projects.terminalDirectory);
  closeSessions = () => terminal.closeAll();
  const workspace = registerWorkspaceIpc(profile, () => main ?? null,
    snapshot => terminal.snapshot(window.webContents, snapshot), { loaded: projects.workspaceLoaded, beforeClose: projects.drain });
  refresh = workspace.refresh;
  terminal.allow(window.webContents, 'workspace');
  await loadUi(window);
  const js = async <T,>(source: string): Promise<T> => {
    try { return await window.webContents.executeJavaScript(source) as T; }
    catch (error) { console.error('Expresión:', source, 'Errores renderer:', errors); throw error; }
  };
  const settle = () => js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const click = async (selector: string) => {
    await until(() => js(`(()=>{const e=document.querySelector(${quote(selector)});return !!e&&!e.matches(':disabled')})()`), Boolean, `control habilitado: ${selector}`);
    await js(`document.querySelector(${quote(selector)}).click()`); await settle();
  };
  const p = <T,>(expression: string) => js<ProjectResult<T>>(`window.desktop.projects.${expression}`);
  const catalog = async () => unwrap(await p<ProjectState>('loadProjects()'));
  const getState = async (id: string) => unwrap(await js<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${quote(id)})`));
  const ids = () => js<string[]>('[...document.querySelectorAll("orbita-terminal-view")].map(e=>e.dataset.sessionId).filter(Boolean)');
  const setName = async (name: string) => { await until(() => js(`!!document.querySelector('#project-name:not(:disabled)')`), Boolean, 'formulario habilitado'); await js(`(()=>{const e=document.querySelector('#project-name');e.value=${quote(name)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await settle(); };
  await until(() => js('!!document.querySelector("workspace-viewport:not([inert])")'), Boolean, 'workspace cargado');
  await until(() => js(`!document.querySelector('button[aria-label="Add project"]')?.disabled`), Boolean, 'registro disponible');
  await click('button[aria-label="Projects"]'); await click('button[aria-label="Add project"]');
  await click('.project-directory-button'); assert.equal((await catalog()).catalog.projects.length, 0, 'cancelar no registra');
  nextSelection = directoryA; await click('.project-directory-button'); await setName('Proyecto A');
  await writeFile(join(report, 'project-register.png'), (await window.webContents.capturePage()).toPNG());
  await click('.project-editor button[type="submit"]');
  const first = await until(catalog, state => state.catalog.projects.length === 1, 'registro desde UI'); const idA = first.catalog.projects[0].id;
  await until(catalog, state => state.observations.find(item => item.id === idA)?.availability === 'available', 'disponibilidad');
  assert.equal((await catalog()).observations.find(item => item.id === idA)?.git, 'detected');
  await click('.project-git button[aria-expanded]');
  await until(() => js<string>('document.querySelector(".project-git-head")?.textContent ?? ""'), text => text.includes('principal'), 'rama Git actual en el panel');
  await click('.project-git summary');
  await click('.project-git li button');
  await until(() => js<string>('document.querySelector(".project-git [role=status]")?.textContent ?? ""'), text => text.includes('cancelado'), 'cancelación de rama reflejada');
  assert.equal(git('branch', '--show-current'), 'principal');
  acceptGit = true;
  await click('.project-git li button');
  await until(() => js<string>('document.querySelector(".project-git-head")?.textContent ?? ""'), text => text.includes('secundaria'), 'cambio Git reflejado en el panel');
  assert.equal(git('branch', '--show-current'), 'secundaria');
  await until(() => js<string>('document.querySelector(".branch-current")?.textContent ?? ""'), text => text === 'secundaria', 'selector superior sincronizado con el panel Git');
  assert.equal(gitPrompts, 2);
  await click('.project-git details:nth-of-type(2) summary');
  nextSelection = profile;
  await js(`(() => {const inputs=document.querySelectorAll('.project-git .worktree-create input');inputs[0].value='Árbol paralelo';inputs[1].value='paralela';})()`);
  await click('.project-git .worktree-create button');
  await until(() => js<string>('document.querySelector(".project-git details:nth-of-type(2) ul")?.textContent ?? ""'), text => text.includes('paralela'), 'worktree real creado desde la UI');
  await click('.project-git details:nth-of-type(2) li:last-child button');
  const worktreeSession = (await until(ids, value => value.length === 1, 'terminal del worktree'))[0];
  await until(() => js<string>('document.querySelector("orbita-terminal-view").innerText'), text => text.includes('❯'), 'primer prompt del worktree');
  assert.equal((await getState(worktreeSession)).cwd, linked);
  await click('spatial-window-frame .spatial-window-close');
  await until(ids, value => value.length === 0, 'terminal de worktree cerrada');
  await click('.project-git button[aria-expanded]');

  await js(`(()=>{const e=document.querySelector('select[aria-label="Shell de nuevas terminales"]');e.value='powershell';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await click('button[title="Nueva terminal"]');
  const globalId = (await until(ids, value => value.length === 1, 'terminal general'))[0];
  const globalBefore = await getState(globalId);
  await click(`li[data-project-id="${idA}"] .project-terminal`);
  const twoIds = await until(ids, value => value.length === 2, 'terminal de proyecto');
  const projectSession = twoIds.find(id => id !== globalId)!;
  assert.equal((await getState(projectSession)).cwd, first.catalog.projects[0].directory);
  await until(() => js<string>('document.querySelectorAll("orbita-terminal-view")[1].innerText'), text => text.includes('❯') && text.includes('En ejecución'), 'prompt nativo');
  assert.equal((await getState(projectSession)).cwd, first.catalog.projects[0].directory, 'cwd confirmado por el primer prompt, incluida ruta con corchetes');
  const configurationsBefore = await Promise.all(twoIds.map(getState));
  const geometry = () => js(`({camera:document.querySelector('.canvas-world').style.transform,frames:[...document.querySelectorAll('spatial-window-frame')].map(e=>[e.dataset.windowId,e.style.left,e.style.top,e.style.width,e.style.height])})`);
  const geometryBefore = await geometry();
  await js('document.querySelectorAll(".terminal-emulator .xterm-helper-textarea")[1].focus()'); await window.webContents.insertText('borrador_preservado');
  const draftVisible = () => js<boolean>('document.querySelectorAll("orbita-terminal-view")[1].innerText.includes("borrador_preservado")');
  await until(draftVisible, Boolean, 'borrador recibido por la terminal antes de anclar');

  await click(`button[aria-label="Editar Proyecto A"]`);
  await setName('Proyecto A renombrado');
  await js('window.__projectInput=document.querySelector("#project-name");window.__projectInput.focus();window.__projectInput.setSelectionRange(2,7)');
  await click('button[aria-label="Pin panel"]');
  assert.equal(await js('document.querySelector("#project-name")===window.__projectInput'), true);
  assert.equal(await js('document.activeElement===window.__projectInput'), true);
  await click('button[aria-label="Unpin panel"]');
  assert.deepEqual(await js('[window.__projectInput.value,window.__projectInput.selectionStart,window.__projectInput.selectionEnd]'), ['Proyecto A renombrado', 2, 7]);
  await click('button[aria-label="Close panel"]');
  await click('button[aria-label="Projects"]');
  assert.equal(await js('document.querySelector("#project-name")===window.__projectInput && window.__projectInput.value==="Proyecto A renombrado"'), true, 'ocultar tampoco destruye el formulario');
  await click('.project-editor button[type="submit"]');
  await until(catalog, state => state.catalog.projects[0]?.name === 'Proyecto A renombrado', 'renombrado');
  assert.deepEqual(await ids(), twoIds);
  assert.deepEqual(await geometry(), geometryBefore, 'metadatos y docking conservan cámara/geometría');
  assert.deepEqual(await Promise.all(twoIds.map(getState)), configurationsBefore, 'metadatos y docking no cambian PTYS');
  await until(draftVisible, Boolean, 'borrador preservado después de anclar y editar');
  await writeFile(join(report, 'projects-floating.png'), (await window.webContents.capturePage()).toPNG());
  await click('button[aria-label="Pin panel"]');
  await writeFile(join(report, 'projects-docked.png'), (await window.webContents.capturePage()).toPNG());
  await click('button[aria-label="Unpin panel"]');

  await click('button[aria-label="Add project"]'); nextSelection = directoryA;
  await click('.project-directory-button'); await click('.project-editor button[type="submit"]');
  await until(() => js<string>('document.querySelector(".project-error")?.textContent ?? ""'), text => text.includes('ya está registrado'), 'duplicado');
  assert.equal((await catalog()).catalog.projects.length, 1);
  await click('.project-form-actions button[type="button"]');

  nextSelection = directoryB;
  const selectedB = unwrap(await p<ProjectDirectorySelection | null>('chooseProjectDirectory(null)')); assert.ok(selectedB);
  const registeredB = unwrap(await p<ProjectState>(`registerProject(${quote({ selectionId: selectedB.selectionId, name: 'Proyecto B', revision: (await catalog()).catalog.revision })})`));
  const idB = registeredB.catalog.projects.find(project => project.id !== idA)!.id;
  assert.equal((await p(`registerProject(${quote({ selectionId: selectedB.selectionId, name: 'Token usado', revision: registeredB.catalog.revision })})`)).ok, false);
  await rm(directoryB, { recursive: true }); unwrap(await p(`refreshProject(${quote(idB)})`));
  await until(catalog, state => state.observations.find(item => item.id === idB)?.availability === 'missing', 'directorio desaparecido');
  await until(() => js(`document.querySelector('li[data-project-id="${idB}"] .project-terminal').disabled`), Boolean, 'terminal no disponible deshabilitada');
  nextSelection = relocated;
  const relocation = unwrap(await p<ProjectDirectorySelection | null>(`chooseProjectDirectory(${quote(idB)})`)); assert.ok(relocation);
  const wrongPurpose = await p(`registerProject(${quote({ selectionId: relocation.selectionId, name: 'No', revision: (await catalog()).catalog.revision })})`);
  assert.equal(wrongPurpose.ok, false); if (!wrongPurpose.ok) assert.equal(wrongPurpose.error.code, 'NOT_AUTHORIZED');
  const updated = unwrap(await p<ProjectState>(`updateProject(${quote({ id: idB, name: 'Proyecto B', selectionId: relocation.selectionId, revision: (await catalog()).catalog.revision })})`));
  assert.equal(updated.catalog.projects.find(project => project.id === idB)?.directory, relocated);
  unwrap(await p(`setActiveProject(${quote(idB)})`));
  await js(`(()=>{const e=document.querySelector('.project-search input');e.value='proyecto b';e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await settle();
  assert.equal(await js('document.querySelectorAll("li.project-card").length'), 1);
  await js(`(()=>{const e=document.querySelector('.project-search input');e.value='';e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await settle();

  await click('button[aria-label="Quitar Proyecto A renombrado"]');
  await click('.project-remove-confirmation button:last-child');
  await until(catalog, state => !state.catalog.projects.some(project => project.id === idA), 'baja no destructiva');
  assert.deepEqual(await ids(), twoIds); assert.equal((await getState(projectSession)).status, 'running');
  assert.equal(await readFile(join(directoryA, 'conservar.txt'), 'utf8'), 'No borrar ni modificar');
  assert.equal((await catalog()).catalog.bindings.some(binding => binding.projectId === idA), false);
  assert.equal((await getState(globalId)).cwd, globalBefore.cwd);

  await until(catalog, state => state.observations.find(item => item.id === idB)?.availability === 'available', 'nueva ubicación disponible');
  await click(`li[data-project-id="${idB}"] .project-terminal`);
  const threeIds = await until(ids, value => value.length === 3, 'segunda terminal de proyecto');
  const sessionB = threeIds.find(id => !twoIds.includes(id))!;
  await until(() => js<string>('document.querySelectorAll("orbita-terminal-view")[2].innerText'), text => text.includes('❯') && text.includes('En ejecución'), 'prompt B');
  unwrap(await js<TerminalResult<void>>(`window.desktop.terminal.write(${quote(sessionB)},${quote(`Set-Location -LiteralPath '${manual.replaceAll("'", "''")}'; Write-Output 'F12_CWD_CONFIRMADO'\r`)})`));
  await until(() => getState(sessionB), state => state.cwd === manual, 'cd manual confirmado');
  assert.equal((await catalog()).catalog.projects[0].directory, relocated, 'cd no cambia raíz registrada');
  const binding = (await catalog()).catalog.bindings.find(item => item.projectId === idB)!; assert.ok(binding);
  await until(async () => JSON.parse(await readFile(join(profile, 'workspace.json'), 'utf8')) as WorkspaceSnapshot,
    snapshot => snapshot.windows.length === 3 && snapshot.windows.find(frame => frame.id === binding.windowId)?.terminal.cwd === manual, 'cwd persistido');
  const beforeReload = await catalog();
  nextSelection = relocated;
  const oldSelection = unwrap(await p<ProjectDirectorySelection | null>('chooseProjectDirectory(null)')); assert.ok(oldSelection);
  window.webContents.reload(); await once(window.webContents, 'did-finish-load');
  const restoredIds = await until(ids, value => value.length === 3 && value.every(id => !threeIds.includes(id)), 'restauración en nuevas PTYS');
  const restored = await catalog();
  assert.equal(restored.catalog.projects[0].id, idB); assert.equal(restored.catalog.activeProjectId, idB);
  assert.deepEqual(restored.catalog.bindings, beforeReload.catalog.bindings);
  const restoredSession = await js<string>(`document.querySelector('spatial-window-frame[data-window-id="${binding.windowId}"] orbita-terminal-view').dataset.sessionId`);
  assert.equal((await getState(restoredSession)).cwd, manual, 'restaura último cwd, no raíz del proyecto');
  const revoked = await p(`registerProject(${quote({ selectionId: oldSelection.selectionId, name: 'Selección anterior', revision: restored.catalog.revision })})`);
  assert.equal(revoked.ok, false); if (!revoked.ok) assert.equal(revoked.error.code, 'NOT_AUTHORIZED');
  const malformed = await p('registerProject({name:"sin token"})'); assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.equal(malformed.error.code, 'INVALID_ARGUMENT');

  deferPicker = true;
  const selecting = p('chooseProjectDirectory(null)');
  await until(async () => !!releasePicker, Boolean, 'selector pendiente');
  const double = await p('chooseProjectDirectory(null)'); assert.equal(double.ok, false);
  if (!double.ok) assert.equal(double.error.code, 'LIMIT');
  releasePicker!(null); assert.equal(unwrap(await selecting), null); deferPicker = false;
  const foreign = createWindow(false); await loadUi(foreign);
  const denied = await foreign.webContents.executeJavaScript('window.desktop.projects.loadProjects()') as ProjectResult<ProjectState>;
  assert.equal(denied.ok, false); if (!denied.ok) assert.equal(denied.error.code, 'NOT_AUTHORIZED');
  assert.equal(await foreign.webContents.executeJavaScript(`window.desktop.projects.git.inspect(${quote(idA)}).then(r=>r.error?.code)`), 'NOT_AUTHORIZED');
  foreign.destroy();
  assert.deepEqual(errors, [], 'sin errores de renderer/CSP');
  await projects.drain();
  await writeFile(join(report, 'catalog.json'), JSON.stringify(restored, null, 2));
  await writeFile(join(report, 'workspace.json'), await readFile(join(profile, 'workspace.json')));
  closeSessions(); await delay(2000); window.destroy(); main = undefined;
  await writeFile(join(report, 'desktop.json'), JSON.stringify({ platform: process.platform, node: process.versions.node, electron: process.versions.electron,
    picker: 'native adapter injected; OS dialog not automated', pickerCalls, uiRegistration: true, cancellation: true, duplicateRejected: true, gitMetadata: true,
    activeAndSearch: true, renameStableIdentity: true, draftFocusAndSelectionAcrossDocking: true, hiddenDraftPreserved: true, firstPromptConfirmsLiteralCwd: true, ptyIdsAndGridPreserved: true, cameraAndGeometryPreserved: true,
    missingAndRelocation: true, removalLeavesFilesAndPtys: true, manualCwdDoesNotChangeRoot: true, restoredProjectIdAndSelection: true,
    restoredBindingAndConfirmedCwd: true, freshPtysOnRestore: restoredIds.length, revokedTokens: true, singlePicker: true, foreignDocumentDenied: true,
    gitSwitchConfirmedAndCancelled: true, worktreeCreatedFromUi: true, worktreeRequestedCwdConfirmed: true,
    consoleErrors: errors, ownedSessionsClosedBeforeExit: true }, null, 2));
  console.log('F12 Electron: registro/UI/IPC/PTY/restauración verificados.');
  app.exit(0);
}
void run().catch(async error => {
  console.error(error);
  await mkdir(report, { recursive: true });
  if (main && !main.isDestroyed()) {
    await writeFile(join(report, 'failure.png'), (await main.webContents.capturePage()).toPNG());
    await writeFile(join(report, 'failure-ui.txt'), await main.webContents.executeJavaScript('document.body.innerText').catch(() => 'unavailable'));
  }
  closeSessions?.(); await delay(2000); main?.destroy(); app.exit(1);
});
