// Exercise cancellation immediately after create reply, before waiting for shell output.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./release-desktop.cjs');
let desktop;
(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-rapid-close-'));
  desktop = await launch(profile, false, path.resolve(process.argv[2]));
  const workspaceId = await desktop.evaluate(`document.querySelector('.workspace-slot:not([inert])').dataset.workspaceId`);
  for (let i = 0; i < 8; i++) {
    const result = await desktop.evaluate(`(async()=>{const api=window.desktop.terminal;const created=await api.createSession({cols:80,rows:24,profile:'cmd',workspaceId:${JSON.stringify(workspaceId)},windowId:'rapid_${i}'});if(!created.ok)return created;return api.closeSession(created.value.id)})()`);
    assert.equal(result.ok, true, JSON.stringify(result));
  }
  await desktop.close(); desktop = undefined;
  await fs.writeFile('dist/release-0.2.0-validation/rapid-close.json', JSON.stringify({ packagedExe: path.resolve(process.argv[2]), cycles: 8, closeImmediatelyAfterCreateReply: true, cleanProcessExit: true }, null, 2));
  console.log('PASS 8 ciclos de creación/cierre sin esperar salida de shell.');
})().catch(async error => { console.error(error); if (desktop) await desktop.close().catch(() => {}); process.exitCode = 1; });
