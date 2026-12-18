// Own one isolated Electron harness; require both fresh assertions and a clean exit.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { validReport } = require('./workspace-report.cjs');
const root = path.resolve(__dirname, '..');
const report = path.join(root, 'dist/workspace-consolidation');
fs.mkdirSync(report, { recursive: true });
fs.rmSync(path.join(report, 'results.json'), { force: true });
const child = spawn(require('electron'), [path.join(root, 'dist/desktop/tests/workspace-collection-desktop.cjs')], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '', timedOut = false;
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log += data; process.stdout.write(data); });
const timer = setTimeout(() => { timedOut = true; console.error('Timeout del harness de workspaces; se termina solo su proceso propio.'); child.kill(); }, 180000);
child.on('error', error => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.on('close', (code, signal) => {
  clearTimeout(timer);
  fs.writeFileSync(path.join(report, 'latest-run.log'), log);
  const file = path.join(report, 'results.json');
  const complete = fs.existsSync(file) && validReport(fs.readFileSync(file, 'utf8'));
  if (!complete) console.error('Missing or incomplete workspace evidence.');
  fs.writeFileSync(path.join(report, 'run.json'), JSON.stringify({ code, signal, timedOut, complete, freshReport: fs.existsSync(path.join(report, 'results.json')) }, null, 2));
  if (timedOut || code !== 0 || !complete) process.exitCode = 1;
});
