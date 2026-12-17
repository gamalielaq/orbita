const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
async function run() {
  const version = process.env.ORBITA_EXPECTED_VERSION ?? require('../package.json').version;
  const output = path.resolve(process.argv[2] ?? (version === '0.1.0' ? 'out' : `out/v${version}`));
  const root = path.join(output, 'Orbita-win32-x64');
  const archive = path.join(root, 'resources/app.asar');
  const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/'));
  let comparedBuildFiles = 0;
  if (process.argv.includes('--compare-build')) {
    for (const name of entries.filter(name => /^\/dist\/(?:desktop\/src\/.+\.(?:cjs|js)|renderer\/browser\/.+\.(?:js|css))$/.test(name))) {
      const relative = name.slice(1);
      if (!asar.extractFile(archive, path.join(...relative.split('/'))).equals(await fs.readFile(path.resolve(relative)))) throw new Error('Paquete desactualizado: ' + relative);
      comparedBuildFiles++;
    }
  }
  const manifest = JSON.parse(asar.extractFile(archive, 'package.json').toString());
  if (manifest.version !== version) throw new Error('La versión del ASAR no coincide con la esperada.');
  const forbidden = entries.filter(name => /^\/(?:tests|docs|src|out|\.git)(?:\/|$)/.test(name) || name.startsWith('/dist/desktop/tests/') || /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|workspace\.json(?:\.bak)?)$/.test(name));
  if (forbidden.length) throw new Error('Forbidden payloads: ' + forbidden.join(', '));
  for (const name of ['conpty.node', 'conpty_console_list.node', 'conpty/conpty.dll', 'conpty/OpenConsole.exe']) await fs.access(path.join(root, 'resources/app.asar.unpacked/node_modules/node-pty/prebuilds/win32-x64', name));
  const names = [path.join(root, 'Orbita.exe'), archive, path.join(output, `make/squirrel.windows/x64/Orbita-${version}-Setup.exe`), path.join(output, `make/squirrel.windows/x64/orbita-${version}-full.nupkg`)];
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
  const result = { version, comparedBuildFiles, platform: 'win32', arch: 'x64', asarEntries: entries.length, projectSecretsOrFixturesFound: forbidden, unpackedConptyResources: true, artifacts };
  const report = version === '0.1.0' ? 'dist/release-validation' : `dist/release-${version}-validation`;
  await fs.mkdir(report, { recursive: true });
  await fs.writeFile(path.join(report, version === '0.1.0' ? 'artifacts.json' : 'inspection.json'), JSON.stringify(result,null,2) + '\n');
  console.log(JSON.stringify(result,null,2));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
