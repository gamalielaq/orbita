import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { GitFault, GitRepository } from '../src/core/git/git-repository.cjs';
import { GitContextHub } from '../src/main/git-context.cjs';
import type { GitFailureCode, GitSnapshot, GitSwitchRequest } from '../src/shared/git-api.js';

const run = (cwd: string, ...argv: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=Orbita Test', '-c', 'user.email=orbita@example.invalid', ...argv], { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const hasCode = (code: GitFailureCode) => (error: unknown) => error instanceof GitFault && error.code === code;
const confirm = () => Promise.resolve(true);
const current = () => true;
const repo = new GitRepository();

async function fixture(t: TestContext, populated = true) {
  const base = await mkdtemp(join(tmpdir(), 'orbita-git-'));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const root = join(base, 'proyecto ñ');
  await mkdir(root);
  run(root, 'init', '-b', 'principal');
  if (populated) {
    await writeFile(join(root, 'archivo inicial.txt'), 'contenido');
    run(root, 'add', '--', 'archivo inicial.txt');
    run(root, 'commit', '-m', 'fixture');
    run(root, 'branch', 'rama-ñ');
  }
  return { root, base };
}

function request(snapshot: GitSnapshot, branch = 'rama-ñ'): GitSwitchRequest {
  const target = snapshot.branches.find(item => item.name === branch);
  assert.ok(target);
  return { projectId: 'fixture', branch, expectedRoot: snapshot.root, expectedBranch: snapshot.branch, expectedHead: snapshot.oid, expectedTarget: target.oid };
}

test('inspecciona repositorio desde subcarpeta, estado NUL Unicode y referencias remotas locales', async t => {
  const { root } = await fixture(t);
  await mkdir(join(root, 'subcarpeta'));
  run(root, 'update-ref', 'refs/remotes/local/principal', 'HEAD');
  run(root, 'config', 'branch.principal.remote', '.');
  run(root, 'config', 'branch.principal.merge', 'refs/remotes/local/principal');
  await writeFile(join(root, 'archivo inicial.txt'), 'modificado');
  await writeFile(join(root, 'nuevo ü.txt'), 'preparado');
  run(root, 'add', '--', 'nuevo ü.txt');
  await writeFile(join(root, 'sin seguimiento ñ.txt'), 'nuevo');
  const state = await repo.inspect(join(root, 'subcarpeta'));
  assert.equal(state.branch, 'principal');
  assert.deepEqual([state.staged, state.unstaged, state.untracked], [1, 1, 1]);
  assert.ok(state.branches.some(branch => branch.name === 'local/principal' && branch.remote));
  assert.ok(state.branches.some(branch => branch.name === 'rama-ñ' && !branch.remote));
  await assert.rejects(repo.switchBranch(root, request(state), confirm, current), hasCode('DIRTY'));
  assert.equal(run(root, 'branch', '--show-current'), 'principal');
});

test('renombrado preparado sigue sucio y un nombre parecido a cabecera no altera la rama', async t => {
  const { root } = await fixture(t);
  await writeFile(join(root, '# branch.head injected'), 'nombre literal');
  run(root, 'add', '--', '# branch.head injected'); run(root, 'commit', '-m', 'fixture rename source');
  run(root, 'mv', '--', '# branch.head injected', 'renombrado ñ.txt');
  const state = await repo.inspect(root);
  assert.equal(state.branch, 'principal'); assert.ok(state.staged > 0);
  await assert.rejects(repo.switchBranch(root, request(state), confirm, current), hasCode('DIRTY'));
});

test('distingue proyecto sin Git, bare, repo sin commits, detached y Git no disponible', async t => {
  const { root, base } = await fixture(t, false);
  const initial = await repo.inspect(root);
  assert.deepEqual([initial.branch, initial.oid, initial.branches.length], ['principal', null, 0]);
  await assert.rejects(repo.inspect(base), hasCode('NOT_REPOSITORY'));
  const bare = join(base, 'bare');
  run(base, 'init', '--bare', bare);
  await assert.rejects(repo.inspect(bare), hasCode('UNSUPPORTED'));
  run(root, 'commit', '--allow-empty', '-m', 'fixture');
  run(root, 'switch', '--detach');
  assert.equal((await repo.inspect(root)).branch, null);
  await assert.rejects(new GitRepository(async () => join(base, 'git-ausente.exe')).inspect(root), hasCode('UNAVAILABLE'));
});

test('confirmación explícita, revalidación tras cambio externo y exclusión por repositorio', async t => {
  const { root } = await fixture(t);
  const selection = request(await repo.inspect(root));
  let started = 0;
  const onConfirmed = () => { started++; };
  await assert.rejects(repo.switchBranch(root, selection, async () => false, current, onConfirmed), hasCode('NOT_AUTHORIZED'));
  assert.equal(started, 0);
  await assert.rejects(repo.switchBranch(root, selection, async () => {
    run(root, 'commit', '--allow-empty', '-m', 'cambio externo');
    return true;
  }, current, onConfirmed), hasCode('STALE'));
  assert.equal(started, 1);
  const latest = request(await repo.inspect(root));
  const updated = await repo.switchBranch(root, latest, async () => {
    await assert.rejects(repo.switchBranch(root, latest, confirm, current), hasCode('BUSY'));
    return true;
  }, current, onConfirmed);
  assert.equal(started, 2);
  assert.equal(updated.branch, 'rama-ñ');
  assert.equal(run(root, 'branch', '--show-current'), 'rama-ñ');
});

test('bloquea rama ocupada y filtros externos sin ejecutar ni modificar el repositorio', async t => {
  const { root, base } = await fixture(t);
  run(root, 'worktree', 'add', '--', join(base, 'otro árbol'), 'rama-ñ');
  const state = await repo.inspect(root);
  await assert.rejects(repo.switchBranch(root, request(state), confirm, current), hasCode('BRANCH_OCCUPIED'));
  run(root, 'config', 'filter.fixture.clean', 'no-ejecutar');
  await assert.rejects(repo.inspect(root), hasCode('UNSUPPORTED'));
  assert.equal(run(root, 'branch', '--show-current'), 'principal');
});

test('crea worktrees aislados en rama existente o nueva y revalida el destino', async t => {
  const { root, base } = await fixture(t);
  const state = await repo.inspect(root);
  assert.ok(state.oid);
  const request = { projectId: 'fixture', expectedRoot: state.root, folder: 'árbol paralelo', branch: 'rama-ñ', newBranch: false, source: 'rama-ñ', expectedSource: state.oid };
  await assert.rejects(repo.createWorktree(root, root, request, async () => true, current), hasCode('INVALID_ARGUMENT'));
  await assert.rejects(repo.createWorktree(root, base, request, async () => false, current), hasCode('NOT_AUTHORIZED'));
  assert.equal((await repo.inspect(root)).worktrees.length, 1);
  const changed = await repo.createWorktree(root, base, request, async () => true, current);
  assert.equal(changed.worktrees.length, 2);
  const tree = changed.worktrees.find(worktree => worktree.branch === 'rama-ñ');
  assert.ok(tree && !tree.primary && !tree.prunable);
  assert.equal(await repo.worktreeDirectory(root, tree.directory), join(base, request.folder));
  await writeFile(join(tree.directory, 'archivo inicial.txt'), 'contenido aislado');
  assert.equal(run(root, 'status', '--porcelain'), '');
  await assert.rejects(repo.createWorktree(root, base, { ...request, folder: 'otro' }, async () => true, current), hasCode('BRANCH_OCCUPIED'));
  await assert.rejects(repo.createWorktree(root, base, { ...request, folder: 'proyecto ñ', branch: 'nueva', newBranch: true, source: 'HEAD' }, async () => true, current), hasCode('INVALID_ARGUMENT'));
  const final = await repo.createWorktree(root, base, { ...request, folder: 'tercer árbol', branch: 'nueva', newBranch: true, source: 'HEAD' }, async () => true, current);
  assert.equal(final.worktrees.length, 3);
  assert.equal(run(join(base, 'tercer árbol'), 'branch', '--show-current'), 'nueva');
  await assert.rejects(repo.worktreeDirectory(root, base), hasCode('STALE'));
});

test('crea una rama en el directorio seleccionado y conserva el estado ante cambios locales', async t => {
  const { root } = await fixture(t);
  const state = await repo.inspect(root);
  const create: GitSwitchRequest = { branch: 'nueva-contextual', newBranch: true, expectedRoot: state.root,
    expectedBranch: state.branch, expectedHead: state.oid, expectedTarget: null };
  await assert.rejects(repo.switchBranch(root, create, async () => false, current), hasCode('NOT_AUTHORIZED'));
  assert.equal(run(root, 'branch', '--show-current'), 'principal');
  await writeFile(join(root, 'cambio-local.txt'), 'pendiente');
  await assert.rejects(repo.switchBranch(root, create, confirm, current), hasCode('DIRTY'));
  assert.equal(run(root, 'branch', '--show-current'), 'principal');
  await rm(join(root, 'cambio-local.txt'));
  const changed = await repo.switchBranch(root, create, confirm, current);
  assert.equal(changed.branch, 'nueva-contextual');
  assert.equal(run(root, 'branch', '--show-current'), 'nueva-contextual');
});

test('mantiene identidades separadas para worktrees y libera observadores al cerrar terminales', async t => {
  const { root, base } = await fixture(t);
  const sibling = join(base, 'sibling');
  run(root, 'branch', 'sibling-branch');
  run(root, 'worktree', 'add', '--', sibling, 'sibling-branch');
  const hub = new GitContextHub(() => {});
  t.after(() => hub.close());
  const [main, shared, tree] = await Promise.all([hub.inspect('a', root), hub.inspect('b', root), hub.inspect('c', sibling)]);
  assert.equal(main.root, shared.root);
  assert.notEqual(main.root, tree.root);
  assert.equal(main.commonDir, tree.commonDir);
  assert.notEqual(main.gitDir, tree.gitDir);
  assert.equal(hub.count(root), 2);
  assert.equal(hub.count(sibling), 1);
  hub.release('a'); hub.release('b'); hub.release('c');
  assert.equal(hub.count(root), 0);
  assert.equal(hub.count(sibling), 0);
});
