const { launch } = require('./release-desktop.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const report = path.resolve(process.argv[3]);
const profile = path.join(process.env.APPDATA, 'Orbita');
const file = path.join(profile, 'workspace.json');
const hash = async () => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
let app;
async function run() {
  await fs.mkdir(report, { recursive: true });
  // Open the real default profile, without issuing any shell command or modifying its layout.
  app = await launch(profile, true);
  assert.equal(await app.evaluate('window.desktop.getVersion()'), '0.1.0');
  await new Promise(resolve => setTimeout(resolve, 1500));
  await app.close(); app = undefined;
  const before = await hash();
  const installer = path.resolve('out/make/squirrel.windows/x64/Orbita-0.1.0-Setup.exe');
  const child = spawn(installer, ['--silent'], { stdio: 'ignore' });
  const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  assert.equal(exitCode, 0);
  assert.equal(await hash(), before, 'reinstalar conserva el layout de uso real');
  const installed = path.join(process.env.LOCALAPPDATA, 'orbita/app-0.1.0');
  const digest = async name => crypto.createHash('sha256').update(await fs.readFile(name)).digest('hex');
  for (const name of ['Orbita.exe', 'resources/app.asar']) assert.equal(await digest(path.join(installed,name)), await digest(path.resolve('out/Orbita-win32-x64',name)));
  app = await launch(profile, true);
  assert.equal(await app.evaluate('window.desktop.getVersion()'), '0.1.0');
  await app.close(); app = undefined;
  await fs.writeFile(path.join(report, 'results.json'), JSON.stringify({ installed, profile, installerExitCode: exitCode, defaultLayoutSurvivesReinstall: true, installedBytesMatchPackage: true, reopenedAfterReinstall: true },null,2));
  console.log('PASS reinstall:', installed);
}
run().catch(async error => { console.error(error); if(app) await app.close().catch(()=>{});process.exitCode=1; });
