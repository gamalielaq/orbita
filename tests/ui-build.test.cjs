const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { uiBuildReady, ensureUiBuild } = require('../scripts/ensure-ui-build.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbita-ui-prerequisite-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return path.join(root, 'orbita-ui');
}
function build(directory) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'orbita-ui', types: 'index.d.ts', module: 'index.mjs', exports: { './styles/neutral.css': './neutral.css' } }));
  for (const file of ['index.d.ts', 'index.mjs', 'neutral.css']) fs.writeFileSync(path.join(directory, file), '// fixture');
}
test('sin dist construye antes de continuar', t => {
  const directory = fixture(t); let calls = 0;
  assert.equal(uiBuildReady(directory), false);
  ensureUiBuild(directory, () => { calls++; build(directory); });
  assert.equal(calls, 1); assert.equal(uiBuildReady(directory), true);
});
test('paquete completo no reconstruye ni toca la salida del watcher', t => {
  const directory = fixture(t); build(directory);
  ensureUiBuild(directory, () => assert.fail('no reconstruir'));
});
test('declaraciones, bundle y CSS son requisitos reales, no solo package.json', t => {
  const directory = fixture(t);
  for (const file of ['index.d.ts', 'index.mjs', 'neutral.css']) {
    build(directory); fs.unlinkSync(path.join(directory, file));
    assert.equal(uiBuildReady(directory), false);
    ensureUiBuild(directory, () => build(directory)); assert.equal(uiBuildReady(directory), true);
  }
});
test('fallo o salida incompleta detiene el arranque del consumidor', t => {
  const directory = fixture(t);
  assert.throws(() => ensureUiBuild(directory, () => { throw new Error('compiler failed'); }), /compiler failed/);
  assert.throws(() => ensureUiBuild(directory, () => {}), /no produjo/);
});
