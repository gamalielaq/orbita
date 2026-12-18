const { copyFile } = require('node:fs/promises');
const path = require('node:path');
const { version } = require('../package.json');

async function release() {
  const { api } = await import('@electron-forge/core');
  const outDir = path.resolve('release');
  const results = await api.make({ dir: process.cwd(), platform: 'win32', arch: 'x64', outDir });
  const name = `Orbita-${version}-Setup.exe`;
  const installer = results.flatMap(result => result.artifacts).find(file => path.basename(file) === name);
  if (!installer) throw new Error(`Squirrel did not produce ${name}`);
  const destination = path.join(outDir, name);
  await copyFile(installer, destination);
  console.log(destination);
}

release().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
