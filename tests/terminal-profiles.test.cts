import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { TerminalProfileCatalog, validateEdit } from '../src/core/terminal/profile-catalog.cjs';
import { detectWindowsShells, resolveWindowsShell } from '../src/core/terminal/windows-shell.cjs';
import { validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import type { ProfileEdit } from '../src/shared/terminal-profiles.js';

const draft: ProfileEdit = { id: null, revision: 0, name: 'Mi perfil', selection: null, args: ['argumento con espacios', '32'], directory: { kind: 'project' } };
const current = () => true;

test('valida DTO, límites de argv y ausencia de env; el layout guarda solo la referencia', () => {
  assert.deepEqual(validateEdit(draft), draft);
  for (const input of [{ ...draft, env: { TOKEN: 'fixture' } }, { ...draft, args: ['\r'] }, { ...draft, args: { first: 'a' } },
    { ...draft, directory: { kind: 'fixed', path: '\\\\server\\share' } }, { ...draft, directory: { kind: 'fixed', path: 'C:\\a:b' } }]) assert.throws(() => validateEdit(input));
  const id = 'custom:4059cfd6-e5c6-4c4b-bbf2-62cf7b750d83';
  const layout = { schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null,
    camera: { x: 0, y: 0, scale: 1 }, windows: [], defaultTerminal: { profile: id, cwd: null } };
  assert.equal(validateWorkspace(layout).defaultTerminal.profile, id);
  assert.throws(() => validateWorkspace({ ...layout, defaultTerminal: { ...layout.defaultTerminal, args: [] } }));
});

test('directorio contextual, guardado y respaldo ante corrupción o versiones futuras', { skip: process.platform !== 'win32' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'orbita-profile-core-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'terminal-profiles.json');
  const profiles = new TerminalProfileCatalog(root);
  await assert.rejects(profiles.save(draft, undefined, current));
  await profiles.save(draft, process.execPath, current);
  const state = await profiles.list();
  const profile = state.catalog.profiles[0];
  assert.ok(state.available.includes(profile.id));
  await assert.rejects(profiles.resolve(profile.id, root), { code: 'INVALID_CWD' });
  assert.deepEqual((await profiles.resolve(profile.id, root, true)).args, draft.args);
  await assert.rejects(profiles.resolve(profile.id, join(root, 'ausente'), true), { code: 'INVALID_CWD' });
  await assert.rejects(profiles.save({ ...draft, id: profile.id, revision: 1, directory: { kind: 'fixed', path: join(root, 'ausente') } }, undefined, current), { code: 'INVALID_CWD' });
  await profiles.save({ ...draft, id: profile.id, revision: 1, directory: { kind: 'selected' }, name: 'Editado' }, undefined, current);
  assert.equal((await profiles.resolve(profile.id, root)).name, 'Editado');
  await assert.rejects(profiles.resolve(profile.id), { code: 'INVALID_CWD' });
  await assert.rejects(profiles.remove(profile.id, 1, current), /cambiaron/);
  const reloaded = new TerminalProfileCatalog(root);
  assert.equal((await reloaded.list()).catalog.profiles[0].id, profile.id);
  await reloaded.remove(profile.id, 2, current);
  await assert.rejects(reloaded.resolve(profile.id), { code: 'SHELL_UNAVAILABLE' });
  await writeFile(file, '{roto');
  const recovered = new TerminalProfileCatalog(root);
  assert.equal((await recovered.list()).writable, false);
  await assert.rejects(recovered.remove(profile.id, 2, current));
  assert.equal(await readFile(file, 'utf8'), '{roto');
  await writeFile(file, '{"schemaVersion":99}');
  assert.equal((await new TerminalProfileCatalog(root).list()).catalog.profiles.length, 0);
  const shells = await detectWindowsShells();
  if (!shells.has('pwsh')) await assert.rejects(resolveWindowsShell('pwsh'), { code: 'SHELL_UNAVAILABLE' });
});
