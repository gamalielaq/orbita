import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { AgentLauncher, resolveAgentInvocation } from '../src/core/terminal/agent-launcher.cjs';

test('detecta un npm conocido sin leer el wrapper; conserva argv separado y rechaza un bin inesperado', { skip: process.platform !== 'win32' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'Órbita wrappers '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = join(root, 'node_modules', '@openai', 'codex');
  const entry = join(pkg, 'bin', 'codex.js');
  const wrapper = join(root, 'codex.cmd');
  await mkdir(dirname(entry), { recursive: true });
  await writeFile(entry, '');
  await writeFile(wrapper, 'Archivo de prueba; nunca se ejecuta');
  const manifest = join(pkg, 'package.json');
  await writeFile(manifest, JSON.stringify({ name: '@openai/codex', bin: { codex: 'bin/codex.js' } }));
  assert.deepEqual(await resolveAgentInvocation('codex', wrapper, dirname(process.execPath)), {
    mode: 'npm', executable: await realpath(process.execPath), args: [await realpath(entry)],
  });
  await writeFile(manifest, JSON.stringify({ name: '@openai/codex', bin: { codex: 'otro.js' } }));
  assert.equal(await resolveAgentInvocation('codex', wrapper, dirname(process.execPath)), null);
  assert.equal(await resolveAgentInvocation('pi', wrapper, dirname(process.execPath)), null);
  assert.equal(await resolveAgentInvocation('opencode', undefined, '.;\\\\server\\share'), null);
});

test('preferencias y ruta explícita persisten y una ruta ausente no recurre a PATH', { skip: process.platform !== 'win32' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'orbita-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'terminal-agents.json');
  const launcher = new AgentLauncher(root);
  await launcher.setPath('opencode', process.execPath, () => true);
  await launcher.remember('opencode', 'powershell', () => true);
  const persisted = new AgentLauncher(root);
  const state = await persisted.list();
  assert.equal(state.preferredProfile, 'powershell');
  assert.equal(state.agents.find(agent => agent.id === 'opencode')?.configured, process.execPath);
  assert.deepEqual(await persisted.resolve('opencode'), { executable: await realpath(process.execPath), args: [], mode: 'exe' });
  const value = JSON.parse(await readFile(file, 'utf8'));
  value.paths.opencode = join(root, 'ausente.exe');
  await writeFile(file, JSON.stringify(value));
  await assert.rejects(new AgentLauncher(root).resolve('opencode'), { code: 'SHELL_UNAVAILABLE' });
  await assert.rejects(persisted.setPath('opencode', null, () => true), /cambió en disco/);
});
