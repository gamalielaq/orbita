import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WorkspaceStore, validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import type { SavedPane, WorkspaceSnapshot } from '../src/shared/workspace-api.js';
import { PANE_MAX_DEPTH, WORKSPACE_PANE_LIMIT, WORKSPACE_WINDOW_LIMIT } from '../src/shared/workspace-api.js';

const snapshot = (x: number): WorkspaceSnapshot => ({ schemaVersion: 1, id: 'principal', name: 'Principal', camera: { x, y: 25, scale: 1.2 },
  activeId: 'ventana-1', defaultTerminal: { profile: 'auto', cwd: null }, windows: [{ id: 'ventana-1', kind: 'terminal', title: 'Terminal 1',
    x: 2, y: 4, width: 400, height: 240, order: 1, terminal: { profile: 'cmd', cwd: 'C:\\Pruebas' } }] });

test('valida campos persistentes y rechaza datos de sesión o geometría inválida', () => {
  const saved = snapshot(40);
  assert.deepEqual(validateWorkspace(JSON.parse(JSON.stringify(saved))), saved);
  assert.throws(() => validateWorkspace({ ...saved, activeId: 'ausente' }));
  assert.throws(() => validateWorkspace({ ...saved, camera: { x: 0, y: 0, scale: Infinity } }));
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...saved.windows[0], sessionId: 'no-persistir' }] }));
});

test('valida árboles de paneles sin permitir colisiones con marcos ni datos de sesión', () => {
  const saved = snapshot(40);
  const window = saved.windows[0];
  const panes = { kind: 'split', id: 'division-1', axis: 'vertical', ratio: 0.4,
    first: { kind: 'terminal', id: window.id, terminal: window.terminal },
    second: { kind: 'split', id: 'division-2', axis: 'horizontal', ratio: 0.6,
      first: { kind: 'terminal', id: 'panel-2', terminal: { profile: 'cmd', cwd: 'C:\\Externo' } },
      second: { kind: 'terminal', id: 'panel-3', terminal: { profile: 'auto', cwd: 'C:\\Otro' } } } };
  const withPanes = { ...saved, windows: [{ ...window, panes }] };
  assert.deepEqual(validateWorkspace(withPanes), withPanes);
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: { ...panes, id: window.id } }] }));
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: { ...panes, ratio: 0.05 } }] }));
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: { ...panes,
    second: { ...panes.second, first: { kind: 'terminal', id: 'panel-2', terminal: { profile: 'auto', cwd: null, sessionId: 'no-persistir' } } } } }] }));
});

test('foco opcional solo identifica hojas propias y conserva layouts antiguos y hojas colapsadas', () => {
  const saved = snapshot(40), window = saved.windows[0];
  const first: SavedPane = { kind: 'terminal', id: window.id, terminal: window.terminal };
  const second: SavedPane = { kind: 'terminal', id: 'superviviente', terminal: { profile: 'powershell', cwd: 'C:\\Otra' } };
  const panes: SavedPane = { kind: 'split', id: 'division', axis: 'vertical', ratio: 0.5, first, second };
  const focused = { ...saved, windows: [{ ...window, panes, activePaneId: second.id }] };
  assert.deepEqual(validateWorkspace(focused), focused);
  assert.deepEqual(validateWorkspace(saved), saved, 'no añade foco ni árbol a layouts antiguos');
  const collapsed = { ...saved, windows: [{ ...window, panes: second, terminal: second.terminal, activePaneId: second.id }] };
  assert.deepEqual(validateWorkspace(collapsed), collapsed, 'la hoja no necesita llamarse como el marco');
  const single = { ...saved, windows: [{ ...window, activePaneId: window.id }] };
  assert.deepEqual(validateWorkspace(single), single);
  for (const activePaneId of ['division', 'ausente', null, undefined, 42, '']) {
    assert.throws(() => validateWorkspace({ ...focused, windows: [{ ...focused.windows[0], activePaneId }] }));
  }
  const other = { ...window, id: 'otro-marco', order: 2 };
  assert.throws(() => validateWorkspace({ ...focused, windows: [{ ...focused.windows[0], activePaneId: other.id }, other] }));
});

test('rechaza identidades duplicadas entre hojas, ramas y marcos simples', () => {
  const saved = snapshot(40), window = saved.windows[0];
  const leaf = (id: string): SavedPane => ({ kind: 'terminal', id, terminal: window.terminal });
  const split = (id: string, first: SavedPane, second: SavedPane): SavedPane => ({ kind: 'split', id, axis: 'vertical', ratio: 0.5, first, second });
  const withTree = (panes: SavedPane) => ({ ...saved, windows: [{ ...window, panes }] });
  assert.throws(() => validateWorkspace(withTree(split('division', leaf(window.id), leaf(window.id)))));
  assert.throws(() => validateWorkspace(withTree(split('division', leaf(window.id), leaf('division')))));
  assert.throws(() => validateWorkspace(withTree(split('division', leaf(window.id), split('division', leaf('a'), leaf('b'))))));
  const other = { ...window, id: 'otro-marco', order: 2 };
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: split('division', leaf(window.id), leaf(other.id)) }, other] }));
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: split(other.id, leaf(window.id), leaf('otra')) }, other] }));
  const sameLeaf = { ...other, panes: leaf('compartida') };
  assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: leaf('compartida') }, sameLeaf] }));
});

test('límites del validador incluyen hojas simples, profundidad y valores finitos exactos', () => {
  const saved = snapshot(40), window = saved.windows[0];
  const leaf = (id: string): SavedPane => ({ kind: 'terminal', id, terminal: window.terminal });
  const branch = (id: string, first: SavedPane, second: SavedPane): SavedPane => ({ kind: 'split', id, axis: 'horizontal', ratio: 0.5, first, second });
  const withTree = (panes: SavedPane) => ({ ...saved, windows: [{ ...window, panes }] });
  let deep = leaf(window.id);
  for (let index = 0; index < PANE_MAX_DEPTH; index++) deep = branch(`rama-${index}`, deep, leaf(`hoja-${index}`));
  assert.deepEqual(validateWorkspace(withTree(deep)), withTree(deep));
  assert.throws(() => validateWorkspace(withTree(branch('exceso', deep, leaf('hoja-extra')))));
  for (const ratio of [0.1, 0.9]) {
    const panes = { ...branch('division', leaf(window.id), leaf('segunda')), ratio };
    assert.deepEqual(validateWorkspace(withTree(panes)), withTree(panes));
  }
  for (const ratio of [0.099999, 0.900001, NaN, Infinity, -Infinity, '0.5', null]) {
    assert.throws(() => validateWorkspace(withTree({ ...branch('division', leaf(window.id), leaf('segunda')), ratio } as SavedPane)));
  }
  const windows = Array.from({ length: WORKSPACE_WINDOW_LIMIT }, (_, index) => ({ ...window, id: `marco-${index}`, order: index + 1 }));
  const full = { ...saved, activeId: windows[0].id, windows };
  assert.ok(windows.length <= WORKSPACE_PANE_LIMIT);
  assert.deepEqual(validateWorkspace(full), full);
  assert.throws(() => validateWorkspace({ ...full, windows: [{ ...windows[0], panes: branch('division', leaf(windows[0].id), leaf('extra')) }, ...windows.slice(1)] }));
  const cyclic: Record<string, unknown> = { kind: 'split', id: 'ciclo', axis: 'vertical', ratio: 0.5, second: leaf('segunda') };
  cyclic['first'] = cyclic;
  assert.throws(() => validateWorkspace(withTree(cyclic as unknown as SavedPane)));
});

test('rechaza campos volátiles en cada nivel del árbol y foco', () => {
  const saved = snapshot(40), window = saved.windows[0];
  const first = { kind: 'terminal', id: window.id, terminal: window.terminal };
  const second = { kind: 'terminal', id: 'segunda', terminal: { profile: 'cmd', cwd: 'C:\\Externo' } };
  const panes = { kind: 'split', id: 'division', axis: 'horizontal', ratio: 0.5, first, second };
  for (const volatile of [{ splitFrom: 'pty-origen' }, { sourceSessionId: 'pty-origen' }, { sessionId: 'pty' }, { output: 'salida' }, { command: 'comando' }]) {
    for (const altered of [{ ...panes, ...volatile }, { ...panes, first: { ...first, ...volatile } },
      { ...panes, second: { ...second, terminal: { ...second.terminal, ...volatile } } }]) {
      assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes: altered }] }));
    }
    assert.throws(() => validateWorkspace({ ...saved, windows: [{ ...window, panes, ...volatile }] }));
  }
});

test('guarda y reabre árbol/foco sin incorporar sesiones, conservando la copia anterior', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbita-pane-store-'));
  try {
    const saved = snapshot(40), window = saved.windows[0];
    const panes: SavedPane = { kind: 'split', id: 'division', axis: 'vertical', ratio: 0.7,
      first: { kind: 'terminal', id: window.id, terminal: window.terminal },
      second: { kind: 'terminal', id: 'personalizada', terminal: { profile: 'custom:11111111-1111-4111-8111-111111111111', cwd: 'C:\\Otra', agent: 'codex' } } };
    const focused: WorkspaceSnapshot = { ...saved, windows: [{ ...window, panes, activePaneId: 'personalizada' }] };
    const store = new WorkspaceStore(directory);
    assert.deepEqual(await store.save(saved), { ok: true });
    assert.deepEqual(await store.save(focused), { ok: true });
    assert.deepEqual(await new WorkspaceStore(directory).load(), { status: 'loaded', snapshot: focused });
    assert.deepEqual(JSON.parse(await readFile(store.backup, 'utf8')), saved);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('serializa escrituras y conserva la versión anterior en Windows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbita-store-'));
  try {
    const store = new WorkspaceStore(directory);
    assert.deepEqual(await store.load(), { status: 'empty' });
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(x => store.save(snapshot(x)))), Array.from({ length: 4 }, () => ({ ok: true })));
    assert.deepEqual(await store.load(), { status: 'loaded', snapshot: snapshot(4) });
    assert.deepEqual(JSON.parse(await readFile(store.backup, 'utf8')), snapshot(3));
    assert.ok((await readdir(directory)).every(name => !name.endsWith('.tmp')));
    await unlink(store.path);
    assert.deepEqual(await store.load(), { status: 'loaded', snapshot: snapshot(3) });
    assert.deepEqual(await store.save(snapshot(5)), { ok: true });
    await writeFile(store.path, '{dañado');
    assert.equal((await store.load()).status, 'recovered');
    assert.equal((await store.save(snapshot(6))).ok, false);
    assert.equal(await readFile(store.path, 'utf8'), '{dañado');
    await writeFile(store.path, '{"schemaVersion":99}');
    assert.equal((await store.load()).status, 'blocked');
    assert.equal((await store.save(snapshot(7))).ok, false);
    assert.equal(await readFile(store.path, 'utf8'), '{"schemaVersion":99}');
    assert.equal((await new WorkspaceStore(join(directory, 'inexistente')).save(snapshot(8))).ok, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
