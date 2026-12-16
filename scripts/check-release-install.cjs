// Isolated clean install: never removes the developer's node_modules or stops ng serve.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orbita-clean-build-'));
const npm = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
fs.mkdirSync('dist/release-validation', { recursive: true });
const log = fs.openSync('dist/release-validation/clean-build.log', 'w');
try {
  for (const entry of ['src', 'projects', 'tests', 'scripts', 'package.json', 'package-lock.json', 'angular.json', 'tailwind.config.cjs', ...fs.readdirSync('.').filter(name => /^tsconfig.*\.json$/.test(name))]) fs.cpSync(entry, path.join(directory, entry), { recursive: true });
  for (const args of [['ci'], ['run', 'build'], ['run', 'test:terminal']]) {
    const result = spawnSync(process.execPath, [npm, ...args], { cwd: directory, stdio: ['ignore', log, log], timeout: 300000 });
    if (result.error || result.status !== 0) throw result.error || new Error('npm ' + args.join(' ') + ': exit ' + result.status);
  }
  fs.writeFileSync('dist/release-validation/clean-build.json', JSON.stringify({ directory, cleanNpmCi: true, strictBuild: true, realElectronPtyTest: true }, null, 2));
  console.log('PASS clean install, strict build and Electron PTY:', directory);
} catch (error) { console.error(error); process.exitCode = 1; }
finally { fs.closeSync(log); }
