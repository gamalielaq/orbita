// Packaged v0.2 integration. All Git commits/worktree creation below are fixtures in TEMP only.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { launch, until } = require('./release-desktop.cjs');
const { ProjectManager } = require('../dist/desktop/src/core/projects/project-manager.cjs');
const { ProjectStore } = require('../dist/desktop/src/core/persistence/project-store.cjs');
const quote = JSON.stringify;
const report = path.resolve('dist/release-0.2.0-validation/projects');
let desktop;
(async () => {
  await fs.mkdir(report, { recursive: true });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-v02-git-'));
  const root = path.join(profile, 'repo ñ'); const tree = path.join(profile, 'worktree paralelo');
  await fs.mkdir(root);
  const git = args => execFileSync('git.exe', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args], { cwd: root, encoding: 'utf8', windowsHide: true });
  git(['init', '-b', 'main']); await fs.writeFile(path.join(root, 'fixture.txt'), 'principal'); git(['add', 'fixture.txt']);
  git(['-c', 'user.name=Orbita fixture', '-c', 'user.email=fixture@invalid.local', '-c', 'commit.gpgsign=false', 'commit', '-m', 'temporary fixture']);
  git(['worktree', 'add', '-b', 'parallel', tree]);
  const manager = new ProjectManager(new ProjectStore(profile));
  const saved = await manager.register('Repositorio fixture', root, 0, () => true); await manager.drain();
  const id = saved.catalog.projects[0].id;
  const exe = path.resolve(process.argv[2]);
  const open = () => launch(profile, false, exe);
  desktop = await open();
  const js = source => desktop.evaluate(source);
  const state = async () => { const result = await js(`window.desktop.projects.git.inspect(${quote(id)})`); assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
  const first = await state(); assert.equal(first.branch, 'main'); assert.equal(first.worktrees.length, 2);
  const selectedTree = first.worktrees.find(item => item.branch === 'parallel'); assert.ok(selectedTree);
  const treeDirectory = await fs.realpath(selectedTree.directory); // Git porcelain uses forward slashes on Windows.
  await js(`document.querySelector('button[aria-label="Projects"]').click()`);
  await until(() => js(`!!document.querySelector('orbita-project-git button')`), Boolean, 'panel Git');
  await js(`document.querySelector('orbita-project-git button').click()`);
  await until(() => js(`document.querySelector('orbita-project-git').textContent`), text => text.includes('Worktrees (2)'), 'worktrees en EXE');
  await js(`document.querySelectorAll('orbita-project-git details')[1].open=true;[...document.querySelectorAll('orbita-project-git details:nth-of-type(2) li')].find(e=>e.textContent.includes('parallel')).querySelector('button').click()`);
  const terminalId = await until(() => js(`document.querySelector('orbita-terminal-view')?.dataset.sessionId`), Boolean, 'PTY en worktree');
  await until(() => js(`window.desktop.terminal.getState(${quote(terminalId)})`), result => result.ok && result.value.cwd === treeDirectory, 'cwd worktree');
  await fs.writeFile(path.join(tree, 'fixture.txt'), 'solo paralelo');
  assert.equal(await fs.readFile(path.join(root, 'fixture.txt'), 'utf8'), 'principal');
  await fs.writeFile(path.join(root, 'otro.txt'), 'externo');
  assert.equal((await state()).untracked, 1, 'Git externo se refleja al actualizar');
  const denied = await js(`window.desktop.projects.git.inspect('not-an-id')`); assert.equal(denied.ok, false);
  const snapshot = await desktop.send('Page.captureScreenshot'); await fs.writeFile(path.join(report, 'worktrees.png'), Buffer.from(snapshot.data, 'base64'));
  // Production workspace migration/restore, no launch replay.
  await desktop.close(); desktop = await open();
  const fresh = await until(() => js(`document.querySelector('orbita-terminal-view')?.dataset.sessionId`), value => value && value !== terminalId, 'PTY fresca');
  const restored = await js(`window.desktop.terminal.getState(${quote(fresh)})`); assert.equal(restored.value.cwd, treeDirectory);
  assert.equal((await state()).worktrees.length, 2);
  await desktop.close(); desktop = undefined;
  await fs.writeFile(path.join(report, 'results.json'), JSON.stringify({ exe, temporaryFixtureOnly: true, registeredProject: true, gitCliInPackagedApp: true,
    twoWorktreesDetected: true, independentFiles: true, externalChangeRefreshed: true, worktreeTerminalAndRestart: true, invalidIdRejected: true,
    mutationsWithNativeConfirmation: 'covered by Core/development adapter tests; OS confirmation not automated in EXE' }, null, 2));
  console.log('PASS v0.2 EXE: Git, worktrees, contexto PTY y reinicio.');
})().catch(async error => { console.error(error); if (desktop) await desktop.close().catch(() => {}); process.exitCode = 1; });
