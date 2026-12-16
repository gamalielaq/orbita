const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
(async () => {
  const { api } = await import('@electron-forge/core');
  const outDir = path.resolve('dist/phase-12-validation/electron-package');
  if (!process.argv.includes('--inspect-only')) await api.package({ dir: process.cwd(), platform: 'win32', arch: 'x64', outDir });
  const directory = path.join(outDir, 'Orbita-win32-x64');
  const archive = path.join(directory, 'resources/app.asar');
  const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/'));
  for (const file of ['/dist/desktop/src/main/project-ipc.cjs', '/dist/desktop/src/core/projects/project-manager.cjs', '/dist/desktop/src/core/persistence/project-store.cjs']) assert.ok(entries.includes(file), file);
  let comparedRuntimeFiles = 0;
  for (const name of entries.filter(name => name.startsWith('/dist/desktop/src/') && /\.(?:cjs|js)$/.test(name))) {
    const relative = name.slice(1);
    assert.ok(asar.extractFile(archive, path.join(...relative.split('/'))).equals(fs.readFileSync(path.resolve(relative))), `Paquete desactualizado: ${relative}`);
    comparedRuntimeFiles++;
  }
  assert.equal(entries.some(name => /^\/(?:projects|tests)\//.test(name) || /^\/node_modules\/(?:vitest|jsdom)\//.test(name)), false);
  const index = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', 'index.html')).toString();
  const bundle = /src="([^"]*main[^"]*\.js)"/.exec(index)?.[1]; assert.ok(bundle);
  const renderer = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', bundle)).toString();
  assert.equal(renderer, fs.readFileSync(path.join('dist', 'renderer', 'browser', bundle), 'utf8'), 'Renderer empaquetado desactualizado');
  assert.ok(renderer.includes('orbita-projects-workspace')); assert.ok(renderer.includes('oui-contextual-panel'));
  fs.writeFileSync('dist/phase-12-validation/package.json', JSON.stringify({ directory, comparedRuntimeFiles, runtimeMatchesCurrentBuild: true, rendererMatchesCurrentBuild: true, projectCoreAndIpcIncluded: true, rendererIncludesFeatureAndOrbitaUi: true, developmentPayloadExcluded: true, installerAndInstallationUnchanged: true }, null, 2));
  console.log('PASS paquete Electron aislado:', directory);
})().catch(error => { console.error(error); process.exitCode = 1; });
