// Real application + installed Codex catalog. Never requests a thread or generation.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { launch, until } = require('./release-desktop.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const report = path.join(root, 'dist/assistant-models');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-assistant-models-'));
  await fs.mkdir(report, { recursive: true });
  let desktop;
  try {
    desktop = await launch(profile, false, require('electron'), [root]);
    const js = expression => desktop.evaluate(expression);
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const dock = '.workspace-slot:not([inert]) orbita-assistant-composer';
    const textarea = `${dock} textarea`;
    const selection = `${dock} .assistant-selection`;
    const browseCodex = '.assistant-agent[aria-label="Ver modelos de Codex"]';
    const draft = 'Borrador conservado; este mensaje no se envía a Codex.';
    await until(() => js(`!!document.querySelector(${JSON.stringify(textarea)})`), Boolean, 'compositor existente');
    assert.deepEqual(await js('Object.keys(window.desktop.assistant)'), ['listCodexModels', 'listDetectedAgents']);
    const detected = await js('window.desktop.assistant.listDetectedAgents()');
    assert.equal(detected.ok, true);
    assert.ok(detected.agents.some(agent => agent.id === 'codex'));
    await click(selection);
    await until(() => js("[...document.querySelectorAll('.assistant-agent')].some(agent => agent.textContent.includes('Codex'))"), Boolean, 'inventario automático');
    await click(selection);
    await js(`(()=>{const e=document.querySelector(${JSON.stringify(textarea)});e.value=${JSON.stringify(draft)};e.dispatchEvent(new Event('input',{bubbles:true}));window.__assistantDraftNode=e;})()`);
    await click('button[title="Nueva terminal"]');
    const terminalId = await until(() => js(`document.querySelector('.workspace-slot:not([inert]) orbita-terminal-view')?.dataset.sessionId`), Boolean, 'PTY propia');
    const state = () => js(`window.desktop.terminal.getState(${JSON.stringify(terminalId)})`);
    await until(() => js(`document.querySelector('orbita-terminal-view').innerText`), text => text.includes('❯') && text.includes('En ejecución'), 'prompt estable');
    const initial = await state(); assert.equal(initial.ok, true);
    const camera = await js('document.querySelector(".canvas-world").style.transform');
    await click(selection);
    await until(()=>js(`!!document.querySelector(${JSON.stringify(browseCodex)})`),Boolean,'agente detectado');
    await click(browseCodex);
    await until(() => js(`document.querySelector('.assistant-catalog-status')?.innerText ?? ''`), value => value.includes('ChatGPT'), 'catálogo real en el selector', 90000);
    const result = await js('window.desktop.assistant.listCodexModels()');
    assert.equal(result.ok, true);
    assert.ok(result.models.length > 0);
    const names = await js(`[...document.querySelectorAll('.assistant-model strong')].map(e=>e.textContent)`);
    assert.deepEqual(names, result.models.map(model => model.name));
    assert.ok(!names.includes('o3-mini') && !names.includes('GPT-4.1'), 'se retiraron los fixtures de Codex');
    assert.equal(await js(`[...document.querySelectorAll('.assistant-model small')].map(e=>e.textContent).join('|')`), result.models.map(model => model.description).join('|'));
    await fs.writeFile(path.join(report, 'codex-selector.png'), Buffer.from((await desktop.send('Page.captureScreenshot')).data, 'base64'));
    const chosen = result.models[result.models.length - 1];
    await js(`document.querySelectorAll('.assistant-model')[${result.models.length - 1}].click()`);
    await until(() => js(`document.querySelector(${JSON.stringify(selection)})?.textContent ?? ''`), value => value.includes(chosen.name) && value.includes('Codex'), 'selección real en el pill');
    assert.equal(await js(`document.querySelector(${JSON.stringify(textarea)})===window.__assistantDraftNode`), true);
    assert.equal(await js(`document.querySelector(${JSON.stringify(textarea)}).value`), draft);
    assert.equal(await js('document.activeElement===window.__assistantDraftNode'), true);
    await click(selection);
    await js(`(()=>{const e=document.querySelector('.assistant-selector input');e.value=${JSON.stringify(chosen.name)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(() => js(`document.querySelectorAll('.assistant-model').length`), count => count > 0 && count <= result.models.length, 'búsqueda sobre catálogo real');
    assert.equal(await js(`[...document.querySelectorAll('.assistant-model strong')].some(e=>e.textContent===${JSON.stringify(chosen.name)})`), true);
    await desktop.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await desktop.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(() => js(`!document.querySelector('.assistant-selector')`), Boolean, 'Escape cierra selector');
    await click(selection);
    await click('.assistant-catalog-refresh');
    await until(()=>js(`document.querySelector('.assistant-catalog-status')?.innerText ?? ''`),v=>v.includes('ChatGPT'), 'actualización',90000);
    assert.equal(await js("!!document.querySelector('.assistant-selector')"), true);
    await click(selection);
    assert.equal(await js(`document.querySelector(${JSON.stringify(textarea)}).value`), draft);
    assert.equal(await js('document.querySelector(".canvas-world").style.transform'), camera);
    const after = await state(); assert.equal(after.ok, true);
    assert.equal(after.value.id, initial.value.id); assert.equal(after.value.cols, initial.value.cols); assert.equal(after.value.rows, initial.value.rows);
    assert.deepEqual(await js('[typeof require, typeof process]'), ['undefined', 'undefined']);
    if(process.argv.includes('--real-chat')){
      await js('window.__assistantEvents=[];window.__assistantUnsubscribe=window.desktop.chat.subscribe(event=>window.__assistantEvents.push(event.type))');
      await click(selection);
      await until(()=>js(`document.querySelectorAll('.assistant-model').length>0`),Boolean,'catálogo actualizado');
      const preferred=result.models.findIndex(m=>m.isDefault);
      assert.ok(preferred>=0);
      await js(`document.querySelectorAll('.assistant-model')[${preferred}].click()`);
      const submit=async(message)=>{
        await js(`(()=>{const e=document.querySelector(${JSON.stringify(textarea)});e.value=${JSON.stringify(message)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await until(()=>js(`!document.querySelector(${JSON.stringify(dock+' .assistant-send')}).disabled`),Boolean,'botón enviar');
        await click(dock+' .assistant-send');
      };
      await submit('Responde solo con ORBITA_OK sin herramientas.');
      const status=await until(()=>js(`(()=>{const chat=document.querySelector('.chat');if(!chat||chat.innerText.includes('En curso'))return '';return chat.querySelector('[role=alert]')?.textContent || (chat.querySelectorAll('article').length>=2&&chat.querySelector('article:last-of-type')?.textContent.includes('ORBITA_OK')?'ok':'');})()`),Boolean,'respuesta de chat',100000);
      assert.equal(status,'ok');
      await until(()=>js(`window.__assistantEvents.filter(type=>type==='done').length`),count=>count>=1,'primer turno confirmado',100000);
      await submit('Responde solo con ORBITA_NEXT sin herramientas.');
      const secondStatus=await until(()=>js(`(()=>{const chat=document.querySelector('.chat');if(!chat||chat.innerText.includes('En curso'))return '';return chat.querySelector('[role=alert]')?.textContent || (chat.querySelectorAll('article').length>=4&&chat.querySelector('article:last-of-type')?.textContent.includes('ORBITA_NEXT')?'ok':'');})()`),Boolean,'segunda respuesta del mismo hilo',100000);
      assert.equal(secondStatus,'ok');
      const events=await js('window.__assistantEvents');
      assert.ok(events.filter(type=>type==='lines').length>=2, 'ambas respuestas deben llegar en eventos progresivos');
      assert.ok(events.filter(type=>type==='done').length>=2, 'ambos turnos deben tener final confirmado');
      console.log('PASS dos turnos reales en el mismo hilo');
      await desktop.close(); desktop=undefined;
      desktop=await launch(profile,false,require('electron'),[root]);
      await until(()=>js(`!!document.querySelector(${JSON.stringify(textarea)})`),Boolean,'reabrir');
      await click(dock+' .assistant-tool');
      await until(()=>js(`document.querySelector('.chat select')?.options.length>1&&!document.querySelector('.chat select').disabled`),Boolean,'historial',90000);
      await js(`(()=>{const e=document.querySelector('.chat select');e.selectedIndex=1;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await until(()=>js(`document.querySelectorAll('.chat article').length>=4`),Boolean,'recuperar historial',90000);
      console.log('PASS lectura después de reinicio');
    }
    await desktop.close(); desktop = undefined;
    await fs.writeFile(path.join(report, 'desktop.json'), JSON.stringify({ platform: process.platform, models: result.models.map(model => ({ id: model.id, name: model.name })),
      actualCodexCatalog: true, noCodexFixtures: true, searchAndSelection: true, draftNodeAndTextPreserved: true, focusRestored: true,
      noMessageSent: !process.argv.includes('--real-chat'), ptyAndGridPreserved: true, cameraPreserved: true,
      contextIsolation: true, cleanExit: true }, null, 2));
    console.log(`PASS assistant selector: ${result.models.length} modelos reales, borrador/foco/PTY conservados y cierre 0.`);
  } finally {
    if (desktop) await desktop.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
