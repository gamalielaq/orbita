import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { GitContextHub } from '../src/main/git-context.cjs';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-usability-'));
const destination = join(profile, 'Ruta ñ & [literal]');
mkdirSync(destination);
app.setPath('userData', profile);
if (process.env.ORBITA_TEST_DPI) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI);
const output = process.env.ORBITA_DESKTOP_REPORT ?? resolve(__dirname, `../../terminal-adjustments/after${process.env.ORBITA_TEST_DPI ? '-' + process.env.ORBITA_TEST_DPI : ''}`);
const quote = JSON.stringify;
interface Box { x: number; y: number; width: number; height: number; right: number; bottom: number }
async function until(check: () => Promise<boolean>, label: string): Promise<void> {
  for (const end = Date.now() + 12000; Date.now() < end;) { if (await check()) return; await wait(35); }
  throw new Error(`No se verificó: ${label}`);
}
function unwrap<T>(result: TerminalResult<T>): T { if (!result.ok) throw new Error(result.error.message); return result.value; }

async function run(): Promise<void> {
  await app.whenReady(); await mkdir(output, { recursive: true }); registerUiProtocol();
  const window = createWindow(); window.setContentSize(1440, 900); window.focus();
  const contents = window.webContents; contents.setBackgroundThrottling(false);
  registerDesktopIpc(() => window);
  const hub = new GitContextHub(id => manager.notifyGit(id));
  const projects = registerProjectIpc(profile, () => window, async () => profile, undefined, undefined, undefined, hub);
  registerWorkspaceIpc(profile, () => window, undefined, { loaded: projects.workspaceLoaded });
  const manager = registerTerminalIpc(async () => profile, undefined, undefined, undefined, undefined, undefined, hub); manager.allow(contents, 'workspace');
  const errors: string[] = []; contents.on('console-message', event => { if (event.level === 'error') { errors.push(event.message); console.error(event.message); } });
  const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const frame = (index = 1) => `spatial-window-frame:nth-of-type(${index})`;
  const box = (selector: string) => js<Box>(`document.querySelector(${quote(selector)}).getBoundingClientRect().toJSON()`);
  const click = async (selector: string) => { await until(() => js(`Boolean(document.querySelector(${quote(selector)}))`), selector); await js(`document.querySelector(${quote(selector)}).click()`); };
  const settle = () => js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const state = (id: string) => js<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${quote(id)})`).then(unwrap);
  const write = (id: string, data: string) => js<TerminalResult<void>>(`window.desktop.terminal.write(${quote(id)},${quote(data)})`).then(unwrap);
  const id = (index = 1) => js<string>(`document.querySelector(${quote(frame(index) + ' orbita-terminal-view')}).dataset.sessionId`);
  const epoch = (key: string) => js<string>(`window.usabilityEpochs[${quote(key)}]`);
  const read = (index = 1) => js<string>(`Array.from(document.querySelectorAll(${quote(frame(index) + ' .terminal-emulator .xterm-rows > div')})).map(r=>r.textContent).join(${quote('\n')})`);
  const capture = async (name: string) => { await settle(); await writeFile(join(output, name + '.png'), (await contents.capturePage()).toPNG()); };
  const mouse = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', x: number, y: number, held = false) => {
    if (type === 'mouseMove' && !held) contents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y) });
    else contents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: held ? ['leftbuttondown'] : [] });
  };
  const models = (index = 1) => js<{ x: number; y: number; width: number; height: number }>(`(() => {const s=document.querySelector(${quote(frame(index))}).style;return {x:parseFloat(s.left),y:parseFloat(s.top),width:parseFloat(s.width),height:parseFloat(s.height)}})()`);
  async function gesture(index: number, point: { x: number; y: number }, dx: number, dy: number): Promise<void> {
    const before = await models(index);
    mouse('mouseDown', point.x, point.y);
    await until(() => js(`document.querySelector(${quote(frame(index))}).classList.contains('is-manipulating')`), 'captura nativa de ventana');
    mouse('mouseMove', point.x + dx, point.y + dy, true);
    await until(async () => JSON.stringify(await models(index)) !== JSON.stringify(before), 'cambio de geometría');
    mouse('mouseUp', point.x + dx, point.y + dy);
    await until(() => js(`!document.querySelector(${quote(frame(index))}).classList.contains('is-manipulating')`), 'fin de gesto');
  }
  async function nativePrompt(index = 1): Promise<void> {
    await until(() => js(`(() => {
      const root=document.querySelector(${quote(frame(index))});
      const rows=root?.querySelector('.xterm-rows'); const prompt=rows && Array.from(rows.children).findLast(row=>row.textContent.trim()==='❯');
      const crumbs=root?.querySelector('.directory-crumbs');
      return !!prompt && !!crumbs && !!root.querySelector('.xterm-helper-textarea');
    })()`), 'prompt real y breadcrumbs presentes (sin afirmar anclaje inferior permanente)');
  }
  const panelPlacement = () => js<{ above: boolean; gap: number; fits: boolean; topLayer: boolean; width: number }>(`(() => {
    const p=document.querySelector('.directory-menu'),a=document.querySelector(${quote(frame(1) + ' .directory-trigger')}),v=document.querySelector('.workspace-viewport');
    const r=p.getBoundingClientRect(),b=a.getBoundingClientRect(),s=v.getBoundingClientRect();
    return {above:p.classList.contains('above'),gap:p.classList.contains('above')?b.top-r.bottom:r.top-b.bottom,
      fits:r.left>=s.left+7 && r.right<=s.right-7 && r.top>=s.top+7 && r.bottom<=s.bottom-7,topLayer:p.matches(':popover-open'),width:r.width};
  })()`);
  try {
    await loadUi(window);
    await until(() => js(`Boolean(document.querySelector('workspace-viewport:not([inert])'))`), 'workspace preparado');
    await js(`window.usabilityEpochs={}; window.usabilityTails={}; void window.desktop.terminal.onData(({id,data})=>{
      const text=(window.usabilityTails[id]??'')+data;
      for(const m of text.matchAll(/\x1b\]9781;([0-9a-f]{32});[A-Za-z0-9+/=]+\x07/g))window.usabilityEpochs[id]=m[1];
      window.usabilityTails[id]=text.slice(-1500);
    })`);
    await js(`Array.from(document.querySelectorAll('.canvas-controls button')).find(b=>b.textContent.includes('Directorio')).click()`);
    await until(() => js(`Array.from(document.querySelectorAll('.canvas-controls button')).some(b=>b.title===${quote(profile)})`), 'directorio inicial');
    await click('button[title="Nueva terminal"]'); await nativePrompt();
    const first = await id();
    assert.equal((await models()).width, 800); assert.equal((await models()).height, 420);
    await capture('01-native-prompt');
    const detail = await box(frame());
    const clip = {x:Math.floor(detail.x),y:Math.floor(detail.y),width:Math.ceil(detail.right)-Math.floor(detail.x),height:Math.ceil(detail.bottom)-Math.floor(detail.y)};
    await writeFile(join(output,'01-terminal-detail.png'),(await contents.capturePage(clip)).toPNG());
    const firstEpoch = await epoch(first);
    await write(first, "Write-Output 'RESULTADO-INFERIOR-UNO'\r");
    await until(async () => await epoch(first) !== firstEpoch && (await read()).split('\n').some(line=>line.trim()==='RESULTADO-INFERIOR-UNO'), 'salida superior conservada');
    await nativePrompt(); await capture('02-output-and-prompt');

    // All eight hit regions start outside the visible one-pixel border.
    for (const edge of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
      const r = await box(frame());
      const p = { x: edge.includes('w') ? r.x-5 : edge.includes('e') ? r.right+5 : r.x+r.width/2,
        y: edge.includes('n') ? r.y-5 : edge.includes('s') ? r.bottom+5 : r.y+r.height/2 };
      assert.equal(await js(`document.elementFromPoint(${p.x},${p.y}).classList.contains('canvas-background')`), true, edge);
      window.focus(); contents.focus();
      await until(async () => {
        mouse('mouseMove', p.x, p.y); await settle();
        return js(`getComputedStyle(document.querySelector('.canvas-background')).cursor===${quote(edge+'-resize')}`);
      }, `cursor anticipado ${edge}`);
      await gesture(1, p, edge.includes('w') ? -10 : edge.includes('e') ? 10 : 0, edge.includes('n') ? -10 : edge.includes('s') ? 10 : 0);
      assert.equal(await id(), first);
    }
    await nativePrompt();
    const beforeCli = await epoch(first);
    await write(first, `node -e "process.stdout.write('\\x1b[?1049hCLI-ACTIVE');setTimeout(()=>process.stdout.write('\\x1b[?1049l'),2200)"\r`);
    await until(async () => (await read()).includes('CLI-ACTIVE'), 'CLI de pantalla completa activo');
    const live = await box(frame());
    await gesture(1, {x:live.x+live.width/2,y:live.y-5}, 0, -10);
    assert.equal(await epoch(first), beforeCli, 'no se emite un prompt encima del CLI durante resize');
    await until(async () => await epoch(first)!==beforeCli, 'retorno del CLI al shell');
    await nativePrompt();
    await write(first, "Write-Output 'INPUT-PRESERVED'");
    await until(async () => (await read()).includes("Write-Output 'INPUT-PRESERVED'"), 'línea en edición recibida por PSReadLine');
    const editing = await box(frame());
    const editingSize = await state(first);
    await gesture(1, {x:editing.x+editing.width/2,y:editing.y-5}, 0, -36);
    await until(async () => (await state(first)).rows > editingSize.rows, 'resize confirmado por la PTY');
    await settle();
    await write(first, '\r');
    await until(async () => (await read()).split('\n').some(line=>line.trim()==='INPUT-PRESERVED'), 'entrada real conservada al redimensionar').catch(async error => { console.error(await read()); await capture('input-resize-failure'); throw error; });
    await nativePrompt();
    // Shrink to a real small terminal, leaving the PTY and history alive.
    let r = await box(frame()); const model = await models();
    await gesture(1, {x:r.right-2,y:r.bottom-2}, 280-model.width, 200-model.height);
    // Start a normal prompt at the small geometry; do not emulate keys in production.
    const smallEpoch = await epoch(first);
    await write(first, "Write-Output 'SMALL-PTY'\r");
    await until(async () => await epoch(first) !== smallEpoch && (await read()).split('\n').some(line=>line.trim()==='SMALL-PTY'), 'comando en terminal pequeña');
    await nativePrompt();
    for (const zoom of ['Acercar', 'Alejar']) {
      const beforeZoom = await state(first);
      await click('button[title="Restablecer zoom al 100 %"]');
      await click(`button[title="${zoom}"]`); await settle();
      assert.deepEqual(await state(first), beforeZoom, 'el zoom por sí solo no cambia la PTY');
      const rect = await box(frame()); const beforeResize = await models();
      const scale = await js<number>(`new DOMMatrix(getComputedStyle(document.querySelector('.canvas-world')).transform).a`);
      const point = {x:rect.x-5,y:rect.y+rect.height/2};
      await until(async () => { mouse('mouseMove',point.x,point.y); await settle(); return js(`getComputedStyle(document.querySelector('.canvas-background')).cursor==='w-resize'`); }, 'margen exterior tras zoom');
      const priorPty = await state(first);
      await gesture(1,point,-12,0);
      await until(async () => (await state(first)).cols !== priorPty.cols, 'resize exterior confirmado a escala');
      assert.ok(Math.abs((await models()).width-beforeResize.width-12/scale)<1.5/scale);
      assert.equal(await id(),first);
    }
    await click('button[title="Restablecer zoom al 100 %"]');
    // This scenario specifically exercises an upward overlay. Give the adaptive
    // picker enough space above its anchor before arranging the adjacent frame.
    const viewportBounds = await box('.workspace-viewport');
    const smallBounds = await box(frame()), smallGrip = await box(frame()+' .spatial-window-grip');
    await gesture(1, {x:smallGrip.x+smallGrip.width/2,y:smallGrip.y+smallGrip.height/2}, 0,
      Math.min(viewportBounds.y+360,viewportBounds.bottom-440)-smallBounds.y);
    assert.equal(await id(), first);
    await click('button[title="Nueva terminal"]'); await nativePrompt(2);
    const second = await id(2);
    const a = await box(frame(1)), grip = await box(frame(2)+' .spatial-window-grip');
    const b = await box(frame(2));
    await gesture(2, {x:grip.x+grip.width/2,y:grip.y+grip.height/2}, a.right-b.x-1, a.y-b.y);
    // Focus the first frame without sending input to xterm.
    await js(`document.querySelector(${quote(frame(1))}).focus({preventScroll:true})`);
    await click(frame(1)+' .directory-trigger');
    await until(() => js(`document.querySelector('.directory-menu')?.matches(':popover-open') ?? false`), 'popover en top layer');
    await until(async () => { const p=await panelPlacement(); return p.fits && p.above && Math.abs(p.gap-8)<1; }, 'anclaje superior al breadcrumb');
    assert.equal((await panelPlacement()).width, 420);
    const small = await box(frame(1)), panel = await box('.directory-menu'), neighbor = await box(frame(2));
    assert.ok(panel.width>small.width && panel.y<small.y, 'el panel sale del marco pequeño');
    const overlap = {x:Math.max(small.right+12,neighbor.x+12,panel.x+12), y:Math.max(panel.y,neighbor.y)+30};
    assert.ok(overlap.x<panel.right && overlap.y<panel.bottom);
    assert.equal(await js(`Boolean(document.elementFromPoint(${overlap.x},${overlap.y})?.closest('.directory-menu'))`), true, 'panel por encima de la ventana adyacente');
    const beforePanel = await state(first);
    await capture('03-small-floating-selector');
    await click(frame(2)+' .directory-trigger');
    await until(() => js(`document.querySelectorAll('.directory-menu').length===1 && !!document.querySelector(${quote(frame(2)+' .directory-menu')})`), 'un solo selector entre terminales');
    await click(frame(1)+' .directory-trigger');
    await until(async () => { const p=await panelPlacement(); return p.fits && Math.abs(p.gap-8)<1; }, 'anclaje al volver a la primera terminal');
    await click('button[title="Alejar"]'); await click('button[title="Alejar"]');
    await until(async () => { const p=await panelPlacement();return p.fits && Math.abs(p.gap-8)<1; }, 'overlay anclado después de zoom');
    assert.deepEqual(await state(first), beforePanel, 'abrir/zoom no redimensionan PTY');
    await js(`document.querySelector('.workspace-viewport').focus()`);
    contents.sendInputEvent({type:'keyDown',keyCode:'Right'});contents.sendInputEvent({type:'keyUp',keyCode:'Right'});
    await until(async () => { const p=await panelPlacement();return p.fits && Math.abs(p.gap-8)<1; }, 'overlay anclado después de pan');
    await capture('04-zoom-floating-selector');
    contents.sendInputEvent({type:'keyDown',keyCode:'Escape'});contents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    await until(() => js(`!document.querySelector('.directory-menu')`), 'Escape cierra fuera del panel');
    await click('button[title="Restablecer zoom al 100 %"]');
    // In a narrow gap a neighbor's content wins over another frame's outside hit area.
    const adjacent = await box(frame(2));
    mouse('mouseDown', adjacent.x+8, adjacent.y+85); await settle(); mouse('mouseUp',adjacent.x+8,adjacent.y+85);
    assert.equal(await js(`document.querySelectorAll('.is-manipulating').length`), 0);
    await js(`document.querySelector(${quote(frame(1))}).focus({preventScroll:true})`);
    await click(frame(1)+' .directory-trigger');
    await until(() => js(`Boolean(document.querySelector('.directory-row .directory-entry'))`), 'lista flotante');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entry')).some(b=>b.title===${quote(destination)})`), 'destino Unicode en selector');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entry')).some(b=>b.title===${quote(destination)} && !b.disabled) && !document.querySelector('.directory-menu [role=status]')`), 'destino inmediato disponible');
    await js(`Array.from(document.querySelectorAll('.directory-entry')).find(b=>b.title===${quote(destination)}).click()`);
    await until(() => state(first).then(value=>value.cwd===destination), 'cwd inmediato confirmado por Main');
    await until(() => js(`document.querySelector('.directory-exploring')?.title===${quote(destination)} && document.activeElement===document.querySelector('.directory-menu input')`), 'navegación inmediata conserva explorador y foco del filtro');
    contents.sendInputEvent({type:'keyDown',keyCode:'Escape'});contents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement===document.querySelector(${quote(frame(1)+' .terminal-emulator .xterm-helper-textarea')})`), 'cambio visual devuelve foco al xterm propietario').catch(async error => {
      console.error(await js(`({menu:!!document.querySelector('.directory-menu'),message:document.querySelector('.directory-menu [role=status]')?.textContent,entries:Array.from(document.querySelectorAll('.directory-entry')).map(b=>({path:b.title,disabled:b.disabled})),focus:document.activeElement?.outerHTML.slice(0,180)})`)); throw error;
    });
    await nativePrompt();
    await until(() => js(`Array.from(document.querySelectorAll(${quote(frame(1)+' .directory-crumbs button')})).at(-1)?.title===${quote(destination)}`), 'cwd visual actualizado por el shell').catch(async error => { console.error(await js(`({paths:Array.from(document.querySelectorAll(${quote(frame(1)+' .directory-crumbs button')})).map(b=>b.title),tail:window.usabilityTails[${quote(first)}]})`)); throw error; });
    assert.notEqual(await id(1), second);
    assert.equal(await id(1), first);
    assert.equal((await state(first)).status, 'running');
    assert.equal((await state(second)).cwd, profile, 'selector conserva el cwd vecino');
    await capture('05-directory-changed');
    await click(frame(1)+' .directory-trigger');
    await until(() => js(`document.querySelector('.directory-menu')?.matches(':popover-open') ?? false`), 'panel abierto antes de cerrar su terminal');
    await click(frame(1)+' .spatial-window-close');
    await until(async () => manager.count===1, 'cerrar solo la PTY propietaria del panel');
    assert.equal(await js(`document.querySelectorAll('.directory-menu').length`),0);
    assert.equal(await id(1),second,'la sesión vecina permanece intacta');
    assert.deepEqual(errors, []);
    await writeFile(join(output,'results.json'),JSON.stringify({platform:process.platform,electron:process.versions.electron,dpr:process.env.ORBITA_TEST_DPI??'1',default:{width:800,height:420},outsideSlopCssPixels:7,prompt:'native cursor-following; permanent bottom pinning not implemented',popover:'manual top layer',sessions:manager.count},null,2));
    console.log(`Terminales: entrada nativa sin anclaje permanente, salida conservada, ocho bordes exteriores, tamaño 800×420, panel fuera del marco/encima de vecinos, zoom, pan, Escape y cambio de directorio. Capturas: ${output}`);
  } catch (error) {
    try { await capture('failure'); await writeFile(join(output, 'failure.json'), JSON.stringify(await js(`({focus:document.activeElement?.outerHTML.slice(0,500),body:document.body.innerText,rows:[...document.querySelectorAll('spatial-window-frame .terminal-emulator .xterm-rows > div')].map(r=>r.textContent),tails:window.usabilityTails})`), null, 2)); }
    catch (diagnosticError) { console.error('Diagnóstico incompleto', diagnosticError); }
    throw error;
  } finally { await manager.shutdown(); await projects.drain(); console.log(`Native shutdown/drain: terminal-usability; sessions=${manager.count}`); window.destroy(); try { rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100}); } catch { /* Chromium may retain the temporary profile until exit. */ } }
}
const timeout=setTimeout(()=>{console.error('Timeout de usabilidad');app.exit(1);},100000);
void run().then(()=>{clearTimeout(timeout);app.exit(0)},error=>{clearTimeout(timeout);console.error(error);app.exit(1)});
