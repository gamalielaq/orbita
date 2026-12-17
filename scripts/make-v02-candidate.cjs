// Isolated Forge/Squirrel output: never invokes the installer or touches installed user data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const { version } = require('../package.json');
const hash = file => new Promise((resolve, reject) => {
  const digest = crypto.createHash('sha256');
  const stream = fs.createReadStream(file);
  stream.on('data', data => digest.update(data)); stream.on('error', reject);
  stream.on('end', () => resolve(digest.digest('hex')));
});
(async () => {
  assert.equal(version, '0.2.0');
  const report = path.resolve('dist/release-0.2.0-validation');
  fs.mkdirSync(report, { recursive: true });
  const outDir = path.resolve('out', 'v0.2.0');
  const { api } = await import('@electron-forge/core');
  const made = await api.make({ dir: process.cwd(), platform: 'win32', arch: 'x64', outDir });
  const packaged = path.join(outDir, 'Orbita-win32-x64');
  const archive = path.join(packaged, 'resources/app.asar');
  const names = asar.listPackage(archive).map(name => name.replaceAll('\\', '/'));
  const forbidden = names.filter(name => /^\/(?:src|tests|docs|projects|\.git)(?:\/|$)/.test(name) ||
    /^\/dist\/desktop\/tests\//.test(name) || /^\/node_modules\/(?:vitest|jsdom)\//.test(name) ||
    /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|workspaces?\.json(?:\.bak)?|settings\.json|terminal-agents\.json|terminal-profiles\.json)$/.test(name));
  assert.deepEqual(forbidden, []);
  const manifest = JSON.parse(asar.extractFile(archive, 'package.json').toString()); assert.equal(manifest.version, version);
  const required = ['main/index.cjs', 'main/project-ipc.cjs', 'main/profile-ipc.cjs', 'main/agent-ipc.cjs', 'main/settings-ipc.cjs',
    'core/git/git-repository.cjs', 'core/persistence/workspace-collection.cjs', 'core/persistence/settings-store.cjs'];
  for (const file of required) assert.ok(names.includes('/dist/desktop/src/' + file), file);
  for (const name of names.filter(name => /^\/dist\/desktop\/src\/.+\.(?:cjs|js)$/.test(name))) {
    const relative = name.slice(1);
    assert.ok(asar.extractFile(archive, path.join(...relative.split('/'))).equals(fs.readFileSync(path.resolve(relative))), `Stale runtime: ${relative}`);
  }
  for (const native of ['conpty.node', 'conpty_console_list.node', 'conpty/conpty.dll', 'conpty/OpenConsole.exe']) {
    assert.ok(fs.existsSync(path.join(packaged, 'resources/app.asar.unpacked/node_modules/node-pty/prebuilds/win32-x64', native)), native);
  }
  const index = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', 'index.html')).toString();
  const bundle = /src="([^"]*main[^\"]*\.js)"/.exec(index)?.[1]; assert.ok(bundle);
  const script = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', bundle));
  assert.ok(script.equals(fs.readFileSync(path.join('dist', 'renderer', 'browser', bundle))));
  for (const selector of ['oui-contextual-panel', 'orbita-projects-workspace', 'orbita-settings', 'orbita-agent-launch-dialog']) assert.ok(script.includes(Buffer.from(selector)), selector);
  const files = [...new Set([path.join(packaged, 'Orbita.exe'), archive, ...made.flatMap(result => result.artifacts)])];
  const artifacts = [];
  for (const file of files) {
    let machine;
    if (/\.exe$/i.test(file)) {
      const handle = fs.openSync(file, 'r'); const header = Buffer.alloc(4096); fs.readSync(handle, header, 0, header.length, 0); fs.closeSync(handle);
      const code = header.readUInt16LE(header.readUInt32LE(0x3c) + 4);
      machine = code === 0x8664 ? 'x64' : code === 0x14c ? 'x86' : 'unknown';
      assert.equal(machine, /Setup\.exe$/.test(file) ? 'x86' : 'x64');
    }
    artifacts.push({ path: file, bytes: fs.statSync(file).size, machine, sha256: await hash(file) });
  }
  const result = { version, status: 'local-candidate-not-installed', libraryVersion: require('../projects/orbita-ui/package.json').version,
    platform: 'win32', arch: 'x64', runtimeMatchesBuild: true, nativePrebuildsUnpacked: true, developmentAndUserDataExcluded: true,
    installedApplicationUntouched: true, packaged, artifacts };
  fs.writeFileSync(path.join(report, 'artifacts.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
