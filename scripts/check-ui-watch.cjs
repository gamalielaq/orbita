// Isolated watch output. Remove only this probe, never overwrite concurrent source edits.
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const source = 'projects/orbita-ui/src/lib/icon-button/icon-button.css';
const probe = '\n/* orbita-ui watch verification */\n:host { --_oui-watch-probe: 1; }\n';
const out = 'dist/orbita-ui-validation/watch-output';
const child = spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', 'orbita-ui', '--configuration', 'development', '--watch', '--output-path', out], { stdio: ['ignore', 'pipe', 'pipe'] });
let text = '', builds = 0, phase = 0, done = false;
const deadline = setTimeout(() => finish(new Error('Watch verification timed out')), 90000);
function removeProbe() { const value = fs.readFileSync(source, 'utf8'); if (value.includes(probe)) fs.writeFileSync(source, value.replace(probe, '')); }
function finish(error) {
  if (done) return; done = true; clearTimeout(deadline); removeProbe(); child.kill();
  fs.writeFileSync('dist/orbita-ui-validation/watch.log', text);
  if (error) { console.error(error); process.exitCode = 1; }
  else { fs.writeFileSync('dist/orbita-ui-validation/watch.json', JSON.stringify({ isolatedOutput: out, initialBuild: true, sourceChangeRebuilt: true, sourceRestoredAndRebuilt: true }, null, 2)); console.log('PASS library watch: build, source change, restoration.'); }
}
function receive(data) {
  text += data.toString();
  const count = (text.match(/Library bundle generation complete/g) || []).length;
  if (count <= builds || done) return; builds = count;
  const fesm = `${out}/fesm2022/orbita-ui.mjs`;
  if (phase === 0) { phase = 1; fs.appendFileSync(source, probe); }
  else if (phase === 1) {
    if (!fs.readFileSync(fesm, 'utf8').includes('--_oui-watch-probe')) return finish(new Error('Changed CSS missing from watched APF'));
    phase = 2; removeProbe();
  } else if (!fs.readFileSync(fesm, 'utf8').includes('--_oui-watch-probe')) finish();
}
child.stdout.on('data', receive); child.stderr.on('data', receive);
child.once('error', finish); child.once('exit', code => { if (!done) finish(new Error('Watcher exited: ' + code)); });
process.once('SIGINT', () => finish(new Error('Interrupted')));
