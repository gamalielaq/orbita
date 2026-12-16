const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
async function run() {
  const root = path.resolve('out/Orbita-win32-x64');
  const archive = path.join(root, 'resources/app.asar');
  const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/'));
  const forbidden = entries.filter(name => /^\/(?:tests|docs|src|out|\.git)(?:\/|$)/.test(name) || name.startsWith('/dist/desktop/tests/') || /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|workspace\.json(?:\.bak)?)$/.test(name));
  if (forbidden.length) throw new Error('Forbidden payloads: ' + forbidden.join(', '));
  for (const name of ['conpty.node', 'conpty_console_list.node', 'conpty/conpty.dll', 'conpty/OpenConsole.exe']) await fs.access(path.join(root, 'resources/app.asar.unpacked/node_modules/node-pty/prebuilds/win32-x64', name));
  const names = [path.join(root, 'Orbita.exe'), archive, path.resolve('out/make/squirrel.windows/x64/Orbita-0.1.0-Setup.exe'), path.resolve('out/make/squirrel.windows/x64/orbita-0.1.0-full.nupkg')];
  const artifacts = [];
  for (const file of names) {
    const data = await fs.readFile(file);
    let machine;
    if (file.endsWith('.exe')) {
      const pe = data.readUInt32LE(0x3c); const value = data.readUInt16LE(pe + 4);
      machine = value === 0x8664 ? 'x64' : value === 0x14c ? 'x86' : 'unknown';
      if (machine !== 'x64' && !(file.endsWith('Setup.exe') && machine === 'x86')) throw new Error('Unexpected PE machine: ' + file);
    }
    artifacts.push({ path: file, machine, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
  }
  const result = { version: '0.1.0', platform: 'win32', arch: 'x64', asarEntries: entries.length, projectSecretsOrFixturesFound: forbidden, unpackedConptyResources: true, artifacts };
  await fs.mkdir('dist/release-validation', { recursive: true });
  await fs.writeFile('dist/release-validation/artifacts.json', JSON.stringify(result,null,2) + '\n');
  console.log(JSON.stringify(result,null,2));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
