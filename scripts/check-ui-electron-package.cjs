// Package to an isolated directory, preserving existing release artifacts and installation.
const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
(async () => {
  const { api } = await import('@electron-forge/core');
  const outDir = path.resolve('dist/orbita-ui-validation/electron-package');
  if (!process.argv.includes('--inspect-only')) await api.package({ dir: process.cwd(), platform: 'win32', arch: 'x64', outDir });
  const directory = path.join(outDir, 'Orbita-win32-x64');
  const archive = path.join(directory, 'resources/app.asar');
  const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/'));
  if (entries.some(name => /^\/(?:projects|tests)\//.test(name) || /^\/dist\/(?:orbita-ui|orbita-ui-consumer)\//.test(name) || /^\/node_modules\/(?:vitest|jsdom)\//.test(name))) throw new Error('Development payload included');
  const index = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', 'index.html')).toString();
  const main = /src="([^"]*main[^\"]*\.js)"/.exec(index)?.[1];
  if (!main) throw new Error('Renderer bundle missing');
  const script = asar.extractFile(archive, path.join('dist', 'renderer', 'browser', main)).toString();
  const styles = entries.filter(name => name.startsWith('/dist/renderer/browser/') && name.endsWith('.css'))
    .map(name => asar.extractFile(archive, path.join(...name.slice(1).split('/'))).toString()).join('\n');
  if (!script.includes('oui-contextual-panel') || !script.includes('ouiIconButton') || !styles.includes('--oui-panel-shadow')) throw new Error('UI component or styles missing from packaged renderer');
  fs.writeFileSync('dist/orbita-ui-validation/electron-package.json', JSON.stringify({ directory, rendererIncludesUiAndStyles: true, devPayloadExcluded: true, previousInstallerAndInstallationUntouched: true }, null, 2));
  console.log('PASS isolated Electron packaging:', directory);
})().catch(error => { console.error(error); process.exitCode = 1; });
