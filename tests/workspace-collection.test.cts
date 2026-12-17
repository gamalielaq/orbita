import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { initialWorkspace, WorkspaceCollectionStore } from '../src/core/persistence/workspace-collection.cjs';
import { WorkspaceStore } from '../src/core/persistence/workspace-store.cjs';
import type { WorkspaceCollection } from '../src/shared/workspace-api.js';

async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'orbita-workspace-collection-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, store: new WorkspaceCollectionStore(directory), legacy: new WorkspaceStore(directory) };
}

test('migra v0.1 de forma idempotente conservando bytes, geometría y cwd', async t => {
  const { directory, store, legacy } = await fixture(t);
  const layout = {
    ...initialWorkspace().workspaces[0].layout, camera: { x: -20, y: 50, scale: 0.8 }, activeId: 'terminal-1',
    windows: [{ id: 'terminal-1', title: 'Terminal local', kind: 'terminal' as const, x: 10, y: 20, width: 500, height: 300, order: 1,
      terminal: { profile: 'powershell' as const, cwd: 'C:\\Proyecto ñ' } }],
  };
  assert.deepEqual(await legacy.save(layout), { ok: true });
  const original = await readFile(legacy.path, 'utf8');
  const migrated = await store.load();
  assert.deepEqual(migrated, { status: 'ready', value: initialWorkspace(layout) });
  assert.deepEqual(await new WorkspaceCollectionStore(directory).load(), migrated);
  const value: WorkspaceCollection = { ...initialWorkspace(layout), activeId: 'secundario', workspaces: [...initialWorkspace(layout).workspaces,
    { ...initialWorkspace().workspaces[0], layout: { ...initialWorkspace().workspaces[0].layout, id: 'secundario', name: 'Secundario' } }] };
  assert.deepEqual(await store.save(value), { ok: true });
  assert.deepEqual(await new WorkspaceCollectionStore(directory).load(), { status: 'ready', value });
  assert.equal(await readFile(legacy.path, 'utf8'), original);
});

test('conserva backup y rechaza catálogo futuro, corrupción y cambios externos', async t => {
  const { directory, store } = await fixture(t);
  const initial = initialWorkspace();
  const renamed = (name: string): WorkspaceCollection => ({ ...initial, workspaces: [{ ...initial.workspaces[0], layout: { ...initial.workspaces[0].layout, name } }] });
  await store.load();
  assert.deepEqual(await store.save(renamed('Primero')), { ok: true });
  assert.deepEqual(await store.save(renamed('Segundo')), { ok: true });
  await writeFile(store.path, '{roto');
  assert.equal((await store.save(renamed('No sobrescribir'))).ok, false);
  const recovery = new WorkspaceCollectionStore(directory);
  const loaded = await recovery.load();
  assert.equal(loaded.status, 'recovered');
  assert.deepEqual(loaded.value, renamed('Primero'));
  assert.equal((await recovery.save(renamed('No sobrescribir'))).ok, false);
  assert.equal(await readFile(store.path, 'utf8'), '{roto');
  await writeFile(store.path, '{"schemaVersion":99}');
  assert.equal((await new WorkspaceCollectionStore(directory).load()).status, 'blocked');
  assert.equal(await readFile(store.path, 'utf8'), '{"schemaVersion":99}');
});
