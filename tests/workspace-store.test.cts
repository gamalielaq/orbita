import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WorkspaceStore, validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import type { WorkspaceSnapshot } from '../src/shared/workspace-api.js';

const snapshot = (x: number): WorkspaceSnapshot => ({ schemaVersion: 1, id: 'principal', name: 'Principal', camera: { x, y: 25, scale: 1.2 },
  activeId: 'ventana-1', defaultTerminal: { profile: 'auto', cwd: null }, windows: [{ id: 'ventana-1', kind: 'terminal', title: 'Terminal 1',
    x: 2, y: 4, width: 400, height: 240, order: 1, terminal: { profile: 'cmd', cwd: 'C:\\Pruebas' } }] });

test('valida campos persistentes y rechaza datos de sesión o geometría inválida', () => {
  const saved = snapshot(40);
  assert.deepEqual(validateWorkspace(JSON.parse(JSON.stringify(saved))), saved);
  assert.throws(() => validateWorkspace({ ...saved, activeId: 'ausente' }));
  assert.throws(() => validateWorkspace({ ...saved, camera: { x: 0, y: 0, scale: Infinity } }));
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...saved.windows[0], sessionId: 'no-persistir' }] }));
});

test('serializa escrituras y conserva la versión anterior en Windows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbita-store-'));
  try {
    const store = new WorkspaceStore(directory);
    assert.deepEqual(await store.load(), { status: 'empty' });
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(x => store.save(snapshot(x)))), Array.from({ length: 4 }, () => ({ ok: true })));
    assert.deepEqual(await store.load(), { status: 'loaded', snapshot: snapshot(4) });
    assert.deepEqual(JSON.parse(await readFile(store.backup, 'utf8')), snapshot(3));
    assert.ok((await readdir(directory)).every(name => !name.endsWith('.tmp')));
    await unlink(store.path);
    assert.deepEqual(await store.load(), { status: 'loaded', snapshot: snapshot(3) });
    assert.deepEqual(await store.save(snapshot(5)), { ok: true });
    await writeFile(store.path, '{dañado');
    assert.equal((await store.load()).status, 'recovered');
    assert.equal((await store.save(snapshot(6))).ok, false);
    assert.equal(await readFile(store.path, 'utf8'), '{dañado');
    await writeFile(store.path, '{"schemaVersion":99}');
    assert.equal((await store.load()).status, 'blocked');
    assert.equal((await store.save(snapshot(7))).ok, false);
    assert.equal(await readFile(store.path, 'utf8'), '{"schemaVersion":99}');
    assert.equal((await new WorkspaceStore(join(directory, 'inexistente')).save(snapshot(8))).ok, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
