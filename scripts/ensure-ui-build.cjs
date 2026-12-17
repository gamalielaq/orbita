// Development prerequisite only. Production/pack keep their explicit official APF build.
const { readFileSync, statSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function uiBuildReady(directory) {
  try {
    const manifest = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8'));
    const files = [manifest.types ?? manifest.typings, manifest.module, manifest.exports?.['./styles/neutral.css']];
    return manifest.name === 'orbita-ui' && files.every(file => typeof file === 'string' && statSync(path.join(directory, file)).isFile());
  } catch { return false; }
}
function ensureUiBuild(directory, build) {
  if (uiBuildReady(directory)) return;
  build();
  if (!uiBuildReady(directory)) throw new Error('El build de orbita-ui no produjo su API, bundle y estilos. Revisa npm run build:ui.');
}
module.exports = { uiBuildReady, ensureUiBuild };

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  try {
    ensureUiBuild(path.join(root, 'dist', 'orbita-ui'), () => {
      console.log('Preparando orbita-ui antes de iniciar el renderer…');
      const cli = path.join(path.dirname(require.resolve('@angular/cli/package.json')), 'bin', 'ng.js');
      const result = spawnSync(process.execPath, [cli, 'build', 'orbita-ui', '--configuration', 'development'], { cwd: root, stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(`Falló el build previo de orbita-ui (exit=${result.status}).`);
    });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
