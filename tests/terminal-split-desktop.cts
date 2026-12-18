import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, clipboard, ClipboardItem } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

if (process.env.ORBITA_TEST_DPI) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI);
const quote = JSON.stringify;
app.on('window-all-closed', () => { /* The harness reports its verdict after coordinated teardown. */ });
interface Box { x: number; y: number; width: number; height: number; bottom: number; right: number }
async function until(check: () => Promise<boolean>, label: string): Promise<void> {
    for (const end = Date.now() + 15000; Date.now() < end;) { if (await check()) return; await wait(40); }
    throw new Error(`No se verificó: ${label}`);
}
function unwrap<T>(result: TerminalResult<T>): T { if (!result.ok) throw new Error(result.error.message); return result.value; }

async function run(): Promise<void> {
    const profile = await mkdtemp(join(tmpdir(), 'orbita-split-'));
    app.setPath('userData', profile);
    const output = join(process.cwd(), 'dist', `terminal-split${process.env.ORBITA_TEST_DPI ? '-' + process.env.ORBITA_TEST_DPI : ''}`);
    await mkdir(output, { recursive: true });
    await app.whenReady(); registerUiProtocol();
    const window = createWindow(false);
    window.setContentSize(1440, 900); window.show(); window.focus();
    const contents = window.webContents; contents.setBackgroundThrottling(false);
    const insertText = (text: string) => contents.debugger.sendCommand('Input.insertText', { text });
    registerDesktopIpc(() => window); registerWorkspaceIpc(profile, () => window);
    const manager = registerTerminalIpc(async () => profile); manager.allow(contents, 'workspace');
    const clipboardBackup = await Promise.all((await clipboard.read()).map(async item => new ClipboardItem(Object.fromEntries(
        await Promise.all(item.types.map(async type => [type, await item.getType(type)])),
    ))));
    const errors: string[] = [];
    contents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
    const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
    const frame = (index = 1) => `spatial-window-frame:nth-of-type(${index})`;
    const element = (target: string, index = 1) => `${frame(index)} ${target}`;
    const box = (target: string, index = 1) => js<Box>(`document.querySelector(${quote(element(target, index))}).getBoundingClientRect().toJSON()`);
    const click = (target: string) => js(`document.querySelector(${quote(target)}).click()`);
    const settle = () => js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    const session = (index = 1) => js<string>(`document.querySelector(${quote(element('orbita-terminal-view', index))}).dataset.sessionId`);
    const state = (id: string) => js<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${quote(id)})`).then(unwrap);
    const write = (id: string, text: string) => js<TerminalResult<void>>(`window.desktop.terminal.write(${quote(id)},${quote(text)})`).then(unwrap);
    const height = (index = 1) => js<number>(`Number(document.querySelector(${quote(element('.terminal-splitter', index))}).getAttribute('aria-valuenow'))`);
    const focus = async () => {
        window.focus(); contents.focus();
        await js(`document.querySelector(${quote(element('.window-header-status'))}).click()`);
        await until(() => js(`document.hasFocus() && document.activeElement===document.querySelector(${quote(element('.terminal-emulator .xterm-helper-textarea'))})`), 'foco de entrada nativa');
    };
    const read = (target = '.terminal-emulator') => js<string>(`Array.from(document.querySelectorAll(${quote(element(target + ' .xterm-rows > div'))})).map(r=>r.textContent).join(${quote('\n')})`);
    const mouse = (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number, y: number) => contents.sendInputEvent({
        type, button: 'left', clickCount: 1, x: Math.round(x), y: Math.round(y), modifiers: type === 'mouseMove' ? ['leftbuttondown'] : [],
    });
    const key = (keyCode: string, modifiers: ('control' | 'shift')[] = []) => { contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
    const prompt = () => until(() => js(`!!document.querySelector(${quote(element('.is-editing-prompt .directory-crumbs'))})`), 'prompt nativo inferior');
    const capture = async (name: string) => { await settle(); await writeFile(join(output, name + '.png'), (await contents.capturePage()).toPNG()); };
    const metrics: unknown[] = [];
    const epoch = (id: string) => js<string>(`window.splitEpochs[${quote(id)}]`);
    async function enter(text: string): Promise<void> {
        const id = await session(); const before = await epoch(id);
        await focus(); await insertText(text); key('Enter');
        await until(async () => await epoch(id) !== before, 'nuevo prompt después del comando');
        await prompt();
    }
    async function drag(dy: number, finish: 'commit' | 'escape' = 'commit'): Promise<void> {
        window.focus(); contents.focus();
        await until(() => js('document.hasFocus()'), 'foco antes del arrastre nativo');
        const r = await box('.terminal-splitter');
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        mouse('mouseDown', x, y);
        await until(() => js(`document.querySelector(${quote(element('.terminal-view-surface'))}).classList.contains('is-splitting')`), 'captura nativa del separador');
        mouse('mouseMove', x, y + dy); await settle();
        if (finish === 'escape') key('Escape');
        mouse('mouseUp', x, y + dy);
        await until(() => js(`!document.querySelector(${quote(element('.terminal-view-surface'))}).classList.contains('is-splitting')`), 'fin del arrastre');
        await settle();
    }
    async function resizeExterior(dy: number): Promise<void> {
        window.focus(); contents.focus();
        await until(() => js('document.hasFocus()'), 'foco antes del resize exterior');
        const r = await box('[data-edge="se"]'); const x = r.x + r.width / 2, y = r.y + r.height / 2;
        mouse('mouseDown', x, y);
        await until(() => js(`document.querySelector(${quote(frame())}).classList.contains('is-manipulating')`), 'resize exterior capturado');
        mouse('mouseMove', x, y + dy); await settle(); mouse('mouseUp', x, y + dy);
        await until(() => js(`!document.querySelector(${quote(frame())}).classList.contains('is-manipulating')`), 'resize exterior finalizado');
        await settle();
    }
    try {
        await loadUi(window);
        contents.debugger.attach('1.3');
        await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
        await until(() => js(`!!document.querySelector('button[title="Nueva terminal"]')`), 'workspace');
        await js(`window.splitEpochs={};window.splitTails={};void window.desktop.terminal.onData(({id,data})=>{
          const text=(window.splitTails[id]??'')+data;
          for(const m of text.matchAll(/\x1b\]9781;([0-9a-f]{32});[A-Za-z0-9+/=]+\x07/g))window.splitEpochs[id]=m[1];
          window.splitTails[id]=text.slice(-1500);
        })`);
        await click('button[title="Nueva terminal"]'); await prompt();
        const first = await session(); const initial = await height();
        const useful = (await box('.terminal-view-surface')).height - (await box('.terminal-splitter')).height;
        const checkInitial = Math.abs(initial - useful * 0.65) <= 1;
        await focus();
        await insertText("Write-Output 'SPLIT-CONTINUE");
        key('Enter');
        await until(async () => (await read()).includes('>>'), 'continuación de PowerShell');
        for (const selector of ['.terminal-output-viewport', '.terminal-input-region']) {
            const region = await box(selector);
            mouse('mouseDown', region.x + 12, region.bottom - 10);
            mouse('mouseUp', region.x + 12, region.bottom - 10);
            await settle();
            await insertText('X');
            await until(async () => (await read()).includes('X'), 'edición de continuación');
            const live = await box('.terminal-emulator .xterm-cursor');
            const input = await box('.terminal-input-region');
            assert.ok(live.y >= input.y && live.bottom <= input.bottom, 'continuación debajo del separador');
        }
        await insertText("'"); key('Enter'); await prompt();
        assert.ok(checkInitial, '65% inicial para escritura');
        await capture('01-inicial');
        const outer = await box('orbita-terminal-view');
        await js(`window.splitNative=document.querySelector(${quote(element('.terminal-emulator .xterm'))});window.splitHistory=document.querySelector(${quote(element('.terminal-output-emulator .xterm'))});`);
        const grid = await state(first);
        await drag(-40);
        assert.ok(await height() > initial + 30);
        assert.deepEqual(await box('orbita-terminal-view'), outer, 'tamaño exterior intacto');
        assert.deepEqual(await state(first), grid, 'editar no redimensiona PSReadLine');
        assert.equal(await js(`getComputedStyle(document.querySelector(${quote(element('.terminal-splitter'))})).cursor`), 'ns-resize');
        await capture('02-escritura-ampliada');
        await drag(60); const reduced = await height(); assert.ok(reduced < initial + 50);
        await drag(-30, 'escape'); assert.equal(await height(), reduced, 'Escape restaura altura');
        await js(`document.querySelector(${quote(element('.terminal-splitter'))}).focus()`); key('End'); await settle();
        const minOutput = await box('.terminal-output-viewport'); assert.ok(minOutput.height >= 35);
        key('Home'); await settle(); const minimumInput = await height(); assert.ok(minimumInput >= 42);
        key('Up'); await settle(); assert.equal(await height(), minimumInput + 8);
        await drag(-90);
        metrics.push({ initial, enlarged: await height(), grid });

        // Editing is still performed by the original PSReadLine session, including wrapped input.
        await focus();
        const beforeEdit = await epoch(first);
        await insertText(`Write-Output 'SPLIT-PARTIAL-OK' # ${'x'.repeat(160)}`);
        await until(async () => (await read()).includes('Write-Output'), 'línea parcial');
        await drag(-25); await focus(); key('Enter');
        await until(async () => await epoch(first) !== beforeEdit, 'ejecución de línea parcial');
        await until(async () => (await read()).split('\n').some(line => line.trim() === 'SPLIT-PARTIAL-OK'), 'comando parcial sobrevive al resize');
        await prompt();
        const beforeHistory = await epoch(first);
        await focus(); key('Up'); key('Enter');
        await until(async () => await epoch(first) !== beforeHistory, 'historial PSReadLine ejecutado');
        await prompt();
        await enter("1..120 | ForEach-Object { 'SPLIT-HISTORY-' + $_ }");
        await until(async () => (await read('.terminal-output-emulator')).includes('SPLIT-HISTORY-120'), 'salida e historial sincronizados');
        await prompt();
        const crumb = await box('.directory-crumbs'); const lower = await box('.terminal-input-region');
        const cursor = await box('.terminal-emulator .xterm-cursor');
        assert.ok(crumb.y >= lower.y && crumb.bottom <= lower.bottom, 'ruta dentro de la sección inferior');
        assert.ok(cursor.y >= lower.y && cursor.bottom <= lower.bottom, 'cursor nativo dentro de la sección inferior');
        const selected = await js<{ x: number; y: number; right: number }>(`(() => {
          const row=Array.from(document.querySelectorAll(${quote(element('.terminal-output-emulator .xterm-rows > div'))})).find(r=>r.textContent.trim()==='SPLIT-HISTORY-120');
          const range=document.createRange();range.selectNodeContents(row);const r=range.getBoundingClientRect();return {x:r.left+1,y:(r.top+r.bottom)/2,right:r.right+4};
        })()`);
        mouse('mouseDown', selected.x, selected.y); await settle();
        mouse('mouseMove', selected.right, selected.y); await settle();
        mouse('mouseUp', selected.right, selected.y); await settle();
        key('C', ['control', 'shift']);
        await until(async () => (await clipboard.readText()).trim() === 'SPLIT-HISTORY-120', 'copiar desde la salida sincronizada');
        const pasteEpoch = await epoch(first);
        await clipboard.writeText("Write-Output ('SPLIT-' + 'PASTE-OK')\r\n# borrador multilínea á");
        await focus(); key('V', ['control']);
        await until(async () => (await read()).includes('borrador multilínea á'), 'pegado multilínea en PSReadLine');
        assert.equal(await js(`document.querySelector(${quote(element('.terminal-clipboard-menu button'))}).disabled`), true, 'la entrada limpia la selección de salida anterior');
        assert.equal(await epoch(first), pasteEpoch, 'pegar no ejecuta el borrador');
        await drag(-10); await focus(); key('Enter');
        await until(async () => await epoch(first) !== pasteEpoch, 'Enter confirma el borrador nativo');
        await until(async () => (await read()).split('\n').some(line => line.trim() === 'SPLIT-PASTE-OK'), 'pegado conservado durante el arrastre');
        await prompt();
        const preferred = await height();
        await resizeExterior(-220);
        assert.ok(await height() < preferred, 'la sección inferior se acota al contraer el marco');
        assert.ok((await box('.terminal-output-viewport')).height >= 35, 'la salida conserva su mínimo');
        await resizeExterior(220);
        await until(async () => await height() === preferred, 'se recupera la altura preferida al ampliar el marco');
        const beforeScroll = await read('.terminal-output-emulator');
        const beforeScrollCrumb = await box('.directory-crumbs');
        const pane = await box('.terminal-output-viewport');
        contents.sendInputEvent({ type: 'mouseWheel', x: Math.round(pane.x + 30), y: Math.round(pane.y + 30), deltaY: 360, deltaX: 0, wheelTicksY: 3, canScroll: true });
        await until(async () => await read('.terminal-output-emulator') !== beforeScroll, 'historial desplazable');
        assert.deepEqual(await box('.directory-crumbs'), beforeScrollCrumb, 'scroll no mueve la ruta ni el editor');

        await click('button[title="Nueva terminal"]');
        await until(() => js(`!!document.querySelector(${quote(element('.is-editing-prompt .directory-crumbs', 2))})`), 'segunda terminal preparada');
        assert.equal(await height(2), initial);
        const second = await session(2); const secondState = await state(second);
        const header = await box('.window-header-status');
        mouse('mouseDown', header.x + header.width / 2, header.y + header.height / 2);
        mouse('mouseUp', header.x + header.width / 2, header.y + header.height / 2);
        await until(() => js(`document.querySelector(${quote(frame())}).classList.contains('is-active')`), 'primera terminal al frente');
        await settle(); const prior = await height();
        await click('button[title="Alejar"]'); await settle();
        const scale = await js<number>(`new DOMMatrix(getComputedStyle(document.querySelector('.canvas-world')).transform).a`);
        await drag(-40);
        assert.ok(Math.abs((await height()) - prior - 40 / scale) < 2, 'arrastre en coordenadas lógicas con zoom');
        assert.equal(await height(2), initial); assert.deepEqual(await state(second), secondState);
        await click('button[title="Restablecer zoom al 100 %"]'); await settle();

        // A real interactive process owns input in the upper pane and receives its available rows.
        await focus();
        await insertText(`node -e "process.stdout.write('\\x1b[?1049hSPLIT-CLI-READY');process.stdin.on('data',()=>{process.stdout.write('\\x1b[?1049l');process.exit(0)})"`);
        key('Enter');
        await until(() => js(`(window.splitTails[${quote(first)}]??'').includes(${quote('\x1b[?1049hSPLIT-CLI-READY')})`), 'aplicación en buffer alternativo');
        await until(async () => (await state(first)).rows < grid.rows, 'cuadrícula inicial del buffer alternativo');
        const running = await state(first); await drag(40);
        await until(async () => (await state(first)).rows > running.rows, 'viewport del proceso adaptado al separador');
        await focus(); key('Enter'); await prompt();
        await focus(); await insertText('Set-Location Env:'); key('Enter');
        await until(() => js(`!document.querySelector(${quote(element('.directory-crumbs'))})`), 'no mostrar una ruta obsoleta fuera del proveedor filesystem');
        await enter('Set-Location $HOME');
        assert.equal(await session(), first); assert.equal(manager.count, 2);
        assert.equal(await js(`window.splitNative===document.querySelector(${quote(element('.terminal-emulator .xterm'))}) && window.splitHistory===document.querySelector(${quote(element('.terminal-output-emulator .xterm'))})`), true, 'pantallas nativas conservadas');
        assert.deepEqual(errors, []);
        await capture('03-final');
        await writeFile(join(output, 'results.json'), JSON.stringify({ platform: process.platform, electron: process.versions.electron, dpr: process.env.ORBITA_TEST_DPI ?? '1', focus: 'CDP focus emulation; not an OS focus certification', metrics, passed: true }, null, 2));
        console.log('Splitter: arrastre real, límites, teclado/Escape, zoom, independencia, edición PSReadLine, historial, buffer alternativo, viewport y misma PTY verificados.');
    } catch (error) {
        console.error(error);
        console.error(await js(`({html:document.querySelector('orbita-terminal-view')?.outerHTML.slice(0,2200),focus:document.activeElement?.outerHTML,hasFocus:document.hasFocus(),notice:document.querySelector('.terminal-clipboard-notice')?.textContent,errors:${quote(errors)}})`));
        await capture('failure'); throw error;
    } finally {
        if (clipboardBackup.length) await clipboard.write(clipboardBackup); else clipboard.clear();
        await manager.shutdown();
        if (!contents.isDestroyed() && contents.debugger.isAttached()) contents.debugger.detach();
        if (!window.isDestroyed()) window.destroy();
        await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    }
}
const timeout = setTimeout(() => { console.error('Timeout del splitter'); app.exit(1); }, 150000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, error => { clearTimeout(timeout); console.error(error); app.exit(1); });
