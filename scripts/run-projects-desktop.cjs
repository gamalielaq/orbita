const { spawn } = require('node:child_process');
const { mkdirSync, writeFileSync, rmSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const report = resolve('dist/phase-12-validation');
mkdirSync(report, { recursive: true });
rmSync(resolve(report, 'desktop.json'), { force: true });
const child = spawn(require('electron'), ['dist/desktop/tests/projects-desktop.cjs'], { cwd: process.cwd(), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log += data; process.stdout.write(data); });
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('close', code => {
  writeFileSync(resolve(report, 'desktop.log'), log);
  if (code !== 0 || !existsSync(resolve(report, 'desktop.json'))) {
    console.error(`Prueba Electron incompleta o fallida (exit=${code}).`); process.exitCode = 1;
  }
});
