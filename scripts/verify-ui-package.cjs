const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = process.cwd();
const target = path.resolve('dist/orbita-ui-validation/consumer');
const npm = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
function run(file, args) {
  const result = spawnSync(process.execPath, [file, ...args], { cwd: root, stdio: 'inherit', timeout: 180000 });
  if (result.error || result.status !== 0) throw result.error || new Error(args.join(' ') + ': ' + result.status);
}
try {
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ name: 'orbita-ui-local-consumer', private: true }));
  const sourceRoot = path.resolve('projects/orbita-ui/src');
  function inspectSource(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) { inspectSource(file); continue; }
      if (entry.name.endsWith('.spec.ts') || !/\.(ts|css|html)$/.test(entry.name)) continue;
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(!/material-symbols|@tailwind|--orbita-|window\.desktop|https?:\/\//.test(text), 'Consumer dependency in ' + file);
      for (const match of text.matchAll(/(?:from\s*|import\s*\()['"]([^'"]+)['"]/g)) {
        const specifier = match[1];
        if (specifier.startsWith('.')) assert.ok(path.resolve(path.dirname(file), specifier).startsWith(sourceRoot + path.sep), 'Import escapes library: ' + specifier);
        else assert.ok(['@angular/core', '@angular/common', 'tslib', 'rxjs', '@angular/cdk/a11y', '@angular/cdk/portal', '@angular/cdk/overlay', '@angular/cdk/scrolling'].includes(specifier), 'Unapproved runtime dependency: ' + specifier);
      }
    }
  }
  inspectSource(sourceRoot);
  const manifest = JSON.parse(fs.readFileSync('dist/orbita-ui/package.json', 'utf8'));
  const sourceManifest = JSON.parse(fs.readFileSync('projects/orbita-ui/package.json', 'utf8'));
  assert.equal(manifest.version, sourceManifest.version);
  assert.equal(manifest.private, true);
  for (const file of ['README.md', 'CHANGELOG.md', 'docs/tokens.md', 'docs/contextual-panel.md', 'docs/icon-button.md', 'docs/popover.md', 'docs/modal-panel.md']) assert.ok(fs.existsSync(path.join('dist/orbita-ui', file)), 'Missing distributed documentation: ' + file);
  assert.deepEqual(Object.keys(manifest.dependencies), ['tslib']);
  assert.deepEqual(Object.keys(manifest.peerDependencies).sort(), ['@angular/cdk', '@angular/common', '@angular/core', 'rxjs']);
  const fesm = fs.readFileSync('dist/orbita-ui/fesm2022/orbita-ui.mjs', 'utf8');
  assert.match(fesm, /ngDeclareComponent/);
  assert.match(fesm, /var\(--oui-/);
  assert.ok(!/from ['"](?:electron|node:|@xterm|node-pty)|material-symbols|@tailwind/.test(fesm));
  // Peers come from the existing Angular consumer, not duplicate Angular installations.
  run(npm, ['install', '--prefix', target, '--legacy-peer-deps', '--ignore-scripts', '--no-audit', '--no-fund', path.resolve(`dist/orbita-ui-${manifest.version}.tgz`)]);
  assert.ok(!fs.existsSync(path.join(target, 'node_modules/@angular/core')));
  const installed = path.join(target, 'node_modules/orbita-ui');
  assert.equal(require.resolve('orbita-ui/styles/neutral.css', { paths: [target] }), path.join(installed, 'styles/neutral.css'));
  assert.equal(fs.readFileSync(path.join(installed, 'styles/neutral.css'), 'utf8'), fs.readFileSync('projects/orbita-ui/styles/neutral.css', 'utf8'));
  assert.equal(fs.readFileSync(path.join(installed, 'fesm2022/orbita-ui.mjs'), 'utf8'), fesm);
  assert.throws(() => require.resolve('orbita-ui/src/lib/contextual-panel/contextual-panel', { paths: [target] }), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  run('node_modules/@angular/cli/bin/ng.js', ['build', 'orbita-ui-consumer']);
  fs.writeFileSync('dist/orbita-ui-validation/package-check.json', JSON.stringify({ version: manifest.version, partialApf: true, embeddedComponentStyles: true, neutralCssInstalled: true, installedTarballConsumedByAngular: true, deepImportsBlocked: true, duplicateAngularInstalled: false, runtimeSourceBoundariesChecked: true, documentationIncluded: true }, null, 2));
  console.log('PASS local npm pack consumer and package boundaries.');
} catch (error) { console.error(error); process.exitCode = 1; }
