const { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const electron = require('electron');

const root = mkdtempSync(join(tmpdir(), 'orbita-portable-'));
try {
  const runtime = join(root, 'runtime');
  const application = join(runtime, 'resources', 'app');
  cpSync(dirname(electron), runtime, { recursive: true });
  mkdirSync(join(application, 'node_modules'), { recursive: true });
  cpSync('dist', join(application, 'dist'), { recursive: true });
  // Electron uses the manifest in resources/app instead of a command-line entrypoint.
  writeFileSync(join(application, 'package.json'), JSON.stringify({
    ...require('../package.json'), main: 'dist/desktop/tests/terminal-desktop.cjs',
  }));
  for (const name of ['node-pty', 'node-addon-api']) {
    cpSync(dirname(require.resolve(`${name}/package.json`)), join(application, 'node_modules', name), { recursive: true });
  }
  const result = spawnSync(join(runtime, 'electron.exe'), [], {
    cwd: application, stdio: 'inherit', timeout: 110_000, env: { ...process.env, NODE_PATH: '' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Fallo en el paquete local: ${result.status}`);
} finally {
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; ; attempt++) {
    try { rmSync(root, { recursive: true, force: true }); break; }
    catch (error) {
      if (attempt === 20 || !['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(error.code)) throw error;
      Atomics.wait(wait, 0, 0, 300);
    }
  }
}
console.log('Paquete local validado: Electron y node-pty cargados desde la estructura temporal resources/app.');
