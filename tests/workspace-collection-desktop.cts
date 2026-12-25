import { readCatalog } from './read-catalog.cjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, type BrowserWindow } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerChat } from '../src/main/chat-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { registerProfileIpc } from '../src/main/profile-ipc.cjs';
import { TerminalProfileCatalog } from '../src/core/terminal/profile-catalog.cjs';
import { SettingsStore } from '../src/core/persistence/settings-store.cjs';
import { registerSettingsIpc } from '../src/main/settings-ipc.cjs';
import { WorkspaceStore } from '../src/core/persistence/workspace-store.cjs';

app.on('window-all-closed', () => { /* Reopen inside the same harness. */ });

async function until<T>(read: () => Promise<T>, predicate: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 30000; Date.now() < end; ) {
    const value = await read();
    if (predicate(value)) return value;
    await wait(50);
  }
  throw new Error(`No se verificó: ${label}`);
}

async function run(): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'orbita-f15-'));
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  let main: BrowserWindow | null = null;
  const getWindow = () => main;
  let cleanup = () => {};
  let drain = async () => {};
  const evidence = join(process.cwd(), 'dist', 'workspace-consolidation');
  try {
    await mkdir(evidence, { recursive: true });
    await writeFile(join(profile, 'conservar.txt'), 'archivo físico intacto');
    const legacy = new WorkspaceStore(profile);
    assert.ok((await legacy.save({ schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null, windows: [],
      camera: { x: 30, y: -12, scale: 1.1 }, defaultTerminal: { cwd: profile, profile: 'powershell' } })).ok);
    const original = await readFile(legacy.path, 'utf8');
    await app.whenReady();
    registerUiProtocol();
    registerDesktopIpc(() => main);
    let confirm = false;
    let dialogs = 0;
    let allowed = (_id: string) => false;
    let refresh = () => {};
    const folder = join(profile, 'Proyecto á');
    await mkdir(folder);
    let picked: string | null = null;
    let picks = 0;
    const project = registerProjectIpc(profile, () => main, async () => { picks++; return picked; }, undefined, undefined, id => allowed(id));
    const profiles = new TerminalProfileCatalog(profile);
    registerProfileIpc(() => main, profiles);
    registerSettingsIpc(() => main, new SettingsStore(profile));
    const terminal = registerTerminalIpc(undefined, () => refresh(), project.terminalDirectory, id => allowed(id), profiles);
    cleanup = terminal.closeAll;
    drain = terminal.shutdown;
    const workspace = registerWorkspaceIpc(profile, () => main,
      (snapshot, scoped) => main ? terminal.snapshot(main.webContents, snapshot, scoped) : snapshot,
      { beforeClose: project.drain, collection: {
        loaded: project.collectionLoaded, legacyProject: project.legacyProject,
        sessionCount: (owner, id) => terminal.workspaceCount(owner.webContents, id),
        removed: async (owner, id) => { terminal.closeWorkspace(owner.webContents, id); await project.removeWorkspace(id); },
        confirm: async (_owner, name, count) => { assert.equal(name, 'Espacio en blanco'); assert.equal(count, 1); dialogs++; return confirm; },
      } });
    refresh = workspace.refresh;
    allowed = workspace.hasWorkspace;
    const assistant = registerChat(profile, getWindow, workspace.chatRoot, project.chatDirectory);
    drain = async () => { await assistant.shutdown(); await terminal.shutdown(); };
    const open = async () => {
      const window = main = createWindow(false);
      window.show(); window.focus();
      window.once('closed', () => console.log('F15: ventana de prueba cerrada'));
      window.webContents.setBackgroundThrottling(false);
      window.setAlwaysOnTop(true);
      terminal.allow(window.webContents, 'workspace');
      workspace.protectClose(window, async () => {
        console.log('F15: guardado final completado, drenando ConPTY');
        await terminal.shutdown();
        console.log('F15: cierre nativo completado');
      });
      await loadUi(window);
    };
    const js = <T,>(code: string): Promise<T> => main!.webContents.executeJavaScript(code) as Promise<T>;
    const click = async (selector: string) => {
      const quoted = JSON.stringify(selector);
      await until(() => js(`!!document.querySelector(${quoted}) && !document.querySelector(${quoted}).disabled`), Boolean, selector);
      await js(`document.querySelector(${quoted}).click()`);
    };
    const trigger = '.workspace-switch-trigger';
    const activeId = () => js<string>(`document.querySelector('.workspace-slot:not([inert])')?.dataset.workspaceId ?? ''`);
    const select = async (id: string) => {
      await click(trigger);
      await js(`Array.from(document.querySelectorAll('.workspace-choice')).find(e=>e.textContent.includes(${JSON.stringify(id)})).click()`);
    };
    const session = (id: string) => js<string>(`document.querySelector(${JSON.stringify(`[data-workspace-id="${id}"] [data-session-id]`)})?.dataset.sessionId ?? ''`);
    const output = (id: string) => js<string>(`document.querySelector(${JSON.stringify(`[data-workspace-id="${id}"] .xterm-rows`)})?.textContent ?? ''`);
    const data = () => readCatalog(profile);
    const send = (id: string, text: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${JSON.stringify(id)}, ${JSON.stringify(text)})`);
    const active = '.workspace-slot:not([inert])';
    const camera = () => js<string>(`document.querySelector('${active} .canvas-world')?.style.transform ?? ''`);
    const newTerminal = '.shell-title button[title="Nueva terminal"]';
    const geometry = (id: string) => js<string>(`JSON.stringify([...document.querySelectorAll('[data-workspace-id="${id}"] spatial-window-frame')].map(e=>({id:e.dataset.windowId,x:e.style.left,y:e.style.top,width:e.style.width,height:e.style.height})))`);
    const capture = async (name: string) => {
      await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))');
      await writeFile(join(evidence, name), (await main!.webContents.capturePage()).toPNG());
    };
    const popover = () => js<boolean>(`!!document.querySelector('#workspace-switch-panel,.workspace-switch-panel:modal')`);
    const close = async () => { const window = main!; const closed = once(window, 'closed'); window.close(); await closed; assert.equal(terminal.count, 0); main = null; };

    await open();
    await until(activeId, id => id === 'principal', 'migración efectiva en Shell');
    assert.equal(await js(`document.querySelectorAll('.shell-title .workspace-switch-trigger').length`), 1, 'un solo selector superior');
    assert.equal(await js(`document.querySelector('.shell-title button[title="Seleccionar proyecto local"]') === null`), true, 'sin selector superior de proyectos duplicado');
    assert.equal(await js(`document.querySelector('.workspace-trigger-name').textContent.trim()`), 'Principal');
    assert.ok(await js(`!!document.querySelector('.workspace-trigger-icon')`));
    await js(`document.querySelector('.workspace-switch-trigger').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))`);
    await until(popover, Boolean, 'apertura por hover');
    assert.equal(await js(`document.querySelector('#workspace-switch-title').textContent`), 'Espacios de trabajo');
    assert.equal(await js(`document.querySelectorAll('.workspace-choice[aria-current="true"]').length`), 1);
    await until(popover, Boolean, 'selector desplegado');
    assert.equal(await js(`document.querySelectorAll('#workspace-switch-panel input:not(:disabled)').length`), 1);
    await click('.workspace-new');
    await until(() => js(`document.querySelector('.workspace-folder')?.textContent.includes('Abrir carpeta')`), Boolean, 'abrir carpeta');
    await capture('nuevo-espacio.png');
    assert.ok(await js(`!!document.querySelector('.workspace-create-name')`), 'campo de nombre');
    assert.ok(await js(`(() => {
      const r = document.querySelector('.launcher').getBoundingClientRect();
      return r.width === 780 && Math.abs(r.left + r.right - innerWidth) < 2 && r.bottom <= innerHeight;
    })()`), 'panel centrado de 780 px');
    assert.ok(await js(`document.querySelector('.launcher input:enabled') !== null`));
    assert.equal(await js(`document.querySelector('#launcher-title').tagName`), 'H2');
    assert.equal(await js(`document.querySelector('.launcher').getAttribute('aria-describedby')`), 'launcher-subtitle');
    assert.equal(await js(`document.querySelector('.workspace-folder').closest(':modal') !== null`), true, 'creación modal');
    assert.equal(await js(`document.querySelector('.workspace-switch-trigger').focus();document.activeElement.matches('.workspace-switch-trigger')`), false, 'fondo inerte');
    assert.equal(await js(`document.querySelectorAll('.workspace-clones button:disabled').length`), 2);
    await js(`document.querySelector('.workspace-folder').focus()`);
    main!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    main!.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await until(popover, value => !value, 'Escape cierra');
    await until(() => js<boolean>(`document.activeElement.matches('.workspace-switch-trigger')`), Boolean, 'Escape restaura foco al selector');
    await click(trigger); await click('.workspace-new');
    await click('.launcher button[aria-label="Cerrar panel"]');
    await until(popover, value => !value, 'X cierra mediante infraestructura modal');
    assert.equal(await js(`document.activeElement.matches('.workspace-switch-trigger')`), true, 'X devuelve foco al selector');
    await click('button[aria-label="Workspaces"]');
    await until(popover, Boolean, 'rail abre el mismo selector');
    await click('.workspace-new');
    await click('.workspace-folder');
    await until(async () => picks, n => n === 1, 'selector cancelado');
    assert.equal(await activeId(), 'principal');
    if (!await popover()) await click(trigger);
    if (main!.isMinimized()) main!.restore();
    if (main!.isMaximized()) main!.unmaximize();
    main!.show();
    main!.setContentSize(1100, 730);
    const initialSize = await until(async () => main!.getContentSize(), ([w, h]) => w === 1100 && h === 730, 'ventana visible');
    const viewport = () => js<[number, number]>('[innerWidth, innerHeight]');
    const [width, height] = await until(viewport, ([w, h]) => w === 1100 && h === 730, 'viewport inicial');
    console.log('F15 native/viewport', initialSize, [width, height], await js('devicePixelRatio'));
    main!.setContentSize(480, 360);
    const compact = await until(viewport, ([w, h]) => w < width && h < height, 'viewport compacto');
    console.log('F15 compact', compact);
    await until(() => js<boolean>(`(()=>{const r=document.querySelector('#workspace-switch-panel,.workspace-switch-panel:modal').getBoundingClientRect();return r.left>=7&&r.right<=innerWidth-7&&r.top>=40&&r.bottom<=innerHeight-7})()`), Boolean, 'panel acotado en ventana pequeña');
    await capture('selector-compacto.png');
    main!.setContentSize(initialSize[0], initialSize[1]);
    await until(viewport, ([w, h]) => Math.abs(w - width) <= 1 && Math.abs(h - height) <= 1, 'restaurar tamaño');
    await js(`window.__shell=document.querySelector('application-shell');window.__header=document.querySelector('orbita-shell-header')`);
    const point = await js<{ x: number; y: number }>(`(()=>{const r=document.querySelector('.canvas-background').getBoundingClientRect();return {x:Math.round(r.left+8),y:Math.round(r.top+8)}})()`);
    main!.webContents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 });
    main!.webContents.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 });
    await until(popover, value => !value, 'clic fuera cierra');
    const cameraA = await camera();
    assert.match(cameraA, /translate\(30px, -12px\)|matrix\(1\.1, 0, 0, 1\.1, 30, -12\)/);
    assert.equal(await js(`!!document.querySelector('${active} .workspace-empty-terminal')`), true, 'estado vacío accionable');
    await click(`${active} .workspace-empty-terminal`);
    const first = await until(() => session('principal'), Boolean, 'primera PTY');
    await until(() => output('principal'), text => text.includes('❯'), 'primer prompt legacy');
    const geometryA = await geometry('principal');
    await js(`window.__terminalA=document.querySelector('[data-workspace-id="principal"] orbita-terminal-view')`);
    await click('button[aria-label="Projects"]');
    await click('button[aria-label="Pin panel"]');
    await until(() => js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), Boolean, 'panel anclado A');
    assert.ok((await send(first, '1..30 | ForEach-Object { "ORBITA-LIVE-$_"; Start-Sleep -Milliseconds 150 }\r')).ok);
    await click(trigger);
    await click('.workspace-new'); await click('.workspace-blank');
    const second = await until(activeId, id => !!id && id !== 'principal', 'workspace B activo');
    assert.match(second, /^[0-9a-f-]{36}$/);
    await until(popover, value => !value, 'crear cierra el selector');
    assert.equal(await js(`document.querySelector('.workspace-trigger-name').textContent.trim()`), 'Espacio en blanco');
    assert.equal(await js(`document.querySelectorAll('${active} spatial-window-frame').length`), 0, 'lienzo nuevo independiente y vacío');
    await until(data, value => value?.workspaces.find(entry => entry.layout.id === second)?.projectId === null, 'crear no exige proyecto');
    await capture('espacio-vacio.png');
    await click('button[aria-label="Show welcome"]');
    await click(trigger); await js(`Array.from(document.querySelectorAll('.workspace-choice')).find(e=>e.textContent.includes('Espacio en blanco')).click()`);
    await until(() => js<boolean>(`!document.querySelector('.shell-workspace-layer').classList.contains('is-covered')`), Boolean, 'seleccionar desde bienvenida muestra el lienzo');
    assert.equal(await js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), false);
    const originalCameraB = await camera();
    await click(`${active} button[title="Acercar"]`);
    const cameraB = await until(camera, value => !!value && value !== originalCameraB, 'zoom aplicado en B');
    assert.notEqual(cameraA, cameraB);
    await click(newTerminal);
    const secondSession = await until(() => session(second), Boolean, 'segunda PTY');
    assert.notEqual(first, secondSession);
    const titles = () => js<string[]>(`Array.from(document.querySelectorAll('${active} .window-title-label'), e => e.textContent.trim())`);
    assert.deepEqual(await titles(), ['Terminal 1']);
    await click(newTerminal);
    await until(titles, names => names.length === 2, 'segunda ventana local');
    await click(newTerminal);
    await until(titles, names => names.length === 3, 'tercera ventana local');
    await click(`${active} [aria-label="Cerrar Terminal 2"]`);
    await until(titles, names => names.length === 2, 'liberar número');
    await click(newTerminal);
    await until(titles, names => names.length === 3, 'reutilizar número');
    assert.deepEqual((await titles()).sort(), ['Terminal 1', 'Terminal 2', 'Terminal 3']);
    await click(`${active} [aria-label="Cerrar Terminal 2"]`);
    await click(`${active} [aria-label="Cerrar Terminal 3"]`);
    await until(() => output('principal'), text => text.includes('ORBITA-LIVE-30'), 'salida mientras A permanecía oculto');
    await select('Principal');
    await until(activeId, id => id === 'principal', 'regreso A');
    assert.equal(await session('principal'), first);
    assert.equal(await camera(), cameraA);
    assert.equal(await geometry('principal'), geometryA, 'posiciones y dimensiones de A conservadas');
    assert.equal(await js(`window.__terminalA === document.querySelector('[data-workspace-id="principal"] orbita-terminal-view')`), true, 'misma vista/PTY de A');
    assert.equal(await js(`window.__shell === document.querySelector('application-shell') && window.__header === document.querySelector('orbita-shell-header')`), true, 'Shell estable');
    assert.equal(await popover(), false, 'selección cierra el panel');
    assert.equal(await js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), true);
    await until(() => js(`!!document.activeElement.closest('[data-workspace-id="principal"]')`), Boolean, 'foco restaurado');
    await select('Espacio en blanco');
    await until(activeId, id => id === second, 'regreso B');
    assert.equal(await session(second), secondSession);
    assert.equal(await camera(), cameraB);
    const geometryB = await geometry(second);
    for (let index = 0; index < 3; index++) {
      await select('Principal'); await until(activeId, id => id === 'principal', 'cambio repetido a A');
      await select('Espacio en blanco'); await until(activeId, id => id === second, 'cambio repetido a B');
    }
    assert.equal(await session('principal'), first);
    assert.equal(await session(second), secondSession);
    const metrics = app.getAppMetrics();
    console.log(`F15 (2 PTY, Electron sin shells): ${Math.round(metrics.reduce((total, item) => total + item.memory.workingSetSize, 0) / 1024)} MiB RSS; captura CPU agregada ${metrics.reduce((total, item) => total + item.cpu.percentCPUUsage, 0).toFixed(1)} %.`);
    await click(trigger);
    await capture('selector-oscuro.png');
    const dark = await js<string>(`getComputedStyle(document.querySelector('.workspace-switch-panel')).backgroundColor`);
    await js(`document.documentElement.classList.remove('dark')`);
    await until(() => js<string>(`getComputedStyle(document.querySelector('.workspace-switch-panel')).backgroundColor`), value => value !== dark, 'tokens claros en selector');
    await capture('selector-claro.png');
    await click('.workspace-new');
    await capture('nuevo-claro.png');
    await click('.launcher-back');
    await js(`document.documentElement.classList.add('dark')`);
    await click(trigger);
    const openFolder = async (duplicate = false) => {
      const previous = await activeId();
      await click(trigger); await click('.workspace-new'); await click('.workspace-folder');
      if (duplicate) await click('.workspace-independent');
      return until(activeId, id => !!id && id !== previous, 'carpeta activa');
    };
    picked = folder;
    const third = await openFolder();
    const projectEntry = (await data())!.workspaces.find(item => item.layout.id === third)!;
    assert.ok(projectEntry.projectId);
    assert.equal(projectEntry.layout.defaultTerminal.cwd, folder);
    assert.equal(await js(`document.querySelector('.workspace-trigger-name').textContent.trim()`), 'Proyecto á');
    await click(newTerminal);
    const thirdSession = await until(() => session(third), Boolean, 'terminal de proyecto');
    await until(() => js<string>(`window.desktop.terminal.getState(${JSON.stringify(thirdSession)}).then(r=>r.value?.cwd)`), cwd => cwd === folder, 'directorio del proyecto');
    await click(trigger); await capture('selector-carpetas.png');
    assert.match(await js<string>(`document.querySelector('.workspace-choice[aria-current] .sr-only').textContent`), /1 sesión activa · 1 terminal$/);
    await click(trigger);
    const fourth = await openFolder(true);
    assert.equal(await js(`document.querySelector('.workspace-trigger-name').textContent.trim()`), 'Proyecto á (2)');
    const entries = (await data())!.workspaces;
    assert.equal(entries.length, 4);
    assert.equal(entries.find(item => item.layout.id === fourth)?.projectId, projectEntry.projectId);
    picked = join(profile, 'Proyecto á (2)');
    await mkdir(picked);
    await openFolder();
    await click(trigger);
    const labels = await js<string[]>(`Array.from(document.querySelectorAll('.workspace-choice-heading > span:first-child'), item => item.textContent)`);
    await capture('tarjetas.png');
    await click('.workspace-new');
    await until(() => js('document.querySelectorAll(".library li").length'), n => n === 2, 'proyectos registrados');
    await capture('nuevo-con-proyectos.png');
    await js(`document.querySelector('.launcher-back').dispatchEvent(new KeyboardEvent('keydown', {key:'/', bubbles:true}))`);
    assert.ok(await js(`document.activeElement.matches('.library input')`));
    await js(`document.activeElement.value='(2)';document.activeElement.dispatchEvent(new Event('input',{bubbles:true}))`);
    await until(() => js('document.querySelectorAll(".library li").length'), n => n === 1, 'filtro por proyecto');
    await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
    assert.ok(await js(`document.activeElement.matches('.library li button')`));
    await js(`document.querySelector('.library input').value='sin-coincidencias';document.querySelector('.library input').dispatchEvent(new Event('input',{bubbles:true}))`);
    await until(() => js<string>(`document.querySelector('.library .empty')?.textContent ?? ''`), value => value === 'Sin coincidencias', 'estado vacío de búsqueda');
    assert.equal(await js(`(() => { const event=new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true});document.querySelector('.launcher-back').dispatchEvent(event);return event.defaultPrevented; })()`), false, 'las flechas de otras acciones no son capturadas');
    await click('.launcher-back');
    await until(() => js('document.querySelectorAll(".workspace-choice").length'), n => n === 5, 'volver a tarjetas');
    assert.ok(await js(`Array.from(document.querySelectorAll('.workspace-choice')).every(e => e.offsetWidth > 0)`));
    assert.equal(labels.length, 5);
    assert.ok(labels.includes('Proyecto á (3)') && !labels.includes('Proyecto á (2) (2)'), 'respeta nombres explícitos');
    assert.equal(new Set(labels).size, labels.length, 'sin colisiones con sufijos existentes');
    await click('.workspace-new');
    assert.equal(await js(`document.querySelector('.library input').value`), '', 'búsqueda reiniciada al reabrir');
    await click('.project-star');
    await until(() => js(`!!document.querySelector('.project-star[aria-pressed=true]')`), Boolean, 'favorito del proyecto');
    await js(`const nameInput = document.querySelector('.workspace-create-name input');nameInput.value='Laboratorio'; nameInput.dispatchEvent(new Event('input',{bubbles:true}))`);
    const previousWorkspace = await activeId();
    const registeredProject = await js<string>(`document.querySelector('.library li button').title`);
    const previousPicks = picks;
    await js(`document.querySelector('.library input').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))`);
    await click('.workspace-independent');
    const registeredWorkspace = await until(activeId, id => !!id && id !== previousWorkspace, 'crear desde proyecto registrado con Enter');
    const registered = await until(data, value => value?.workspaces.length === 6, 'proyecto reutilizado persistido');
    assert.equal(registered?.workspaces.find(item => item.layout.id === registeredWorkspace)?.layout.defaultTerminal.cwd, registeredProject);
    assert.equal(registered?.workspaces.find(item => item.layout.id === registeredWorkspace)?.layout.name, 'Laboratorio');
    assert.equal(picks, previousPicks, 'reutilizar proyecto no abre el selector nativo');
    assert.equal(await session('principal'), first, 'creación conserva la primera PTY');
    assert.equal(await session(second), secondSession, 'creación conserva la segunda PTY');
    assert.equal(await js(`document.querySelectorAll('${active} spatial-window-frame').length`), 0, 'proyecto reutilizado comienza sin terminales');
    await select('Espacio en blanco');
    await until(activeId, id => id === second, 'B tras abrir carpetas');
    assert.equal(await session(second), secondSession);
    console.log('Consolidación: cierre coordinado para reabrir.');
    await close();
    assert.equal(await readFile(legacy.path, 'utf8'), original);

    await open();
    await until(activeId, id => id === second, 'espacio activo tras reabrir');
    assert.notEqual(await until(() => session(second), Boolean, 'PTY B restaurada'), secondSession);
    assert.equal(await camera(), cameraB, 'cámara B recuperada tras reinicio');
    assert.equal(await geometry(second), geometryB, 'geometría B recuperada tras reinicio');
    assert.equal(await session('principal'), '', 'restauración bajo demanda');
    await select('Principal');
    assert.notEqual(await until(() => session('principal'), Boolean, 'PTY A restaurada'), first);
    assert.equal(await geometry('principal'), geometryA, 'geometría A recuperada tras reinicio');
    console.log('Consolidación: restauración verificada, confirmando baja.');
    const saved = (await data())!;
    assert.equal(saved.workspaces.find(item => item.layout.id === third)?.projectId, projectEntry.projectId);
    await click(trigger);
    await click('.workspace-manage');
    await js(`document.querySelector('.manager-search input').value = 'Laboratorio'; document.querySelector('.manager-search input').dispatchEvent(new Event('input',{bubbles:true}))`);
    await until(() => js(`document.querySelector('.manager-field input')?.value`), value => value === 'Laboratorio', 'selección sincronizada');
    await click('.manager-close');
    await click(trigger); await click('.workspace-manage');
    const restoredId = await session('principal');
    picked = folder;
    await click('.manager-root');
    await until(() => js(`document.querySelector('.manager-path-field span')?.title`), value => value === folder, 'borrador de ruta');
    await click('.manager-icon-picker');
    await click('[data-icon="cloud"]');
    await click('.manager-close');
    assert.ok(await js(`!!document.querySelector('.manager-confirm-discard')`));
    await click('.manager-keep-editing');
    await click('.manager-inspector-footer button[type=submit]');
    await until(data, value => value?.workspaces.find(entry => entry.layout.id === 'principal')?.icon === 'cloud', 'icono guardado');
    assert.equal((await data())?.workspaces.find(entry => entry.layout.id === 'principal')?.layout.defaultTerminal.cwd, folder);
    assert.equal(await session('principal'), restoredId, 'cambiar raíz conserva sesión');
    await capture('administrador.png');
    const remove = () => click('button[aria-label="Eliminar espacio: Espacio en blanco"]');
    await remove();
    await until(async () => dialogs, n => n === 1, 'confirmación de baja');
    assert.equal(terminal.count, 2);
    confirm = true;
    await remove();
    await until(async () => terminal.count, n => n === 1, 'cierre selectivo');
    assert.equal(dialogs, 2);
    await until(activeId, id => id === 'principal', 'catálogo tras la baja');
    await click('.manager-close');
    if (!await popover()) await click(trigger);
    await until(() => js(`document.querySelectorAll('.workspace-choice').length`), count => count === 5, 'baja persistida');
    assert.equal(await readFile(join(profile, 'conservar.txt'), 'utf8'), 'archivo físico intacto');
    await writeFile(join(evidence, 'results.json'), JSON.stringify({ singleTopSelector: true, nativeEscapeAndFocus: true, nativeOutsideDismiss: true, railUsesSameSelector: true,
      anchoredCompactBounds: true, noProjectRequired: true, emptyCanvasAction: true, selectingFromWelcome: true, stableShellAndTerminalNodes: true,
      liveOutputWhileHidden: true, independentCamerasAndGeometry: true, folderRegistrationAndReuse: true, persistedActiveAndNewPtysOnRestart: true,
      selectiveCloseConfirmed: true, physicalFilesPreserved: true, darkLightTokens: true,
      sharedModalCloseAndFocus: true, searchableRegisteredProjects: true, registeredProjectKeyboardCreation: true,
      nativeDialogAdapter: 'injected; OS dialog itself not automated' }, null, 2));
    await close();
    await workspace.shutdown();
    assert.equal(terminal.count, 0);
    console.log('F15 Electron: migración, alternancia A/B con salida oculta, mismas PTY, foco, carpeta, cancelación, reinicio y cierre selectivo.');
  } catch (error) {
    console.error(error);
    const failed = getWindow();
    if (failed && !failed.isDestroyed()) {
      try {
        const contents = failed.webContents;
        await writeFile(join(evidence, 'failure-ui.txt'), await contents.executeJavaScript('document.body.innerText'));
        await writeFile(join(evidence, 'failure.png'), (await contents.capturePage()).toPNG());
      } catch { console.warn('La ventana dejó de estar disponible para el diagnóstico.'); }
    }
    throw error;
  } finally {
    getWindow()?.destroy(); cleanup(); await drain();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

void run().then(() => app.exit(0), error => { console.error(error); app.exit(1); });
