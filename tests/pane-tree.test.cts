import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SavedPane, SavedTerminal, WorkspaceSnapshot } from '../src/shared/workspace-api.js';
import { PANE_MAX_DEPTH, TERMINAL_VIEW_LIMIT, WORKSPACE_MAX_BYTES, WORKSPACE_PANE_LIMIT } from '../src/shared/workspace-api.js';
import { validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import { bindPaneResize, canSplitPane, displayedPaneRatio, findPane, paneDepth, paneKeyboardRatio, paneLayoutFitsStorage, paneLeaves, paneMinimumSize,
  paneResizeLimits, paneSizeAt, removePane, resizePane, splitPane, withPaneTerminals, PANE_DIVIDER_SIZE, PANE_MIN_SIZE,
  type PaneSplit } from '../src/renderer/app/workspace/windows/pane-tree.js';

const configuration: SavedTerminal = { profile: 'cmd', cwd: 'C:\\Fuera del proyecto' };
const leaf = (id: string): SavedPane => ({ kind: 'terminal', id, terminal: configuration });
const asSplit = (node: SavedPane): PaneSplit => { assert.equal(node.kind, 'split'); return node as PaneSplit; };
const snapshot = (panes: SavedPane, activePaneId = paneLeaves(panes)[0].id): WorkspaceSnapshot => ({
  schemaVersion: 1, id: 'principal', name: 'Principal', camera: { x: 50, y: -20, scale: 0.5 }, activeId: 'original',
  defaultTerminal: { profile: 'auto', cwd: null }, windows: [{ id: 'original', kind: 'terminal', title: 'Terminal 1',
    x: -40, y: 20, width: 800, height: 420, order: 1, terminal: paneLeaves(panes)[0].terminal, panes, activePaneId }],
});

test('divide ambos ejes conservando hojas y colapsa el original sin renombrar al superviviente', () => {
  const original = leaf('original');
  const divided = splitPane(original, 'original', 'vertical', 'segunda', configuration, 'division-1');
  const nested = splitPane(divided, 'segunda', 'horizontal', 'tercera', configuration, 'division-2');
  assert.deepEqual(paneLeaves(nested).map(pane => pane.id), ['original', 'segunda', 'tercera']);
  assert.equal(findPane(nested, 'original'), original);
  assert.equal(asSplit(nested).first, asSplit(divided).first);
  const withoutOriginal = removePane(nested, 'original');
  assert.ok(withoutOriginal);
  assert.equal(withoutOriginal, asSplit(nested).second);
  const survivor = removePane(withoutOriginal, 'tercera');
  assert.ok(survivor);
  assert.equal(survivor.id, 'segunda');
  assert.deepEqual(validateWorkspace(snapshot(survivor, 'segunda')), snapshot(survivor, 'segunda'));
  const again = splitPane(survivor, 'segunda', 'vertical', 'cuarta', configuration, 'division-3');
  assert.deepEqual(validateWorkspace(snapshot(again, 'cuarta')), snapshot(again, 'cuarta'));
  assert.equal(findPane(again, 'segunda'), survivor);
  assert.equal(removePane(survivor, 'segunda'), null);
  assert.equal(removePane(again, 'ausente'), again);
});

test('configuraciones por hoja y ratios son inmutables; IDs inválidos o repetidos no mutan', () => {
  const tree = splitPane(leaf('original'), 'original', 'horizontal', 'segunda', configuration, 'division');
  for (const [id, splitId] of [['segunda', 'otra'], ['nueva', 'original'], ['nueva', 'nueva'], ['', 'otra'], ['nueva', 'no válido']]) {
    assert.equal(splitPane(tree, 'original', 'vertical', id, configuration, splitId), tree);
  }
  assert.equal(splitPane(tree, 'division', 'vertical', 'nueva', configuration, 'otra'), tree);
  assert.equal(splitPane(tree, 'ausente', 'vertical', 'nueva', configuration, 'otra'), tree);
  assert.equal(resizePane(tree, 'division', NaN), tree);
  assert.equal(resizePane(tree, 'division', Infinity), tree);
  assert.equal(resizePane(tree, 'ausente', 0.2), tree);
  assert.equal(asSplit(resizePane(tree, 'division', -10)).ratio, 0.1);
  assert.equal(asSplit(resizePane(tree, 'division', 10)).ratio, 0.9);
  assert.equal(asSplit(tree).ratio, 0.5);
  const custom: SavedTerminal = { profile: 'custom:11111111-1111-4111-8111-111111111111', cwd: 'C:\\Otra', agent: 'codex' };
  const configured = withPaneTerminals(tree, id => id === 'segunda' ? custom : configuration);
  assert.equal(paneLeaves(configured)[1].terminal, custom);
  assert.equal(paneLeaves(tree)[1].terminal, configuration);
  assert.deepEqual(validateWorkspace(snapshot(configured, 'segunda')), snapshot(configured, 'segunda'));
});

test('mínimos recursivos y límites px/ratio mantienen todo el subárbol usable al reducir el exterior', () => {
  const side = splitPane(leaf('original'), 'original', 'vertical', 'segunda', configuration, 'lateral');
  const nested = asSplit(splitPane(side, 'original', 'horizontal', 'tercera', configuration, 'apilada'));
  const { width, height } = PANE_MIN_SIZE;
  assert.deepEqual(paneMinimumSize(nested), { width: width * 2 + PANE_DIVIDER_SIZE, height: height * 2 + PANE_DIVIDER_SIZE });
  const limits = paneResizeLimits(nested, width * 3 + PANE_DIVIDER_SIZE);
  assert.ok(Math.abs(limits.min - 1 / 3) < 1e-12);
  assert.ok(Math.abs(limits.max - 2 / 3) < 1e-12);
  const minimum = paneMinimumSize(nested);
  assert.equal(displayedPaneRatio(nested, minimum.width), 0.5);
  assert.deepEqual(paneSizeAt(nested, 'original', { width: 198, height: 102 }), PANE_MIN_SIZE);
  assert.deepEqual(paneSizeAt(nested, 'segunda', minimum), { width, height: minimum.height });
  const uneven = asSplit(resizePane(nested, nested.id, 0.1));
  assert.equal(displayedPaneRatio(uneven, minimum.width), 0.5, 'el tamaño exterior no modifica el ratio guardado');
  assert.equal(uneven.ratio, 0.1);
  assert.deepEqual(paneResizeLimits(uneven, 10000), { min: 0.1, max: 0.9 });
  assert.equal(paneSizeAt(nested, 'ausente', minimum), undefined);
  let unbalanced = leaf('original');
  for (let index = 0; index < PANE_MAX_DEPTH; index++) {
    unbalanced = splitPane(unbalanced, 'original', 'vertical', `desigual-${index}`, configuration, `rama-desigual-${index}`);
  }
  const asymmetric = asSplit(unbalanced), asymmetricMinimum = paneMinimumSize(asymmetric);
  const asymmetricLimits = paneResizeLimits(asymmetric, asymmetricMinimum.width);
  assert.ok(asymmetricLimits.min >= 0.1 && asymmetricLimits.max <= 0.9 && asymmetricLimits.min <= asymmetricLimits.max);
  for (const pane of paneLeaves(asymmetric)) {
    assert.ok(paneSizeAt(asymmetric, pane.id, asymmetricMinimum)!.width >= PANE_MIN_SIZE.width - 1e-8);
  }
});

test('teclado respeta eje, pasos fino/normal y extremos geométricos', () => {
  const tree = asSplit(splitPane(leaf('original'), 'original', 'vertical', 'segunda', configuration, 'division'));
  const extent = PANE_MIN_SIZE.width * 3 + PANE_DIVIDER_SIZE;
  const limits = paneResizeLimits(tree, extent);
  assert.equal(paneKeyboardRatio(tree, extent, 'Home'), limits.min);
  assert.equal(paneKeyboardRatio(tree, extent, 'End'), limits.max);
  assert.equal(paneKeyboardRatio(tree, extent, 'ArrowRight'), 0.55);
  assert.equal(paneKeyboardRatio(tree, extent, 'ArrowLeft', true), 0.49);
  assert.equal(paneKeyboardRatio(tree, extent, 'ArrowUp'), undefined);
  assert.equal(paneKeyboardRatio(tree, extent, 'Enter'), undefined);
  const minimum = paneMinimumSize(tree);
  const constrained = asSplit(resizePane(tree, tree.id, 0.1));
  assert.equal(paneKeyboardRatio(constrained, minimum.width, 'End'), 0.1, 'un divider inmóvil conserva la preferencia guardada');
  const horizontal = { ...tree, axis: 'horizontal' as const };
  assert.equal(paneKeyboardRatio(horizontal, 1000, 'ArrowDown'), 0.55);
  assert.equal(paneKeyboardRatio(horizontal, 1000, 'ArrowRight'), undefined);
});

test('admisión comprueba recursos globales/pending, hojas persistidas, profundidad y espacio en ambos ejes', () => {
  const tree = leaf('original');
  const options = { leafCount: 1, liveCount: TERMINAL_VIEW_LIMIT - 1, axis: 'vertical' as const,
    size: { width: PANE_MIN_SIZE.width * 2 + PANE_DIVIDER_SIZE, height: PANE_MIN_SIZE.height } };
  assert.equal(canSplitPane(tree, 'original', options), true);
  assert.equal(canSplitPane(tree, 'original', { ...options, liveCount: TERMINAL_VIEW_LIMIT }), false, 'incluye la última vista reservada aún sin PTY');
  assert.equal(canSplitPane(tree, 'original', { ...options, leafCount: WORKSPACE_PANE_LIMIT }), false);
  assert.equal(canSplitPane(tree, 'original', { ...options, size: { ...options.size, width: options.size.width - 1 } }), false);
  assert.equal(canSplitPane(tree, 'original', { ...options, size: { ...options.size, height: PANE_MIN_SIZE.height - 1 } }), false);
  assert.deepEqual(paneSizeAt(tree, 'original', { width: 1000, height: 100 }), { width: 1000, height: 100 }, 'una hoja simple no inventa espacio para dividir');
  assert.equal(canSplitPane(tree, 'original', { ...options, size: undefined }), false);
  assert.equal(canSplitPane(tree, 'original', { ...options, size: { width: Infinity, height: 1000 } }), false);
  const horizontal = { ...options, axis: 'horizontal' as const, size: { width: PANE_MIN_SIZE.width, height: PANE_MIN_SIZE.height * 2 + PANE_DIVIDER_SIZE } };
  assert.equal(canSplitPane(tree, 'original', horizontal), true);
  assert.equal(canSplitPane(tree, 'original', { ...horizontal, size: { ...horizontal.size, height: horizontal.size.height - 1 } }), false);
  const once = splitPane(tree, 'original', 'vertical', 'segunda', configuration, 'division');
  const smaller = paneSizeAt(once, 'original', options.size);
  assert.equal(canSplitPane(once, 'original', { ...options, leafCount: 2, size: smaller }), false, 'dos clics antes del render no reutilizan el tamaño anterior');
});

test('todo paso hasta los límites compartidos se guarda, y el siguiente no modifica el árbol', () => {
  let chain = leaf('original');
  for (let index = 0; index < PANE_MAX_DEPTH; index++) {
    const id = index === 0 ? 'original' : `hoja-${index}`;
    chain = splitPane(chain, id, index % 2 ? 'horizontal' : 'vertical', `hoja-${index + 1}`, configuration, `division-${index}`);
    assert.deepEqual(validateWorkspace(snapshot(chain)), snapshot(chain));
  }
  assert.equal(paneDepth(chain, `hoja-${PANE_MAX_DEPTH}`), PANE_MAX_DEPTH);
  assert.equal(splitPane(chain, `hoja-${PANE_MAX_DEPTH}`, 'vertical', 'exceso', configuration, 'division-exceso'), chain);
  assert.equal(canSplitPane(chain, `hoja-${PANE_MAX_DEPTH}`, { leafCount: paneLeaves(chain).length, liveCount: 0,
    axis: 'vertical', size: { width: 1e6, height: 1e6 } }), false);
  let balanced = leaf('original');
  for (let index = 1; index < WORKSPACE_PANE_LIMIT; index++) {
    const target = paneLeaves(balanced).reduce((a, b) => paneDepth(balanced, a.id)! <= paneDepth(balanced, b.id)! ? a : b);
    balanced = splitPane(balanced, target.id, index % 2 ? 'horizontal' : 'vertical', `panel-${index}`, configuration, `rama-${index}`);
    assert.deepEqual(validateWorkspace(snapshot(balanced)), snapshot(balanced));
  }
  assert.equal(paneLeaves(balanced).length, WORKSPACE_PANE_LIMIT);
  assert.equal(splitPane(balanced, 'original', 'vertical', 'exceso', configuration, 'rama-exceso'), balanced);
});

test('el presupuesto de disco cuenta UTF-8 y formato, además del número de hojas', () => {
  const saved = snapshot(leaf('original'));
  const directory = 'C:\\' + '界'.repeat(4090);
  const terminal: SavedTerminal = { profile: 'cmd', cwd: directory };
  const windows = Array.from({ length: 40 }, (_, index) => ({ ...saved.windows[0], id: `marco-${index}`, order: index + 1,
    terminal, panes: { kind: 'terminal' as const, id: `marco-${index}`, terminal }, activePaneId: `marco-${index}` }));
  const large = { ...saved, activeId: windows[0].id, windows };
  assert.deepEqual(validateWorkspace(large), large);
  assert.equal(paneLayoutFitsStorage(saved), true);
  assert.ok(JSON.stringify(large, null, 2).length < WORKSPACE_MAX_BYTES, 'el número de caracteres no basta');
  assert.ok(Buffer.byteLength(JSON.stringify(large, null, 2) + '\n', 'utf8') > WORKSPACE_MAX_BYTES);
  assert.equal(paneLayoutFitsStorage(large), false);
});

function dividerFixture(captureFails = false) {
  const browser = new EventTarget();
  const document = Object.assign(new EventTarget(), { defaultView: browser, hidden: false });
  let captured: number | undefined;
  let focused = false;
  const divider = Object.assign(new EventTarget(), { ownerDocument: document,
    setPointerCapture: (id: number) => { if (captureFails) throw new Error('sin puntero'); captured = id; },
    hasPointerCapture: (id: number) => captured === id,
    releasePointerCapture: () => { captured = undefined; },
    focus: () => { focused = true; },
  });
  let releases = 0, moves = 0;
  const finishes: boolean[] = [];
  const cancel = bindPaneResize(divider as unknown as HTMLElement, 7, {
    move: () => { moves++; }, finish: commit => { finishes.push(commit); }, release: () => { releases++; },
  });
  const pointer = (type: string, pointerId = 7, buttons = 1) => divider.dispatchEvent(Object.assign(new Event(type), { pointerId, buttons }));
  return { divider, browser, document, pointer, cancel, finishes,
    state: () => ({ captured, focused, releases, moves }) };
}

test('arrastre enfoca el divider, aísla otros punteros y confirma exactamente una vez', () => {
  const f = dividerFixture();
  assert.equal(f.state().focused, true);
  f.pointer('pointermove', 8);
  f.pointer('pointerup', 8);
  assert.equal(f.state().moves, 0);
  assert.equal(f.state().releases, 0);
  f.pointer('pointermove');
  f.pointer('pointerup');
  f.pointer('lostpointercapture');
  f.cancel?.();
  assert.deepEqual(f.finishes, [true]);
  assert.deepEqual(f.state(), { captured: undefined, focused: true, releases: 1, moves: 2 });
});

test('Escape, blur, hidden, captura perdida y cancelación de ciclo liberan el world lock y los listeners', () => {
  const cases: Array<(f: ReturnType<typeof dividerFixture>) => void> = [
    f => f.document.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' })),
    f => f.divider.dispatchEvent(new Event('blur')),
    f => f.browser.dispatchEvent(new Event('blur')),
    f => { f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange')); },
    f => f.pointer('pointercancel'),
    f => f.pointer('lostpointercapture'),
    f => f.pointer('pointermove', 7, 0),
    f => f.cancel?.(), // workspace hidden, close, tree removal and destruction use this same cleanup.
  ];
  for (const action of cases) {
    const f = dividerFixture();
    f.pointer('pointermove');
    action(f);
    f.cancel?.();
    f.pointer('pointerup');
    f.browser.dispatchEvent(new Event('blur'));
    assert.deepEqual(f.finishes, [false]);
    assert.deepEqual(f.state(), { captured: undefined, focused: true, releases: 1, moves: 1 });
  }
  const failed = dividerFixture(true);
  assert.equal(failed.cancel, undefined);
  assert.equal(failed.state().releases, 1);
  assert.deepEqual(failed.finishes, []);
});
