import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { ProjectManager } from '../src/core/projects/project-manager.cjs';
import { ProjectStore } from '../src/core/persistence/project-store.cjs';
import { emptyCatalog, validateCatalog } from '../src/core/projects/project-validation.cjs';
import { observeProject, requireDirectory, sameDirectory } from '../src/core/projects/project-directory.cjs';
import { detectGit } from '../src/core/projects/git-detector.cjs';

const authorized = () => true;
async function fixture(run: (root: string, store: ProjectStore) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'orbita-projects-unit-'));
  try { await run(root, new ProjectStore(root)); }
  finally { await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
}
const project = (directory: string) => ({ id: randomUUID(), name: 'Proyecto', directory });

test('esquema exacto, límites, referencias y datos prohibidos', () => {
  assert.deepEqual(validateCatalog(emptyCatalog()), emptyCatalog());
  for (const extra of [{ pid: 123 }, { commands: [] }, { schemaVersion: 2 }, { revision: -1 }, { revision: 1.1 }, { activeProjectId: randomUUID() }]) assert.throws(() => validateCatalog({ ...emptyCatalog(), ...extra }));
  for (const directory of ['\\\\server\\share', 'C:relative', 'C:\\safe\\..\\secret', 'C:\\bad\n', 'C:\\foo:stream']) assert.throws(() => validateCatalog({ ...emptyCatalog(), projects: [project(directory)] }));
  const entry = project('C:\\example');
  assert.throws(() => validateCatalog({ ...emptyCatalog(), projects: [entry, entry] }));
  assert.throws(() => validateCatalog({ ...emptyCatalog(), bindings: [{ workspaceId: 'principal', windowId: 'frame', projectId: entry.id }] }));
});
test('alta, selección, renombrado, identidad y restauración', () => fixture(async (root, store) => {
  const manager = new ProjectManager(store);
  const initial = await manager.load(); assert.equal(initial.storage, 'ready');
  const registered = await manager.register('  Mi proyecto  ', root, 0, authorized);
  const id = registered.catalog.projects[0].id;
  assert.equal(registered.catalog.projects[0].name, 'Mi proyecto'); assert.equal(registered.catalog.activeProjectId, id);
  const renamed = await manager.update(id, 'Renombrado', null, registered.catalog.revision, authorized);
  assert.equal(renamed.catalog.projects[0].id, id);
  await manager.select(null, authorized); await manager.select(id, authorized); await manager.drain();
  const restored = await new ProjectManager(new ProjectStore(root)).load();
  assert.equal(restored.catalog.projects[0].id, id); assert.equal(restored.catalog.activeProjectId, id);
  assert.equal(restored.catalog.projects[0].name, 'Renombrado');
}));
test('duplicados físicos y junctions, sin fusión por nombre', () => fixture(async (root, store) => {
  const directory = join(root, 'original'); const alias = join(root, 'alias'); const other = join(root, 'otro');
  await mkdir(directory); await mkdir(other); await symlink(directory, alias, 'junction');
  const manager = new ProjectManager(store); await manager.register('Igual', directory, 0, authorized);
  await assert.rejects(manager.register('Alias', alias, 1, authorized), { code: 'DUPLICATE' });
  await assert.rejects(manager.register('Otra ruta', directory.toLowerCase(), 1, authorized), { code: 'DUPLICATE' });
  const next = await manager.register('Igual', other, 1, authorized); assert.equal(next.catalog.projects.length, 2);
  assert.equal(sameDirectory(await requireDirectory(directory), await requireDirectory(alias)), true);
}));
test('relocalizar conserva ID y asociaciones; baja no borra archivos', () => fixture(async (root, store) => {
  const first = join(root, 'antes'); const second = join(root, 'después [x]'); await mkdir(first); await mkdir(second);
  const sentinel = join(first, 'no-borrar.txt'); await writeFile(sentinel, 'conservar');
  const manager = new ProjectManager(store);
  const created = await manager.register('Proyecto', first, 0, authorized); const id = created.catalog.projects[0].id;
  assert.equal(await manager.terminalTarget(id, 'principal', 'frame_1', authorized), (await requireDirectory(first)).directory);
  const current = await manager.load();
  const moved = await manager.update(id, 'Movido', second, current.catalog.revision, authorized);
  assert.equal(moved.catalog.projects[0].id, id); assert.equal(moved.catalog.bindings[0].projectId, id);
  const removed = await manager.remove(id, moved.catalog.revision, authorized);
  assert.deepEqual(removed.catalog.bindings, []); assert.equal(removed.catalog.activeProjectId, null);
  assert.equal(await readFile(sentinel, 'utf8'), 'conservar'); assert.equal((await requireDirectory(second)).directory.length > 0, true);
}));
test('conflictos y pérdida de autorización no cambian el registro', () => fixture(async (root, store) => {
  const manager = new ProjectManager(store);
  await assert.rejects(manager.register('No', root, 0, () => false), { code: 'NOT_AUTHORIZED' });
  const created = await manager.register('Sí', root, 0, authorized);
  await assert.rejects(manager.update(created.catalog.projects[0].id, 'No', null, 0, authorized), { code: 'CONFLICT' });
  assert.equal((await manager.load()).catalog.projects[0].name, 'Sí');
}));
test('directorio ausente, archivo y Git pasivo: carpeta, archivo y ancestro', () => fixture(async (root) => {
  const missing = await observeProject(project(join(root, 'ausente'))); assert.equal(missing.availability, 'missing');
  const file = join(root, 'file'); await writeFile(file, 'data');
  assert.equal((await observeProject(project(file))).availability, 'not-directory');
  const dir = join(root, 'repo'); const child = join(dir, 'sub'); await mkdir(dir); await mkdir(child);
  assert.equal(await detectGit(dir), 'not-detected');
  await mkdir(join(dir, '.git')); assert.equal(await detectGit(child), 'detected');
  await rm(join(dir, '.git'), { recursive: true }); await writeFile(join(dir, '.git'), 'gitdir: deliberately-not-followed');
  assert.equal(await detectGit(dir), 'detected');
  assert.equal(await readFile(join(dir, '.git'), 'utf8'), 'gitdir: deliberately-not-followed');
  await rm(join(dir, '.git')); const target = join(root, 'git-target'); await mkdir(target);
  await symlink(target, join(dir, '.git'), 'junction');
  assert.equal(await detectGit(dir), 'unknown', 'no sigue enlaces Git hacia otros destinos');
}));
test('disponibilidad no se persiste y no impide renombrar/quitar', () => fixture(async (root, store) => {
  const dir = join(root, 'removible'); await mkdir(dir); const manager = new ProjectManager(store);
  const created = await manager.register('Temporal', dir, 0, authorized); const id = created.catalog.projects[0].id;
  await rm(dir, { recursive: true });
  await assert.rejects(manager.terminalTarget(id, 'principal', 'frame', authorized), { code: 'DIRECTORY_UNAVAILABLE' });
  const renamed = await manager.update(id, 'Sin directorio', null, 1, authorized);
  assert.equal(renamed.catalog.projects[0].id, id);
  assert.equal((await readFile(store.path, 'utf8')).includes('availability'), false);
  await manager.remove(id, renamed.catalog.revision, authorized);
}));
test('directorio reemplazado no hereda silenciosamente la identidad registrada', () => fixture(async (root, store) => {
  const directory = join(root, 'estable'); await mkdir(directory);
  const manager = new ProjectManager(store); const first = await manager.register('P', directory, 0, authorized);
  const entry = first.catalog.projects[0]; assert.ok(entry.directoryIdentity);
  await rename(directory, join(root, 'anterior')); await mkdir(directory);
  assert.equal((await observeProject(entry)).availability, 'replaced');
  await assert.rejects(manager.terminalTarget(entry.id, 'principal', 'frame', authorized), { code: 'DIRECTORY_UNAVAILABLE' });
  const updated = await manager.update(entry.id, 'P', directory, first.catalog.revision, authorized);
  assert.notEqual(updated.catalog.projects[0].directoryIdentity, entry.directoryIdentity);
  assert.equal(updated.catalog.projects[0].id, entry.id);
  assert.equal((await observeProject(updated.catalog.projects[0])).availability, 'available');
}));
test('asociaciones estables se restauran y reconcilian sin IDs de procesos', () => fixture(async (root, store) => {
  const manager = new ProjectManager(store); const created = await manager.register('P', root, 0, authorized); const id = created.catalog.projects[0].id;
  await manager.terminalTarget(id, 'principal', 'visible', authorized); await manager.terminalTarget(id, 'principal', 'orphan', authorized);
  await manager.terminalTarget(id, 'secundario', 'visible', authorized);
  await manager.drain();
  const restored = new ProjectManager(new ProjectStore(root)); await restored.reconcile('principal', ['visible']);
  const state = await restored.load(); assert.deepEqual(state.catalog.bindings, [
    { workspaceId: 'principal', windowId: 'visible', projectId: id }, { workspaceId: 'secundario', windowId: 'visible', projectId: id },
  ]);
  assert.equal(await readFile(store.path, 'utf8').then(value => /sessionId|processId|pid|command|environment/.test(value)), false);
  await restored.forget('principal', 'visible', authorized);
  assert.deepEqual((await restored.load()).catalog.bindings, [{ workspaceId: 'secundario', windowId: 'visible', projectId: id }]);
}));
test('backup válido; corrupción y versión futura no se sobrescriben', () => fixture(async (root, store) => {
  await store.load(); await store.save(emptyCatalog()); await store.save({ ...emptyCatalog(), revision: 1 });
  await writeFile(store.path, '{corrupt');
  const recovery = new ProjectStore(root); const recovered = await recovery.load(); assert.equal(recovered.storage, 'readonly');
  await assert.rejects(recovery.save(emptyCatalog()), { code: 'READ_ONLY' }); assert.equal(await readFile(store.path, 'utf8'), '{corrupt');
  await writeFile(store.path, JSON.stringify({ ...emptyCatalog(), schemaVersion: 2 }));
  assert.equal((await new ProjectStore(root).load()).storage, 'blocked');
}));
test('cambios externos válidos y fallos de escritura no se pisan', () => fixture(async (root, store) => {
  await store.load(); await store.save(emptyCatalog());
  const external = JSON.stringify({ ...emptyCatalog(), revision: 8 }); await writeFile(store.path, external);
  await assert.rejects(store.save({ ...emptyCatalog(), revision: 2 }), { code: 'CONFLICT' }); assert.equal(await readFile(store.path, 'utf8'), external);
  const absent = new ProjectStore(join(root, 'absent')); await absent.load();
  await assert.rejects(absent.save(emptyCatalog()), { code: 'IO_FAILURE' });
}));
test('cola serializada rechaza versiones concurrentes, observaciones llegan aparte', () => fixture(async (root, store) => {
  const second = join(root, 'other'); await mkdir(second); const manager = new ProjectManager(store);
  const outcomes = await Promise.allSettled([manager.register('A', root, 0, authorized), manager.register('B', second, 0, authorized)]);
  assert.deepEqual(outcomes.map(outcome => outcome.status), ['fulfilled', 'rejected']);
  for (let i = 0; i < 40; i++) {
    const state = await manager.load();
    if (state.observations[0]?.availability === 'available') return;
    await delay(20);
  }
  assert.fail('Observación disponible');
}));
