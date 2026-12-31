import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, BrowserWindow, protocol, type WebContents } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { GitContextHub } from '../src/main/git-context.cjs';

const profile = mkdtempSync(join(tmpdir(), 'orbita-directory-'));
const visual = process.env.ORBITA_DIRECTORY_VISUAL === '1';
const root = resolve(__dirname, '../../..');
const captureDir = join(root, 'dist', 'visual-terminal-directory');
const variants = ['terminal_dir_updated_cwd', 'terminal_dir_opened', 'terminal_dir_search_filter', 'terminal_dir_nested_navigation',
  'terminal_dir_ready_to_confirm', 'terminal_dir_drives_recent', 'directory_selector_close_up'];
const defaultReference = 'default_workspace';
if (visual) protocol.registerSchemesAsPrivileged([
  { scheme: 'workspace', privileges: { standard: true, secure: true } },
  { scheme: 'orbita-reference', privileges: { standard: true, secure: true } },
]);
app.setPath('userData', profile);
if (process.env.ORBITA_TEST_DPI) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI);
const name = "Prueba [x] & 'á'";
mkdirSync(join(profile, name, 'Hija'), { recursive: true });
app.on('quit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch {} });

async function until(check: () => Promise<boolean>, name: string, timeout = 9000) {
  for (const end = Date.now() + timeout; Date.now() < end;) { if (await check()) return; await wait(40); }
  throw new Error(`No se verificó: ${name}`);
}

async function capture(contents: WebContents, selector: string, filename: string) {
  await contents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))');
  const rect = await contents.executeJavaScript(`(() => {
    const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    const x = Math.max(0, Math.floor(box.left)), y = Math.max(0, Math.floor(box.top));
    return { x, y, width: Math.min(innerWidth, Math.ceil(box.right)) - x, height: Math.min(innerHeight, Math.ceil(box.bottom)) - y };
  })()`);
  assert.ok(rect.width > 0 && rect.height > 0, selector);
  const image = await contents.capturePage(rect);
  assert.equal(image.isEmpty(), false);
  await writeFile(join(captureDir, filename), image.toPNG());
}

async function inspectTypography(contents: WebContents, selector: string, filename: string) {
  const style = await contents.executeJavaScript(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    const css = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return { text: node.textContent.trim(), family: css.fontFamily, size: css.fontSize, weight: css.fontWeight,
      lineHeight: css.lineHeight, spacing: css.letterSpacing, color: css.color, padding: css.padding,
      rowHeight: node.parentElement.offsetHeight, scale: rect.height / node.offsetHeight, dpr: devicePixelRatio };
  })()`);
  const debug = contents.debugger;
  debug.attach('1.3');
  try {
    await debug.sendCommand('DOM.enable');
    await debug.sendCommand('CSS.enable');
    const { root } = await debug.sendCommand('DOM.getDocument');
    const { nodeId } = await debug.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await debug.sendCommand('CSS.getPlatformFontsForNode', { nodeId });
    assert.ok(fonts.some((font: { isCustomFont: boolean; familyName: string }) => font.isCustomFont && font.familyName === 'Geist Mono'), 'Geist Mono debe renderizar los caracteres, no solo declararse en CSS.');
    await writeFile(join(captureDir, filename), JSON.stringify({ ...style, fonts }, null, 2));
  } finally { debug.detach(); }
}

async function references(): Promise<void> {
  const originals = new Map(await Promise.all(variants.map(async name => [name, await readFile(join(root, 'docs/template/stitch_rbita_spatial_developer_workspace_terminaldir', name, 'code.html'), 'utf8')] as const)));
  originals.set(defaultReference, await readFile(join(root, 'docs/template', defaultReference, 'code.html'), 'utf8'));
  const styles = join(root, 'src/renderer/styles/design-system');
  const [fonts, config] = await Promise.all([readFile(join(styles, '_fonts.scss'), 'utf8'), readFile(join(styles, 'tokens.json'), 'utf8')]);
  const postcss: typeof import('postcss') = require('postcss');
  const tailwind: (config: unknown) => import('postcss').Plugin = require('tailwindcss');
  const css = await postcss([tailwind({ darkMode: 'class', content: [...originals.values()].map(raw => ({ raw, extension: 'html' })), theme: { extend: JSON.parse(config) } })])
    .process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined });
  protocol.handle('orbita-reference', async request => {
    const url = new URL(request.url);
    if (url.host !== 'app' || request.method !== 'GET') return new Response(null, { status: 404 });
    if (url.pathname === '/reference.css') return new Response(fonts + css.css, { headers: { 'Content-Type': 'text/css' } });
    const font = /^\/assets\/fonts\/([a-zA-Z0-9_-]+\.woff2)$/.exec(url.pathname);
    if (font) return new Response(await readFile(join(root, 'src/renderer/assets/fonts', font[1])), { headers: { 'Content-Type': 'font/woff2' } });
    const html = originals.get(url.pathname.slice(1));
    if (!html) return new Response(null, { status: 404 });
    return new Response(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<link\b[^>]*>/g, '')
      .replace('</head>', '<link rel="stylesheet" href="/reference.css"></head>'), { headers: {
        'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'",
      } });
  });
  const reference = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  try {
    for (const name of [...variants, defaultReference]) {
    await reference.loadURL(`orbita-reference://app/${name}`);
    await reference.webContents.executeJavaScript('document.fonts.ready');
      const selector = name === 'directory_selector_close_up' ? 'body > div' : 'article.col-span-7';
      // An upward panel can protrude beyond the reference article: use the union of both boxes.
      await reference.webContents.executeJavaScript(`(() => {
        const main = document.querySelector(${JSON.stringify(selector)});
        for (const node of document.body.querySelectorAll('*')) {
          if (node !== main && !main.contains(node) && !node.contains(main)) node.style.visibility = 'hidden';
        }
        const panel = main.querySelector('section');
        const rects = [main.getBoundingClientRect(), ...(panel ? [panel.getBoundingClientRect()] : [])];
        const bounds = document.createElement('div'); bounds.id = 'capture-bounds';
        const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
        Object.assign(bounds.style, {position:'fixed',pointerEvents:'none',left:left+'px',top:top+'px',width:Math.max(...rects.map(r=>r.right))-left+'px',height:Math.max(...rects.map(r=>r.bottom))-top+'px'});
        document.body.append(bounds);
      })()`);
      await capture(reference.webContents, '#capture-bounds', `${name}-stitch.png`);
      if (name === 'terminal_dir_updated_cwd') await inspectTypography(reference.webContents, `${selector} button.font-mono.text-mono-sm`, 'breadcrumb-stitch-typography.json');
      if (name === defaultReference) await inspectTypography(reference.webContents, `${selector} .text-mono-md .text-accent`, 'terminal-stitch-typography.json');
    }
  } finally { reference.destroy(); }
}

async function run() {
  await app.whenReady();
  registerUiProtocol();
  const window = createWindow();
  const other = createWindow(false);
  registerDesktopIpc(() => window);
  const hub = new GitContextHub(id => manager.notifyGit(id));
  const projects = registerProjectIpc(profile, () => window, async () => profile, undefined, undefined, undefined, hub);
  const manager = registerTerminalIpc(async () => profile, undefined, undefined, undefined, undefined, undefined, hub);
  registerWorkspaceIpc(profile, () => window, undefined, { loaded: projects.workspaceLoaded });
  manager.allow(window.webContents, 'workspace');
  manager.allow(other.webContents, 'lab');
  const contents = window.webContents;
  // Automated input/capture must progress even if another desktop window occludes the fixture.
  contents.setBackgroundThrottling(false);
  const errors: string[] = [];
  contents.on('console-message', event => { if (event.level === 'error') { errors.push(event.message); console.error(event.message); } if (event.level === 'warning') console.warn(event.message); });
  const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const quote = JSON.stringify;
  const frame = (index: number) => `spatial-window-frame:nth-of-type(${index})`;
  const click = async (selector: string) => {
    await until(() => js(`Boolean(document.querySelector(${quote(selector)}))`), `elemento disponible: ${selector}`);
    await js(`document.querySelector(${quote(selector)}).click()`);
  };
  const path = (index: number) => js<string>(`Array.from(document.querySelectorAll(${quote(`${frame(index)} .directory-crumbs button`)})).at(-1)?.title ?? ''`);
  const id = (index: number) => js<string>(`document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`);
  const input = (index: number, command: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${quotePlaceholder(index)}, ${quote(command + '\r')})`);
  function quotePlaceholder(index: number): string { return `document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`; }
  const selectButton = async (selector: string, text: string) => {
    await until(() => js(`Array.from(document.querySelectorAll(${quote(selector)})).some(b=>b.textContent.trim()===${quote(text)}||b.getAttribute('aria-label')===${quote(text)})`), `botón disponible: ${text}`);
    await js(`Array.from(document.querySelectorAll(${quote(selector)})).find(b=>b.textContent.trim()===${quote(text)}||b.getAttribute('aria-label')===${quote(text)}).click()`);
  };
  const settle = () => js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const screenshot = async (name: string, selector = frame(1)) => {
    if (!visual) return;
    await capture(contents, selector, `${name}-orbita.png`);
    if (name === 'terminal_dir_updated_cwd') await inspectTypography(contents, `${selector} .directory-crumbs button:not(.directory-trigger)`, 'breadcrumb-orbita-typography.json');
  };
  async function promptMetrics(index: number) {
    const target = `${frame(index)} .xterm-rows`;
    await until(() => js(`Array.from(document.querySelectorAll(${quote(target + ' > div')})).some(row => row.textContent.trim() === '❯')`), 'prompt compacto dibujado por xterm');
    const metrics = await js<{ height: number; size: string; weight: string; color: string; cursor: string; cursorStyle: string; dpr: number }>(`(() => {
      const rows = document.querySelector(${quote(target)});
      const row = Array.from(rows.children).find(row => row.textContent.trim() === '❯');
      const arrow = Array.from(row.querySelectorAll('span')).find(span => span.textContent.trim() === '❯');
      const style = getComputedStyle(arrow);
      const cursor = rows.querySelector('.xterm-cursor');
      return { height: parseFloat(row.style.height || getComputedStyle(row).height), size: style.fontSize, weight: style.fontWeight, color: style.color,
        cursor: cursor ? getComputedStyle(cursor).backgroundColor : '', cursorStyle: cursor?.className ?? '', dpr: devicePixelRatio };
    })()`);
    assert.ok(Math.abs(metrics.height - 18) <= 1 / metrics.dpr, JSON.stringify(metrics));
    assert.equal(metrics.size, '12px');
    assert.equal(metrics.weight, '400');
    assert.equal(metrics.color, 'rgb(0, 205, 255)');
    return metrics;
  }

  try {
    if (visual) await mkdir(captureDir, { recursive: true });
    window.maximize();
    await Promise.all([loadUi(window), loadUi(other, 'lab')]);
    window.focus();
    await until(() => js(`Boolean(document.querySelector('workspace-viewport:not([inert])'))`), 'workspace listo');
    await selectButton('.canvas-controls button', 'Directorio…');
    await until(() => js(`Array.from(document.querySelectorAll('.canvas-controls button')).some(b=>b.title===${quote(profile)})`), 'directorio inicial');
    await js(`window.directoryEpochs={};window.directoryTails={};void window.desktop.terminal.onData(({id,data})=>{
      const text=(window.directoryTails[id] ?? '')+data;
      for(const match of text.matchAll(/\x1b\]9781;([0-9a-f]{32});[A-Za-z0-9+/=]+\x07/g)) window.directoryEpochs[id]=match[1];
      window.directoryTails[id]=text.slice(-1200);
    })`);
    await click('button[title="Nueva terminal"]');
    await until(async () => (await path(1)).toLowerCase() === realpathSync(profile).toLowerCase(), 'breadcrumb inicial').catch(async error => {
      console.error(await js(`({actual:document.querySelector('.directory-crumbs button:last-of-type')?.title, metadata:Object.keys(window.directoryEpochs).length, height:document.querySelector('.xterm')?.offsetHeight, raw:JSON.stringify(Object.values(window.directoryTails)).slice(-450)})`)); throw error;
    });
    const first = await id(1);
    await promptMetrics(1);
    if (visual) {
      const epoch = await js<string>(`window.directoryEpochs[${quote(first)}]`);
      await input(1, `1..25 | ForEach-Object { Write-Output ('Salida de validación ' + $_) }`);
      await until(() => js(`window.directoryEpochs[${quote(first)}] !== ${quote(epoch)}`), 'prompt visible con historial para captura');
    }
    assert.equal((await other.webContents.executeJavaScript(`window.desktop.terminal.listDirectories(${quote(first)},null,'')`)).error.code, 'NOT_AUTHORIZED');
    assert.equal((await js<{ error: { code: string } }>(`window.desktop.terminal.listDirectories(${quote(first)},'\\\\.\\C:','')`)).error.code, 'INVALID_CWD');
    await until(() => js(`window.desktop.terminal.getState(${quote(first)}).then(r=>r.ok && r.value.rows===document.querySelector(${quote(`${frame(1)} .terminal-emulator .xterm-rows`)}).children.length)`), 'cuadrícula inicial confirmada por la PTY y el renderer');
    const browsingState = await js<{ ok: boolean; value: { id: string; rows: number } }>(`window.desktop.terminal.getState(${quote(first)})`);
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-entry'))`), 'carpetas iniciales');
    await screenshot('terminal_dir_opened');
    await selectButton('.directory-menu button', 'Unidades');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entry-name')).some(b=>/^[A-Z]:/.test(b.textContent.trim()))`), 'unidades del equipo');
    await screenshot('terminal_dir_drives_recent');
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'explorador abierto');
    await js(`(() => {const input=document.querySelector('.directory-menu input');input.value='prueba';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(() => js(`(() => {const rows=[...document.querySelectorAll('.directory-entry')];return rows.length===1 && rows[0].title.endsWith(${quote(name)}) && rows[0].querySelector('mark')?.textContent.toLowerCase()==='prueba' && !document.querySelector('.directory-menu [role=status]');})()`), 'filtro por nombre y coincidencia resaltada');
    await screenshot('terminal_dir_search_filter');
    await js(`document.querySelector('.directory-menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
    assert.ok(await js(`document.activeElement.matches('.directory-entries button')`));
    await click('.directory-entry');
    await until(async () => (await path(1)).endsWith(name) && await js(`Boolean(document.querySelector('.directory-menu')) && document.querySelector('.directory-menu input').value === '' && Array.from(document.querySelectorAll('.directory-entry')).some(b => b.textContent.includes('Hija'))`), 'cambio inmediato y subcarpetas visibles');
    await screenshot('terminal_dir_updated_cwd');
    if (visual) await js(`(() => {
      const component=document.querySelector('orbita-directory-picker');
      const rects=['.directory-crumbs','.directory-menu'].map(s=>component.querySelector(s).getBoundingClientRect());
      const left=Math.min(...rects.map(r=>r.left)),top=Math.min(...rects.map(r=>r.top));
      const overlay=document.createElement('div'); overlay.id='terminal-detail-crop';
      Object.assign(overlay.style,{position:'fixed',pointerEvents:'none',left:left+'px',top:top+'px',width:Math.max(...rects.map(r=>r.right))-left+'px',height:Math.max(...rects.map(r=>r.bottom))-top+rects[0].height+'px'});
      document.body.append(overlay);
    })()`);
    await screenshot('directory_selector_close_up', '#terminal-detail-crop');
    if (visual) await js(`document.querySelector('#terminal-detail-crop').remove()`);
    assert.equal(await id(1), first);
    assert.equal(manager.count, 1);
    assert.ok(await js(`document.querySelector('.directory-exploring').title.endsWith(${quote(name)})`));
    await screenshot('terminal_dir_nested_navigation');
    // Navigation changes the PTY cwd while retaining the same session and grid.
    const navigatedState = await js<{ ok: boolean; value: { id: string; rows: number } }>(`window.desktop.terminal.getState(${quote(first)})`);
    assert.equal(navigatedState.value.id, browsingState.value.id);
    assert.equal(navigatedState.value.rows, browsingState.value.rows);
    await selectButton('.directory-menu button', 'Directorio superior');
    await until(async () => (await path(1)).toLowerCase() === realpathSync(profile).toLowerCase(), 'regreso al directorio padre');
    assert.ok(await js(`Boolean(document.querySelector('.directory-menu'))`));
    await click(`.directory-entry[title=${quote(join(profile, name))}]`);
    await until(async () => (await path(1)).endsWith(name), 'regreso a la carpeta');
    await selectButton('.directory-menu button', 'Cancelar');
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'foco devuelto al cerrar');
    if (visual) {
      await capture(contents, frame(1), `${defaultReference}-orbita.png`);
      await js(`Array.from(document.querySelectorAll(${quote(`${frame(1)} .xterm-rows > div span`)})).find(el => el.textContent.includes('Salida de validación'))?.setAttribute('data-typography-sample','true')`);
      await inspectTypography(contents, '[data-typography-sample]', 'terminal-orbita-typography.json');
      const metrics = await promptMetrics(1);
      assert.ok(metrics.cursorStyle.includes('xterm-cursor-block'), JSON.stringify(metrics));
      assert.equal(metrics.cursor, 'rgb(212, 140, 70)');
      await writeFile(join(captureDir, 'prompt-orbita-metrics.json'), JSON.stringify(metrics, null, 2));
    }
    await click(`${frame(1)} .directory-trigger`);
    await selectButton('.directory-menu button', 'Recientes');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entry')).some(b=>b.title.endsWith(${quote(name)}))`), 'recientes registra la ruta confirmada');
    await selectButton('.directory-menu button', 'Unidades');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entry-name')).some(b=>/^[A-Z]:/.test(b.textContent.trim()))`), 'unidades y recientes reales para captura');
    await screenshot('terminal_dir_drives_recent');
    await selectButton('.directory-menu button', 'Cancelar');
    assert.equal((await input(1, 'cd Hija')).ok, true);
    await until(async () => (await path(1)).endsWith('\\Hija'), 'seguimiento de cd manual');
    const deleted = join(profile, name, 'Hija', 'Borrable');
    mkdirSync(deleted);
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entries button')).some(b=>b.title===${quote(deleted)})`), 'carpeta para probar eliminación');
    rmSync(deleted, { recursive: true });
    await click(`.directory-entries button[title=${quote(deleted)}]`);
    await until(() => js(`document.querySelector('.directory-menu [role=status]')?.textContent.includes('directorio local') ?? false`), 'error visible al eliminar carpeta');
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    await js(`document.querySelector('.directory-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    // Scrollback places the next real prompt near the bottom: menu must open upward.
    const oldEpoch = await js<string>(`window.directoryEpochs[${quote(first)}]`);
    await input(1, `1..25 | ForEach-Object { Write-Output ('SCROLLORB' + $_) }`);
    await until(() => js(`window.directoryEpochs[${quote(first)}] !== ${quote(oldEpoch)}`), 'prompt después de salida larga');
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu.above'))`), 'selector abre hacia arriba');
    assert.ok(await js(`(() => {const menu=document.querySelector('.directory-menu').getBoundingClientRect();const surface=document.querySelector('.workspace-viewport').getBoundingClientRect();return menu.top>=surface.top-1 && menu.bottom<=surface.bottom+1})()`));
    await selectButton('.directory-menu button', 'Cancelar');
    await click('button[title="Nueva terminal"]');
    await until(async () => !!await path(2), 'segundo prompt').catch(async error => {
      console.error(await js(`Array.from(document.querySelectorAll('orbita-terminal-view')).map(v=>({status:v.querySelector('.terminal-view-status')?.textContent,epoch:!!window.directoryEpochs[v.dataset.sessionId],height:v.querySelector('.xterm')?.offsetHeight,view:v.querySelector('.xterm-rows')?.textContent.slice(0,4),raw:JSON.stringify(window.directoryTails[v.dataset.sessionId])}))`)); throw error;
    });
    assert.notEqual(await id(1), await id(2));
    assert.equal(await path(2), realpathSync(profile));
    const second = await id(2);
    await promptMetrics(2);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'abrir antes de Escape');
    await js(`document.querySelector('.directory-menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'Escape y foco devuelto');
    // Escape also works while focus is on a breadcrumb, outside the menu section.
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await js(`document.querySelector(${quote(`${frame(2)} .directory-crumbs button`)}).focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu')`), 'Escape desde breadcrumb');
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu'))`), 'selector antes de clic exterior');
    await js(`document.querySelector('.canvas-controls').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu')`), 'cierre exterior');

    const before = await js(`window.desktop.terminal.getState(${quote(second)})`);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu'))`), 'selector antes de cambiar cámara');
    await click('button[title="Acercar"]'); await settle();
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    const transform = () => js<string>(`document.querySelector('.canvas-world').style.transform`);
    const previousTransform = await transform();
    await js(`document.querySelector('.workspace-viewport').focus()`);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
    await until(async () => await transform() !== previousTransform, 'pan con selector abierto');
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    assert.ok(await js(`Boolean(document.querySelector('.directory-menu'))`));
    await selectButton('.directory-menu button', 'Cancelar');
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    // Fit both frames before real pointer input; zoom controls can place a grip outside the viewport.
    await click('button[title="Encuadrar todos los elementos"]'); await settle();
    // Real mouse gestures with the selector open: drag dismisses it; resize keeps the same session.
    const gesture = async (target: string, dx: number, dy: number) => {
      const start = await js<{ x: number; y: number }>(`(() => {const r=document.querySelector(${quote(`${frame(2)} ${target}`)}).getBoundingClientRect();return {x:Math.round((r.left+r.right)/2),y:Math.round((r.top+r.bottom)/2)}})()`);
      assert.ok(await js(`document.querySelector(${quote(`${frame(2)} ${target}`)}).contains(document.elementFromPoint(${start.x},${start.y}))`), `agarre visible: ${target}`);
      const geometry = () => js<string>(`document.querySelector(${quote(frame(2))}).getAttribute('style')`);
      const initial = await geometry();
      contents.sendInputEvent({ type: 'mouseDown', button: 'left', ...start, clickCount: 1 });
      await until(() => js(`document.querySelector(${quote(frame(2))}).classList.contains('is-manipulating')`), 'captura de gesto');
      contents.sendInputEvent({ type: 'mouseMove', button: 'left', x: start.x + dx, y: start.y + dy, modifiers: ['leftbuttondown'] });
      await until(async () => await geometry() !== initial, 'geometría tras movimiento');
      contents.sendInputEvent({ type: 'mouseUp', button: 'left', x: start.x + dx, y: start.y + dy, clickCount: 1 });
      await settle();
    };
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    const left = await js<string>(`document.querySelector(${quote(frame(2))}).style.left`);
    // Leave room for the shell's floating assistant and camera controls below the frame.
    await gesture('.spatial-window-grip', -25, -85);
    assert.notEqual(await js(`document.querySelector(${quote(frame(2))}).style.left`), left);
    assert.equal(await id(2), second);
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'selector antes de resize');
    await gesture('.spatial-window-resize[data-edge="se"]', -45, -35);
    await until(async () => {
      const state = await js<{ value: { cols: number; rows: number } }>(`window.desktop.terminal.getState(${quote(second)})`);
      const previous = before as { value: { cols: number; rows: number } };
      return state.value.cols !== previous.value.cols || state.value.rows !== previous.value.rows;
    }, 'resize actualiza cuadrícula');
    assert.equal(await id(2), second);
    assert.equal(await path(2), realpathSync(profile));

    const epoch = await js<string>(`window.directoryEpochs[${quote(second)}]`);
    const missing = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, 'inexistente'))},${quote(epoch)})`);
    assert.equal(missing.ok, false); assert.equal(missing.error.code, 'INVALID_CWD');
    // A partially typed command must never be replaced or submitted by navigation.
    assert.equal((await js<{ ok: boolean }>(`window.desktop.terminal.write(${quote(second)},'echo PENDINGORB')`)).ok, true);
    await until(() => js(`document.querySelector(${quote(`${frame(2)} .xterm-rows`)}).textContent.includes('PENDINGORB')`), 'entrada pendiente');
    const pending = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, name))},${quote(epoch)})`);
    assert.equal(pending.ok, false); assert.equal(pending.error.code, 'PROMPT_NOT_READY');
    await js(`window.desktop.terminal.write(${quote(second)},'\\u0003')`);
    await until(() => js(`window.directoryEpochs[${quote(second)}] !== ${quote(epoch)}`), 'nuevo prompt tras Ctrl+C');
    const activeEpoch = await js<string>(`window.directoryEpochs[${quote(second)}]`);
    assert.match(epoch, /^[a-f0-9]{32}$/);
    assert.equal((await input(2, `node -e "console.log('BUSYORB');setTimeout(()=>{},2600)"`)).ok, true);
    await until(() => js(`document.querySelector(${quote(`${frame(2)} .xterm-rows`)}).textContent.includes('BUSYORB')`), 'CLI activo');
    const busy = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, name))},${quote(activeEpoch)})`);
    assert.equal(busy.ok, false);
    assert.equal(busy.error.code, 'PROMPT_NOT_READY');
    await until(async () => (await path(2)) === realpathSync(profile), 'CLI no recibió cambio de directorio');
    assert.equal(manager.count, 2);
    assert.equal(await id(2), second);
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    assert.deepEqual(errors, []);
    if (visual) await references();
    console.log('Selector: PowerShell real, unidades, filtro, ruta literal Unicode, cd manual, foco, Escape/exterior, zoom, movimiento, resize, dos PTY, errores, entrada pendiente y rechazo con CLI activo.');
  } catch (error) {
    const output = process.env.ORBITA_DESKTOP_REPORT;
    if (output) {
      try {
        await writeFile(join(output, 'failure.png'), (await contents.capturePage()).toPNG());
        await writeFile(join(output, 'failure.json'), JSON.stringify(await js(`({focus:document.activeElement?.outerHTML.slice(0,500),body:document.body.innerText,rows:[...document.querySelectorAll('spatial-window-frame .terminal-emulator .xterm-rows > div')].map(r=>r.textContent),tails:window.directoryTails,epochs:window.directoryEpochs})`), null, 2));
      } catch (diagnosticError) { console.error('Diagnóstico incompleto', diagnosticError); }
    }
    throw error;
  } finally { await manager.shutdown(); await projects.drain(); console.log(`Native shutdown/drain: directories; sessions=${manager.count}`); window.destroy(); other.destroy(); }
}

const timeout = setTimeout(() => { console.error('Timeout de prueba de carpetas'); app.exit(1); }, visual ? 110_000 : 60_000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, error => { clearTimeout(timeout); console.error(error); app.exit(1); });
