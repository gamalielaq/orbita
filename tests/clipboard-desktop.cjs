// Run under Electron to seed the OS clipboard independently of the app under test.
const { app, clipboard, ClipboardItem } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { launch, until } = require('./release-desktop.cjs');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const target = process.argv[2];
  const launcherMode = process.env.ORBITA_TEST_LAUNCHER === '1';
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-clipboard-'));
  await fs.mkdir(path.join(profile, 'codex'));
  const draftFile = path.join(profile, 'codex-draft.txt');
  const editor = path.join(profile, 'capture-draft.cmd');
  await fs.writeFile(editor, '@echo off\r\ncopy /y /b "%~1" "%ORBITA_CODEX_DRAFT%" >nul\r\n');
  const backup = await Promise.all((await clipboard.read()).map(async item => new ClipboardItem(Object.fromEntries(
    await Promise.all(item.types.map(async type => [type, await item.getType(type)])),
  ))));
  let desktop;
  let output;
  let submissions = 0;
  const provider = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url?.endsWith('/responses')) submissions++;
    request.resume();
    response.writeHead(404).end();
  });
  try {
    await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
    if (launcherMode) {
      await fs.writeFile(path.join(profile, 'codex', 'config.toml'), `model_provider = "fixture"\napproval_policy = "never"\nsandbox_mode = "read-only"\n[model_providers.fixture]\nname = "Local test"\nbase_url = "http://127.0.0.1:${provider.address().port}/v1"\n`);
      await fs.writeFile(path.join(profile, 'workspace.json'), JSON.stringify({ schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null,
        camera: { x: 0, y: 0, scale: 1 }, windows: [], defaultTerminal: { cwd: profile, profile: 'powershell' } }));
    }
    desktop = await launch(profile, false, target ? path.resolve(target) : process.execPath, target ? [] : [path.resolve(__dirname, '..')], {
      HOME: profile, XDG_CONFIG_HOME: path.join(profile, 'config'), XDG_DATA_HOME: path.join(profile, 'data'),
      XDG_STATE_HOME: path.join(profile, 'state'), XDG_CACHE_HOME: path.join(profile, 'cache'), CODEX_HOME: path.join(profile, 'codex'),
      PI_CODING_AGENT_DIR: path.join(profile, 'pi'), OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_DEFAULT_PLUGINS: '1',
      OPENCODE_DISABLE_MODELS_FETCH: '1',
      PI_OFFLINE: '1',
      EDITOR: editor, VISUAL: editor, ORBITA_CODEX_DRAFT: draftFile,
    });
    const js = desktop.evaluate;
    const key = async (key, code, windowsVirtualKeyCode, modifiers = 0, autoRepeat = false) => {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await desktop.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers, autoRepeat });
      }
    };
    const enter = () => key('Enter', 'Enter', 13);
    const command = async text => { await desktop.send('Input.insertText', { text }); await enter(); };
    const open = async profile => {
      const existing = await js(`[...document.querySelectorAll('spatial-window-frame')].map(e=>e.dataset.windowId)`);
      await js(`(() => {const s=document.querySelector('select[aria-label="Shell de nuevas terminales"]');s.value=${JSON.stringify(profile)};s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('button[title="Nueva terminal"]').click()})()`);
      await until(() => js(`(()=>{const e=document.querySelector('spatial-window-frame.is-active');return [e?.dataset.windowId,e?.querySelector('.terminal-view-status')?.textContent]})()`),
        ([id, text]) => id && !existing.includes(id) && text?.startsWith('En ejecución'), `PTY ${profile}`);
      await js(`document.querySelector('spatial-window-frame.is-active .xterm-helper-textarea').focus()`);
    };
    output = () => js(String.raw`[...document.querySelectorAll('spatial-window-frame.is-active .terminal-emulator .xterm-rows > div')].map(e=>e.textContent).join('\n')`);
    const notice = () => js(`document.querySelector('spatial-window-frame.is-active .terminal-clipboard-notice').textContent`);
    await open('powershell');
    await until(output, text => text.includes('❯'), 'prompt PowerShell');
    const shortcuts = [['v', 'KeyV', 86, 2], ['V', 'KeyV', 86, 10], ['Insert', 'Insert', 45, 8]];
    for (const [index, shortcut] of shortcuts.entries()) {
      const token = `ORBITA-PS-${index}`;
      await clipboard.writeText(`Write-Output ('ORBITA-' + 'PS-${index}')\r\n# segunda línea á\r\n`);
      await key(...shortcut);
      await until(async () => [await output(), await notice()], ([text, warning]) => text.includes('segunda línea') || !!warning, 'borrador multilínea');
      assert.equal(await notice(), '', 'PowerShell admite pegado multilínea');
      await delay(500);
      assert.equal((await output()).includes(token), false, 'no ejecuta antes de Enter');
      await key(...shortcut, true);
      assert.equal((await output()).split(`PS-${index}'`).length - 1, 1, 'ni duplicado ni autorepetición');
      await enter();
      await until(output, text => text.split('\n').some(line => line.trim() === token), 'Enter confirma en PowerShell');
      await until(output, text => text.trimEnd().endsWith('❯'), 'nuevo prompt PowerShell');
    }
    console.log('PASS PowerShell, tres atajos: multilínea, sin duplicado, Enter explícito');
    await open('cmd');
    await until(output, text => text.includes('>'), 'prompt CMD');
    await clipboard.writeText('echo NO-EJECUTAR\r\necho TAMPOCO\r\n');
    await key(...shortcuts[0]);
    await until(notice, text => text.includes('forma segura'), 'rechazo multilínea sin bracketed paste');
    assert.ok(!(await output()).includes('NO-EJECUTAR'));
    await clipboard.writeText('echo ORBITA-MENU');
    const contextMenu = async point => {
      await desktop.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'right', clickCount: 1 });
      await desktop.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'right', clickCount: 1 });
      await until(() => js(`!!document.querySelector('.terminal-clipboard-menu:popover-open')`), Boolean, 'menú contextual');
    };
    await contextMenu(await js(`(() => {const r=document.querySelector('spatial-window-frame.is-active .xterm-screen').getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`));
    await js(`document.querySelector('.terminal-clipboard-menu:popover-open button:last-child').click()`);
    await until(output, text => text.includes('echo ORBITA-MENU'), 'pegar vía menú');
    assert.ok(!(await output()).split('\n').some(line => line.trim() === 'ORBITA-MENU'));
    await enter();
    await until(output, text => text.split('\n').some(line => line.trim() === 'ORBITA-MENU'), 'salida para copiar');
    const span = await js(`(() => {const row=[...document.querySelectorAll('spatial-window-frame.is-active .xterm-rows > div')].find(e=>e.textContent.trim()==='ORBITA-MENU');const range=document.createRange();range.selectNodeContents(row);const r=range.getBoundingClientRect();return {x:r.left+1,y:(r.top+r.bottom)/2,end:r.right+4}})()`);
    await desktop.send('Input.dispatchMouseEvent', { x: span.x, y: span.y, type: 'mousePressed', button: 'left', clickCount: 1 });
    await desktop.send('Input.dispatchMouseEvent', { x: span.end, y: span.y, type: 'mouseMoved', buttons: 1 });
    await desktop.send('Input.dispatchMouseEvent', { x: span.end, y: span.y, type: 'mouseReleased', button: 'left', clickCount: 1 });
    await contextMenu({ x: span.x + 5, y: span.y });
    assert.equal(await js(`document.querySelector('.terminal-clipboard-menu:popover-open button').disabled`), false);
    await js(`document.querySelector('.terminal-clipboard-menu:popover-open button').click()`);
    await until(() => clipboard.readText(), text => text.trim() === 'ORBITA-MENU', 'copiar selección vía menú');
    console.log('PASS Copiar/Pegar desde el menú y bloqueo sin bracketed paste');
    await js(`document.querySelector('spatial-window-frame.is-active .spatial-window-close').click()`);

    const failures = [];
    for (const [index, [name, cmd, ready]] of [
      ['OpenCode', 'opencode --pure', /Ask anything|Build|Plan/i],
      ['Codex', `codex.cmd --no-daemon --no-alt-screen -C '${profile}' -s read-only -a never -c 'model_provider="fixture"' -c 'model_providers.fixture.name="Local test"' -c 'model_providers.fixture.base_url="http://127.0.0.1:${provider.address().port}/v1"'`],
      ['Pi', 'pi.cmd --offline --no-session --no-extensions --no-mcp --no-skills --no-prompt-templates --no-context-files --no-tools', /pi v|no models|no model|ctrl\+p/i],
    ].entries()) {
      try {
        if (!launcherMode) {
          await open('powershell');
          await until(output, text => text.includes('❯'), 'prompt para ' + name);
        }
        if (name === 'Codex') await js(`window.codexIdle=false; {let tail=''; window.desktop.terminal.onData(e=>{const data=tail+e.data;if(data.includes('7501;state=idle:app=codex'))window.codexIdle=true;tail=data.slice(-28)})}`);
        if (launcherMode) {
          const agent = name.toLowerCase();
          await js(`document.querySelector('button[title="Lanzar agente CLI"]').click()`);
          await until(() => js(`!document.querySelector('orbita-agent-launch-dialog dialog').textContent.includes('Comprobando')`), Boolean, 'detección de agentes');
          await js(`{ const choice=document.querySelector('orbita-agent-launch-dialog select'); choice.value=${JSON.stringify(agent)};choice.dispatchEvent(new Event('change',{bubbles:true})); }`);
          await until(() => js(`!document.querySelector('orbita-agent-launch-dialog button[type=submit]').disabled`), Boolean, 'agente disponible: ' + name);
          await js(`document.querySelector('orbita-agent-launch-dialog button[type=submit]').click()`);
          const session = await until(() => js(`document.querySelector('spatial-window-frame.is-active orbita-terminal-view')?.dataset.sessionId`), Boolean, 'PTY dedicada');
          const state = await js(`window.desktop.terminal.getState(${JSON.stringify(session)})`);
          assert.ok(state.ok);
          assert.equal(state.value.agent, agent);
          assert.equal(state.value.cwd, profile);
          await js(`document.querySelector('spatial-window-frame.is-active .xterm-helper-textarea').focus()`);
        } else await command(cmd);
        if (name === 'Codex') {
          const phase = await until(async () => [await output(), await js('window.codexIdle')], ([text, idle]) => idle || text.includes('Trust and continue'), 'arranque Codex');
          if (!phase[1]) {
            await clipboard.writeText('No aceptar la confianza.\r\nNo continuar.\r\n');
            await key(...shortcuts[index]);
            await until(notice, text => !!text, 'el pegado no acepta la confianza en Codex');
            assert.ok((await output()).includes('Trust and continue'));
            await enter(); // Only trust the disposable fixture directory passed with -C.
          }
          await until(() => js('window.codexIdle'), Boolean, 'Codex ha completado el arranque');
        } else await until(output, text => ready.test(text), 'editor ' + name, 30000);
        await delay(1200);
        const first = 'Resume el texto alfa.';
        const second = 'Devuelve solo dos puntos beta.';
        await clipboard.writeText(first + '\r\n' + second + (name === 'Codex' ? '\r\n' : ''));
        await key(...shortcuts[index]);
        if (name === 'Codex') {
          await delay(1000);
          await key('g', 'KeyG', 71, 2);
          const draft = await until(() => fs.readFile(draftFile, 'utf8').catch(() => null), text => text !== null, 'borrador de Codex en editor externo', 6000);
          assert.equal(draft.replaceAll('\r\n', '\n').trimEnd(), `${first}\n${second}`, 'borrador multilínea único sin enviar');
          assert.equal(submissions, 0, 'Codex no solicitó una respuesta al proveedor local');
          console.log('PASS', name, 'borrador multilínea único sin enviar (editor externo)');
          continue;
        }
        await until(async () => [await output(), await notice()], ([text, warning]) => text.includes(second) || !!warning, 'borrador en ' + name, 8000);
        assert.equal(await notice(), '', name);
        await delay(800);
        // Editing after the paste proves the last line is still in the composer.
        await key('Backspace', 'Backspace', 8);
        const result = await until(output, text => text.includes(second.slice(0, -1)) && !text.includes(second), 'el borrador sigue editable en ' + name, 5000);
        assert.equal(result.split(second.slice(0, -1)).length - 1, 1, 'segunda línea única');
        assert.equal(result.split(first).length - 1, 1, 'primera línea única');
        console.log('PASS', name, 'borrador multilínea único y editable sin enviar');
      } catch (error) { console.error(name, error.message, '\n', await output()); failures.push(name); }
      finally { await js(`document.querySelector('spatial-window-frame.is-active .spatial-window-close')?.click()`); }
    }
    assert.deepEqual(failures, []);
  } catch (error) {
    if (output) console.error(await output().catch(() => ''));
    throw error;
  } finally {
    provider.close();
    try { if (desktop) await desktop.close(); }
    finally { if (backup.length) await clipboard.write(backup); else clipboard.clear(); }
  }
}).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
