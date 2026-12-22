import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SettingsStore, validateSettings } from '../src/core/persistence/settings-store.cjs';
import { DEFAULT_SETTINGS } from '../src/shared/settings-api.js';

test('valida rangos, enum y referencias, sin aceptar claves arbitrarias', () => {
  assert.deepEqual(validateSettings(DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  for (const value of [
    { ...DEFAULT_SETTINGS, appearance: { theme: 'sepia' } },
    { ...DEFAULT_SETTINGS, workspace: { ...DEFAULT_SETTINGS.workspace, panelWidth: 700 } },
    { ...DEFAULT_SETTINGS, terminal: { ...DEFAULT_SETTINGS.terminal, fontSize: 24.1 } },
    { ...DEFAULT_SETTINGS, terminal: { ...DEFAULT_SETTINGS.terminal, defaultProfile: 'node.exe' } },
    { ...DEFAULT_SETTINGS, credential: 'fixture' },
  ]) assert.throws(() => validateSettings(value), /valores no válidos/);
});

test('usa defaults sin escribir, persiste cambios y protege respaldo y versiones futuras', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'orbita-settings-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'settings.json');
  const store = new SettingsStore(directory);
  assert.deepEqual(await store.read(), { settings: DEFAULT_SETTINGS, writable: true, message: '' });
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await assert.rejects(store.save(DEFAULT_SETTINGS, () => false));
  const light = { ...DEFAULT_SETTINGS, appearance: { theme: 'light' as const } };
  await store.save(light, () => true);
  assert.deepEqual((await new SettingsStore(directory).read()).settings, light);
  await store.save({ ...light, terminal: { ...light.terminal, fontSize: 18 } }, () => true);
  await writeFile(file, '{roto');
  await assert.rejects(store.save(DEFAULT_SETTINGS, () => true), /cambiaron en disco/);
  const recovered = new SettingsStore(directory);
  assert.deepEqual((await recovered.read()).settings, light);
  assert.equal((await recovered.read()).writable, false);
  await writeFile(file, '{"schemaVersion":99}');
  const future = new SettingsStore(directory);
  assert.deepEqual((await future.read()).settings, DEFAULT_SETTINGS);
  assert.equal((await future.read()).writable, false);
  assert.equal(await readFile(file, 'utf8'), '{"schemaVersion":99}');
});
test('favoritos de proyectos válidos, únicos y opcionales', () => {
  const project = '11223344-1234-4234-8234-123456789abc';
  const prefs = (favoriteProjects: string[]) => ({ ...DEFAULT_SETTINGS, workspace:{ ...DEFAULT_SETTINGS.workspace, favoriteProjects } });
  assert.deepEqual(validateSettings(prefs([project])), prefs([project]));
  assert.throws(() => validateSettings(prefs([project, project])));
  assert.throws(() => validateSettings(prefs(['bad'])));
  const recent = { ...DEFAULT_SETTINGS, workspace: { ...DEFAULT_SETTINGS.workspace, recentProjects: [project] } };
  assert.deepEqual(validateSettings(recent), recent);
  assert.throws(() => validateSettings({ ...recent, workspace: { ...recent.workspace, recentProjects: ['bad'] }}));
});
