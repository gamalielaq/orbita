const path = require('node:path');
module.exports = {
  packagerConfig: {
    name: 'Orbita', executableName: 'Orbita',
    icon: path.resolve('build/icon.ico'),
    asar: { unpack: '**/node_modules/node-pty/**' },
    prune: true,
    ignore: file => {
      const name = file.replaceAll('\\', '/');
      if (name.startsWith('/node_modules/node-pty/')) {
        const part = name.slice('/node_modules/node-pty/'.length);
        const allowed = ['lib', 'prebuilds', 'prebuilds/win32-x64', 'third_party', 'third_party/conpty', 'package.json', 'LICENSE', 'README.md'].includes(part) ||
          part.startsWith('lib/') || part.startsWith('prebuilds/win32-x64/') || part.startsWith('third_party/conpty/');
        return !allowed || /\.pdb$|\.test\.|\.map$/.test(part);
      }
      return !(name === '' || name === '/package.json' || name === '/node_modules' || name.startsWith('/node_modules/') ||
        ['/dist', '/dist/desktop', '/dist/desktop/src', '/dist/renderer'].includes(name) ||
        name.startsWith('/dist/desktop/src/') || name.startsWith('/dist/renderer/'));
    },
    win32metadata: { ProductName: 'Órbita', FileDescription: 'Órbita — espacio de trabajo espacial', OriginalFilename: 'Orbita.exe' },
  },
  // node-pty 1.1 ships Node-API prebuilds; source rebuild needs absent VS Build Tools.
  // Release acceptance MUST exercise ConPTY from the packaged and installed executable.
  rebuildConfig: { ignoreModules: ['node-pty'] },
  makers: [{ name: '@electron-forge/maker-squirrel', config: {
    name: 'orbita', authors: 'Órbita', exe: 'Orbita.exe',
    setupExe: `Orbita-${require('./package.json').version}-Setup.exe`, setupIcon: path.resolve('build/icon.ico'), noMsi: true,
  } }],
  publishers: [],
};
