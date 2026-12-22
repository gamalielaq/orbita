const { spawn } = require('node:child_process');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');

async function run() {
  const root = path.resolve(__dirname, '..');
  const profile = await mkdtemp(path.join(tmpdir(), 'orbita-codex-probe-'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const checkOnly = process.argv.includes('--check-only');
  const child = spawn(require('electron'), [path.join(root, 'dist/desktop/src/main/codex-probe.cjs'), '--codex-probe', `--user-data-dir=${profile}`, ...(checkOnly ? ['--check-only'] : [])], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = '', stderrBytes = 0, timedOut = false;
  // Keep only the explicitly projected report; Electron diagnostics are not echoed.
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', data => {
    output += data;
    if (output.length > 512 * 1024) { timedOut = true; child.kill(); }
  });
  child.stderr.on('data', data => { stderrBytes += data.length; });
  const timer = setTimeout(() => { timedOut = true; child.kill(); }, 180000);
  try {
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    const reports = output.split(/\r?\n/).filter(line => line.startsWith('{')).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(value => value?.kind === 'orbita-codex-probe');
    const report = reports.length === 1 ? reports[0] : null;
    if (report) console.log(JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ electronExitCode: code, timedOut, electronStderrBytes: stderrBytes, freshReport: !!report }));
    if (report?.exit?.closed === false || timedOut || !report) console.error(`Cierre no confirmado; se conserva el perfil temporal: ${profile}`);
    else await rm(profile, { recursive: true, force: true });
    if (timedOut || code !== 0 || report?.status !== (checkOnly ? 'checked' : 'passed') || report?.exit?.code !== 0 || report.exit.forced || !report.exit.closed) process.exitCode = 1;
  } finally { clearTimeout(timer); }
}

run().catch(() => { console.error('No se pudo ejecutar el diagnóstico de Codex.'); process.exitCode = 1; });
