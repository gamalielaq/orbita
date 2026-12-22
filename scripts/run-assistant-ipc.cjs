const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

async function run() {
  const root = path.resolve(__dirname, '..');
  const report = path.join(root, 'dist/assistant-models/ipc.json');
  await fs.mkdir(path.dirname(report), { recursive: true });
  await fs.rm(report, { force: true });
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require('electron'), [path.join(root, 'dist/desktop/tests/assistant-models-ipc.cjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; child.kill(); }, 90000);
  child.stdout.on('data', data => process.stdout.write(data));
  child.stderr.on('data', data => process.stderr.write(data));
  try {
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(timedOut, false);
    assert.equal(code, 0, 'Electron debe cerrar con código 0');
    const result = JSON.parse(await fs.readFile(report, 'utf8'));
    assert.equal(Object.keys(result).length, 9);
    assert.ok(Object.values(result).every(value => value === true));
  } finally { clearTimeout(timer); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
