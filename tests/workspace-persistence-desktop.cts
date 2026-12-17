import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { app, dialog, type BrowserWindow } from 'electron';
import type { WorkspaceCollection, WorkspaceSnapshot } from '../src/shared/workspace-api.js';

const profile = process.env.ORBITA_TEST_PROFILE ?? '';
assert.ok(profile);
const stage = process.env.ORBITA_TEST_STAGE;
app.setPath('userData', profile);
const path = join(profile, 'workspaces.json');
const proof = join(profile, 'test-proof.json');
let pick = 0;
// Keep the real production app and IPC; replace only the interactive OS dialog's answer.
Object.defineProperty(dialog, 'showOpenDialog', { value: async () => ({ canceled: false, filePaths: [join(profile, pick++ ? 'dos' : 'uno')] }) });
const created = once(app, 'browser-window-created');
// Assert first-start disk state BEFORE startup autosave/maximization can legitimately write it.
if (stage === 'write') assert.equal(existsSync(path), false);
// This suite exercises the production workspace; onboarding is covered by test:visual.
process.argv.push('--workspace');
require('../src/main/index.cjs');

async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 15_000; Date.now() < end;) {
    const value = await read();
    if (check(value)) return value;
    await delay(40);
  }
  throw new Error(`No se verificó: ${label}`);
}
interface Frame { id: string; session: string; title: string; x: number; y: number; width: number; height: number; order: number; active: boolean; running: boolean }

async function run() {
  const [, window] = await created as [unknown, BrowserWindow];
  const contents = window.webContents;
  contents.setBackgroundThrottling(false);
  const evalJs = <T,>(text: string): Promise<T> => contents.executeJavaScript(text);
  const settle = () => evalJs('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const disk = async (): Promise<WorkspaceSnapshot | null> => {
    const catalog = JSON.parse(await readFile(path, 'utf8').catch(() => 'null')) as WorkspaceCollection | null;
    return catalog?.workspaces.find(entry => entry.layout.id === catalog.activeId)?.layout ?? null;
  };
  const frames = () => evalJs<Frame[]>(`[...document.querySelectorAll('spatial-window-frame')].map(el => ({
    id: el.dataset.windowId, session: el.querySelector('orbita-terminal-view').dataset.sessionId, title: el.querySelector('h2').textContent.trim(),
    x: parseFloat(el.style.left),y:parseFloat(el.style.top),width:parseFloat(el.style.width),height:parseFloat(el.style.height),
    order: Number(el.style.zIndex),active:el.classList.contains('is-active'),running:el.querySelector('.terminal-view-status').textContent.includes('En ejecución')
  }))`);
  const camera = () => evalJs<{ x: number; y: number; scale: number }>(`(() => {const m=new DOMMatrix(getComputedStyle(document.querySelector('.canvas-world')).transform);return {x:m.e,y:m.f,scale:m.a}})()`);
  const click = (selector: string) => evalJs(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const key = (keyCode: string) => {
    contents.sendInputEvent({ type: 'keyDown', keyCode });
    contents.sendInputEvent({ type: 'keyUp', keyCode });
  };

  if (contents.isLoadingMainFrame() || !contents.getURL()) await once(contents, 'did-finish-load');
  await until(() => evalJs(`Boolean(document.querySelector('workspace-viewport:not([inert])'))`), Boolean, 'hidratación');
  if (!window.isMaximized()) { const maximized = once(window, 'maximize'); window.maximize(); await maximized; }
  contents.focus();
  await settle();
  if (stage === 'write') {
    assert.equal((await disk())?.windows.length ?? 0, 0, 'primer arranque sin ventanas restauradas');
    for (const profileName of ['powershell', 'cmd']) {
      await evalJs(`(() => { const select=document.querySelector('select[aria-label="Shell de nuevas terminales"]'); select.value=${JSON.stringify(profileName)};select.dispatchEvent(new Event('change',{bubbles:true}));
        [...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Directorio…').click(); })()`);
      await until(() => evalJs(`!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Directorio…').disabled`), Boolean, 'directorio elegido');
      for (let index = 0; index < 2; index++) { await click('button[title="Nueva terminal"]'); await settle(); }
    }
    await until(frames, list => list.length === 4 && list.every(item => item.running), 'cuatro PTY iniciales');
    await until(disk, value => value?.windows.length === 4, 'guardado automático');
    const prior = await disk();
    const last = (await frames()).at(-1)!;
    async function gesture(target: string, dx: number, dy: number) {
      const point = await evalJs<{ x: number; y: number }>(`(() => {const box=document.querySelector('spatial-window-frame:last-of-type ${target}').getBoundingClientRect(); return {x:Math.round(box.left+box.width/2),y:Math.round(box.top+box.height/2)}})()`);
      const send = (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number, y: number) => contents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftbuttondown'] : [] });
      send('mouseDown', point.x, point.y);
      await until(() => evalJs('document.querySelector("spatial-window-frame:last-of-type").classList.contains("is-manipulating")'), Boolean, `captura en ${target}`);
      send('mouseMove', point.x + dx, point.y + dy); await settle();
      send('mouseUp', point.x + dx, point.y + dy); await settle();
    }
    await gesture('.spatial-window-grip', -34, -24);
    await gesture('[data-edge=nw]', -25, -20);
    const changed = (await frames()).at(-1)!;
    assert.notEqual(changed.x, last.x);
    assert.notEqual(changed.width, last.width);
    await click('button[title="Acercar"]');
    await settle();
    await evalJs(`document.querySelector('.workspace-viewport').focus()`);
    key('Left'); key('Up'); await settle();
    const expected = await camera();
    assert.notDeepEqual(expected, prior?.camera);
    await writeFile(proof, JSON.stringify({ camera: expected, frames: await frames() }));
    // Simulate a final action and immediate OS close, before the debounce can fire.
    const final = await evalJs<{ x: number; y: number; scale: number }>(`(() => {
      const view = document.querySelector('.workspace-viewport');
      view.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft',bubbles:true}));
      const m=new DOMMatrix(getComputedStyle(document.querySelector('.canvas-world')).transform);return {x:m.e+32,y:m.f,scale:m.a};
    })()`);
    const record = JSON.parse(await readFile(proof, 'utf8'));
    // Read the intended camera again after the frame has rendered; native close will flush current state.
    await settle();
    record.camera = await camera();
    assert.deepEqual(record.camera, final);
    await writeFile(proof, JSON.stringify(record));
    assert.notDeepEqual((await disk())?.camera, record.camera, 'todavía no guardado por debounce');
    console.log('Proceso 1: cuatro PTY, dos directorios, perfiles, posiciones y guardado automático; cierre con cámara pendiente.');
    window.close();
  } else if (stage === 'repair') {
    const broken = await until(frames, list => list.length === 4 && list.filter(frame => frame.running).length === 2, 'dos shells restauradas con directorio disponible');
    await until(() => evalJs(`document.querySelectorAll('.terminal-repair').length`), count => count === 2, 'configuración corregible en los dos marcos fallidos');
    const selector = `spatial-window-frame[data-window-id="${broken[0].id}"]`;
    await evalJs(`(() => { const repair = document.querySelector(${JSON.stringify(selector + ' .terminal-repair')});
      [...repair.querySelectorAll('button')].find(button=>button.textContent==='Personal').click();
      [...repair.querySelectorAll('button')].find(button=>button.textContent==='Reintentar').click(); })()`);
    const repaired = await until(frames, list => list[0]?.running && list[0].id === broken[0].id, 'reparar sin sustituir el identificador del marco');
    assert.deepEqual(repaired.slice(2).map(frame => frame.session), broken.slice(2).map(frame => frame.session));
    await until(disk, file => file?.windows[0].terminal.cwd === homedir() && file.windows[1].terminal.cwd === join(profile, 'uno'), 'persistencia de la corrección sin perder la configuración original de la otra terminal');
    console.log('Proceso 3: fallo de directorio aislado, configuración conservada y reparación desde el marco.');
    app.quit();
  } else {
    const saved = await disk();
    const expected: { camera: { x: number; y: number; scale: number }; frames: Frame[] } = JSON.parse(await readFile(proof, 'utf8'));
    assert.ok(saved);
    const restored = await until(frames, list => list.length === 4 && list.every(item => item.running), 'cuatro PTY restauradas');
    const layout = (items: Frame[]) => items.map(({ session: _session, running: _running, ...frame }) => frame);
    assert.deepEqual(layout(restored), layout(expected.frames));
    assert.deepEqual(await camera(), expected.camera);
    for (const key of ['x', 'y', 'scale'] as const) assert.ok(Math.abs(saved.camera[key] - expected.camera[key]) < 0.001, `cámara persistida: ${key}`);
    assert.equal(new Set(restored.map(frame => frame.session)).size, 4);
    assert.ok(restored.every(frame => !expected.frames.some(previous => frame.session === previous.session)));
    assert.deepEqual(saved.windows.map(frame => frame.terminal), ['uno', 'uno', 'dos', 'dos'].map((directory, index) => ({ profile: index < 2 ? 'powershell' : 'cmd', cwd: join(profile, directory) })));
    const active = restored.find(frame => frame.active)!;
    const body = `spatial-window-frame[data-window-id="${active.id}"]`;
    await evalJs(`document.querySelector(${JSON.stringify(`${body} .xterm-helper-textarea`)}).focus({preventScroll:true})`);
    await contents.insertText('echo REAPERTURA-ORB'); key('Enter');
    const output = () => evalJs<string>(`[...document.querySelectorAll(${JSON.stringify(`${body} .xterm-rows > div`)})].map(row=>row.textContent.trim()).join('\\n')`);
    await until(output, text => text.split('\n').includes('REAPERTURA-ORB') || text.split('\\n').includes('REAPERTURA-ORB'), 'comando en terminal restaurada');
    if (process.env.ORBITA_TEST_CODEX === '1') {
      await contents.insertText('codex.cmd --version'); key('Enter');
      await until(output, text => /codex-cli\s+\d/i.test(text), 'Codex CLI tras restauración');
    }
    console.log('Proceso 2: layout, cámara, orden y perfiles recuperados; nuevas PTY sin duplicados y shell interactiva.');
    app.quit();
  }
}

void run().catch(error => { console.error(error); process.exitCode = 1; app.quit(); });
