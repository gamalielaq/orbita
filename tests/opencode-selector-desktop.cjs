const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launch, until } = require('./release-desktop.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-opencode-ui-'));
  let desktop;
  try {
    desktop = await launch(profile, false, require('electron'), [root]);
    const js = expression => desktop.evaluate(expression);
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const selector = '.workspace-slot:not([inert]) orbita-assistant-composer .assistant-selection';
    await until(() => js(`!!document.querySelector(${JSON.stringify(selector)})`), Boolean, 'compositor');
    await click(selector);
    const agent = '.assistant-agent[aria-label="Ver modelos de OpenCode"]';
    await until(() => js(`!!document.querySelector(${JSON.stringify(agent)})`), Boolean, 'OpenCode detectado');
    await click(agent);
    const count = await until(() => js(`document.querySelectorAll('.assistant-model').length`), value => value > 0, 'modelos reales de OpenCode', 90000);
    assert.ok(count > 0);
    assert.match(await js(`document.querySelector(${JSON.stringify(agent)}).innerText`), /Catálogo disponible/);
    const first = await js(`document.querySelector('.assistant-model strong').textContent`);
    assert.match(first, /^[a-z0-9_.-]+\/[a-z0-9_.:/#-]+$/i);
    await click('.assistant-model');
    const debug = await js(`(async()=>{const space=document.querySelector('.workspace-slot:not([inert])').dataset.workspaceId;await new Promise(r=>setTimeout(r,1000));const o=await window.desktop.chat.action({kind:'state',space,agent:'opencode'});const c=await window.desktop.chat.action({kind:'state',space,agent:'codex'});return {selected:o.selected,connected:o.connected,models:o.models.length,error:o.error,codexSelected:c.selected,pill:document.querySelector(${JSON.stringify(selector)})?.textContent,alert:document.querySelector('.chat [role=alert]')?.textContent};})()`);
    assert.equal(debug.selected, first);
    assert.equal(debug.connected, true);
    assert.equal(debug.codexSelected, '');
    assert.equal(debug.alert, undefined);
    await until(() => js(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`),
      text => text.includes('OpenCode') && text.includes(first), 'modelo seleccionado', 5000);
    assert.equal(await js(`!!document.querySelector('.chat label input[type="checkbox"]')`), false);
    await click(selector);
    await click('.assistant-agent[aria-label="Ver modelos de Codex"]');
    await until(() => js(`document.querySelectorAll('.assistant-model').length`), value => value > 0 && value !== count, 'catálogo independiente de Codex', 90000);
    await desktop.close(); desktop = undefined;
    console.log(`PASS OpenCode selector: ${count} modelos CLI, selección y catálogo Codex independientes; sin inferencia.`);
  } finally {
    if (desktop) await desktop.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
