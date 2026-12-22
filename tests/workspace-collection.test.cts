import { DatabaseSync } from 'node:sqlite';
import { DATABASE_FILENAME, WorkspaceDatabase } from '../src/core/persistence/workspace-database.cjs';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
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


const named = (name: string) => initialWorkspace({ ...initialWorkspace().workspaces[0].layout, name });

test('Windows retries a real sharing violation after the reader releases the file', { skip: process.platform !== 'win32', timeout: 15000 }, async t => {
  const { store, directory } = await fixture(t);
  await store.load();
  assert.ok((await store.save(named('A'))).ok);
  const child = spawn(join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', "$f=[IO.File]::Open($env:TARGET,'Open','Read','ReadWrite'); try { [Console]::WriteLine('locked'); [Console]::ReadLine() | Out-Null } finally { $f.Dispose() }"],
    { env: { ...process.env, TARGET: store.path }, windowsHide: true });
  const closed = once(child, 'close');
  try {
    const ready = await Promise.race([once(child.stdout, 'data'), closed]);
    assert.equal(String(ready[0]).trim(), 'locked');
    const rename = fs.rename;
    let failures = 0;
    t.mock.method(fs, 'rename', async (...args: Parameters<typeof rename>) => {
      try { await rename(...args); }
      catch (error) {
        const { code, errno, syscall } = error as NodeJS.ErrnoException;
        t.diagnostic(JSON.stringify({ code, errno, syscall }));
        assert.equal(args[1], store.path);
        failures++;
        child.stdin.end('release\n');
        await closed;
        throw error;
      }
    });
    const saved = await store.save(named('B'));
    assert.equal(failures, 1);
    assert.deepEqual(saved, { ok: true });
    assert.deepEqual(JSON.parse(await readFile(store.backup, 'utf8')), named('A'));
    assert.deepEqual(JSON.parse(await readFile(store.path, 'utf8')), named('B'));
    assert.ok((await store.save(named('C'))).ok);
    assert.equal((await fs.readdir(directory)).length, 2);
  } finally { child.stdin.end(); await closed; }
});

for (const mode of ['external', 'corrupt', 'future backup', 'permanent', 'busy', 'backup retry']) {
  test('catalog contention: ' + mode, async t => {
    const { store, directory } = await fixture(t);
    await store.load();
    assert.ok((await store.save(named('A'))).ok);
    const rename = fs.rename;
    let attempts = 0;
    const target = mode === 'backup retry' ? store.backup : store.path;
    const mock = t.mock.method(fs, 'rename', async (...args: Parameters<typeof rename>) => {
      if (args[1] !== target) return rename(...args);
      if (++attempts === 1 || mode === 'busy') {
        if (mode === 'corrupt') await writeFile(store.path, '{');
        if (mode === 'external') await writeFile(store.path, JSON.stringify(named('Other')));
        if (mode === 'future backup') await writeFile(store.backup, '{"schemaVersion":99}');
        throw Object.assign(new Error(), { code: mode === 'permanent' ? 'ENOSPC' : 'EBUSY', syscall: 'rename' });
      }
      return rename(...args);
    });
    assert.equal((await store.save(named('B'))).ok, mode === 'backup retry');
    assert.equal(attempts, mode === 'busy' ? 5 : mode === 'backup retry' ? 2 : 1);
    if (mode === 'corrupt') assert.equal(await readFile(store.path, 'utf8'), '{');
    else assert.deepEqual(JSON.parse(await readFile(store.path, 'utf8')), named(mode === 'external' ? 'Other' : mode === 'backup retry' ? 'B' : 'A'));
    assert.deepEqual(JSON.parse(await readFile(store.backup, 'utf8')), mode === 'future backup' ? { schemaVersion: 99 } : named('A'));
    assert.equal((await fs.readdir(directory)).length, 2);
    mock.mock.restore();
    if (mode === 'busy') assert.ok((await store.save(named('C'))).ok);
  });
}

test('SQLite conserva el JSON original y rechaza escrituras concurrentes y versiones futuras', async t => {
  const { store, directory } = await fixture(t);
  const original = initialWorkspace();
  const bytes = JSON.stringify(original);
  await writeFile(store.path, bytes);
  const first = new WorkspaceDatabase(directory);
  const stale = new WorkspaceDatabase(directory);
  try {
    assert.deepEqual((await first.load()).value, original);
    await stale.load();
    const updated = { ...original, workspaces: original.workspaces.map(w => ({ ...w, layout: { ...w.layout, name: 'Otro' } })) };
    assert.equal((await first.save(updated)).ok, true);
    assert.equal((await stale.save(updated)).ok, false);
    assert.equal(await readFile(store.path, 'utf8'), bytes);
    const reopened = new WorkspaceDatabase(directory);
    try { assert.deepEqual((await reopened.load()).value, updated); } finally { reopened.close(); }
    const db = new DatabaseSync(join(directory, DATABASE_FILENAME));
    try { db.exec('PRAGMA user_version=99'); } finally { db.close(); }
    assert.equal((await first.save(original)).ok, false);
    const future = new WorkspaceDatabase(directory);
    try { assert.equal((await future.load()).status, 'blocked'); } finally { future.close(); }
  } finally { first.close(); stale.close(); }
});
test('conserva iconos válidos y rechaza valores externos', async t => {
  const { directory } = await fixture(t);
  const db = new WorkspaceDatabase(directory);
  try {
    await db.load();
    const initial = initialWorkspace();
    const withIcon = (icon: string) => ({ ...initial, workspaces: [{ ...initial.workspaces[0], icon }] });
    assert.equal((await db.save(withIcon('cloud'))).ok, true);
    assert.equal((await db.save(withIcon('raw-html'))).ok, false);
    db.close();
    const next = new WorkspaceDatabase(directory);
    try { assert.deepEqual((await next.load()).value, withIcon('cloud')); }
    finally { next.close(); }
  } finally { db.close(); }
});
