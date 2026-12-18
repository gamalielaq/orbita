const { readCatalog } = require('../dist/desktop/tests/read-catalog.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { launch, until } = require('./release-desktop.cjs');
const report = path.resolve('dist/release-0.2.0-validation/upgrade-fixture');
let desktop;
(async () => {
  await fs.mkdir(report, { recursive: true });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-v01-upgrade-'));
  const cwd = path.join(profile, 'directorio legado ñ'); await fs.mkdir(cwd);
  const layout = { schemaVersion: 1, id: 'principal', name: 'Legado v0.1', activeId: 'legacy_2',
    camera: { x: 120, y: -75, scale: 0.8 }, defaultTerminal: { profile: 'cmd', cwd },
    windows: [1, 2].map(n => ({ id: `legacy_${n}`, kind: 'terminal', title: `Terminal ${n}`, x: 100 + n * 40, y: 80 + n * 30,
      width: 800, height: 420, order: n, terminal: { profile: 'cmd', cwd } })) };
  const raw = JSON.stringify(layout, null, 2) + '\n';
  await fs.writeFile(path.join(profile, 'workspace.json'), raw);
  const exe = path.resolve(process.argv[2]);
  const open = () => launch(profile, false, exe);
  desktop = await open();
  const js = code => desktop.evaluate(code);
  const frames = () => js(`[...document.querySelectorAll('spatial-window-frame')].map(e=>({id:e.dataset.windowId,session:e.querySelector('orbita-terminal-view')?.dataset.sessionId}))`);
  const first = await until(frames, value => value.length === 2 && value.every(frame => frame.session), 'dos PTYS del layout legado');
  const readCollection = () => readCatalog(profile);
  const loaded = await js('window.desktop.workspace.loadCollection()');
  assert.equal(loaded.status, 'ready');
  const saved = loaded.value;
  assert.equal(saved.schemaVersion, 2); assert.equal(saved.activeId, layout.id);
  const migrated = saved.workspaces[0].layout;
  assert.deepEqual(migrated.camera, layout.camera); assert.deepEqual(migrated.windows, layout.windows);
  assert.equal(await fs.readFile(path.join(profile, 'workspace.json'), 'utf8'), raw);
  // Migration is lazy: an unchanged read/close must not create a new catalog.
  const click = async selector => {
    const target = JSON.stringify(selector);
    await until(() => js(`!!document.querySelector(${target}) && !document.querySelector(${target}).disabled`), Boolean, selector);
    await js(`document.querySelector(${target}).click()`);
  };
  await click('.workspace-switch-trigger');
  await click('.workspace-new');
  await click('.workspace-blank');
  await until(readCollection, value => value?.workspaces?.length === 2, 'primera edición persiste catálogo');
  await click('.workspace-switch-trigger');
  await click('.workspace-choice');
  await until(readCollection, value => value?.activeId === layout.id, 'regreso al espacio migrado');
  await desktop.close();
  assert.equal((await until(readCollection, value => value?.workspaces?.length === 2, 'flush del catálogo migrado')).activeId, layout.id);
  desktop = await open();
  const second = await until(frames, value => value.length === 2 && value.every(frame => frame.session), 'PTY tras reabrir');
  assert.deepEqual(second.map(frame => frame.id), first.map(frame => frame.id));
  assert.ok(second.every((frame, index) => frame.session !== first[index].session));
  assert.equal((await readCollection()).workspaces.length, 2, 'migración idempotente');
  assert.equal(await fs.readFile(path.join(profile, 'workspace.json'), 'utf8'), raw);
  await desktop.close(); desktop = undefined;
  await fs.writeFile(path.join(report, 'results.json'), JSON.stringify({ exe, seededV01DataOnly: true, realPackagedMigration: true,
    originalBytesPreserved: true, cameraGeometryCwdPreserved: true, idempotentRestart: true, freshPtys: 2,
    installationUpgradeNotExecuted: true }, null, 2));
  console.log('PASS v0.1 → v0.2: migración en EXE con datos fixture, sin modificar instalación.');
})().catch(async error => { console.error(error); if (desktop) await desktop.close().catch(() => {}); process.exitCode = 1; });
