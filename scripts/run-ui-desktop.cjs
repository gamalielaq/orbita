const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const resultFile = 'dist/orbita-ui-validation/desktop.json';
fs.rmSync(resultFile, { force: true });
const result = spawnSync(require('electron'), ['dist/desktop/tests/orbita-ui-desktop.cjs', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'], { stdio: 'inherit', timeout: 90000 });
if (result.error || result.status !== 0 || !fs.existsSync(resultFile)) {
  console.error(result.error || `Electron test did not complete successfully (exit ${result.status}, report ${fs.existsSync(resultFile)}).`);
  process.exitCode = 1;
}
