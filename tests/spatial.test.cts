import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindCanvasInput } from '../src/renderer/app/workspace/spatial/canvas-input.js';
import { clientToScreen, fitCamera, INITIAL_CAMERA, panCamera, screenToWorld, wheelPixels, worldToScreen, zoomAt, ZOOM_LIMITS, type Camera, type ScreenPoint } from '../src/renderer/app/workspace/spatial/camera.js';
import { openingRect, outsideResizeEdge, resizeWindow, type ResizeEdge } from '../src/renderer/app/workspace/windows/window-geometry.js';
import { SpatialWindowManager } from '../src/renderer/app/workspace/windows/window-manager.js';

function near(actual: ScreenPoint, expected: ScreenPoint): void {
  assert.ok(Math.abs(actual.x - expected.x) < 1e-8 && Math.abs(actual.y - expected.y) < 1e-8,
    `${JSON.stringify(actual)} ≈ ${JSON.stringify(expected)}`);
}

test('resize exterior conserva siete píxeles de pantalla en ocho direcciones a cualquier zoom', () => {
  for (const scale of [0.1, 0.5, 1, 1.25, 4]) {
    const rect = { x: 100, y: 80, width: 800 * scale, height: 420 * scale };
    const right = rect.x + rect.width, bottom = rect.y + rect.height;
    const points: Record<ResizeEdge, ScreenPoint> = {
      n: { x: rect.x + rect.width / 2, y: rect.y - 6 }, s: { x: rect.x + rect.width / 2, y: bottom + 6 },
      w: { x: rect.x - 6, y: rect.y + rect.height / 2 }, e: { x: right + 6, y: rect.y + rect.height / 2 },
      nw: { x: rect.x - 6, y: rect.y - 6 }, ne: { x: right + 6, y: rect.y - 6 },
      sw: { x: rect.x - 6, y: bottom + 6 }, se: { x: right + 6, y: bottom + 6 },
    };
    for (const edge of Object.keys(points) as ResizeEdge[]) assert.equal(outsideResizeEdge(rect, points[edge]), edge);
    assert.equal(outsideResizeEdge(rect, { x: rect.x + 1, y: rect.y + 1 }), undefined, 'no captura el contenido');
    assert.equal(outsideResizeEdge(rect, { x: rect.x - 8, y: rect.y }), undefined, 'no invade el fondo más allá del margen');
  }
});

test('convierte posiciones negativas y compensa el origen del viewport', () => {
  const world = { x: -480.5, y: 27 };
  for (const scale of [0.1, 0.63, 1, 4]) {
    const camera = { x: 85.5, y: -42, scale };
    near(screenToWorld(worldToScreen(world, camera), camera), world);
  }
  near(clientToScreen({ x: 88, y: 105 }, { x: 56, y: 78 }), { x: 32, y: 27 });
  near(worldToScreen({ x: -20, y: 30 }, { x: 80, y: -10, scale: 2 }), { x: 40, y: 50 });
});

test('zoom conserva el ancla incluso al alcanzar el mínimo y máximo', () => {
  const origin = { x: 68, y: -27, scale: 1.7 };
  const anchor = { x: 320, y: 145 };
  const pinned = screenToWorld(anchor, origin);
  for (const [requested, expected] of [[0.02, 0.1], [0.6, 0.6], [9, 4], [1, 1]]) {
    const camera = zoomAt(origin, anchor, requested, ZOOM_LIMITS);
    assert.equal(camera.scale, expected);
    near(worldToScreen(pinned, camera), anchor);
  }
  assert.equal(wheelPixels(2, 1, 500), 32);
  assert.equal(wheelPixels(-1, 2, 500), -240);
  assert.equal(wheelPixels(2.5, 0, 500), 2.5);
});

test('pan conserva el delta en píxeles y no modifica la cámara original', () => {
  for (const scale of [0.1, 1, 4]) {
    const before = { ...INITIAL_CAMERA, scale };
    const world = { x: -42, y: 16 };
    const screen = worldToScreen(world, before);
    const after = panCamera(before, { x: -9000, y: 4000 });
    near(worldToScreen(world, after), { x: screen.x - 9000, y: screen.y + 4000 });
    assert.deepEqual(before, { x: 0, y: 0, scale });
  }
});

test('encuadra rectángulos a distinto tamaño; vacío no modifica la cámara', () => {
  const items = [{ x: -500, y: -80, width: 100, height: 40 }, { x: 600, y: 310, width: 200, height: 90 }];
  for (const viewport of [{ width: 900, height: 700 }, { width: 360, height: 190 }]) {
    const camera = fitCamera(items, viewport, 40, ZOOM_LIMITS);
    assert.ok(camera);
    near(worldToScreen({ x: 150, y: 160 }, camera), { x: viewport.width / 2, y: viewport.height / 2 });
    const lo = worldToScreen({ x: -500, y: -80 }, camera);
    const hi = worldToScreen({ x: 800, y: 400 }, camera);
    assert.ok(lo.x >= 39.999 && lo.y >= 39.999 && hi.x <= viewport.width - 39.999 && hi.y <= viewport.height - 39.999);
  }
  assert.equal(fitCamera([], { width: 900, height: 700 }, 40, ZOOM_LIMITS), null);
  assert.equal(fitCamera(items, { width: 0, height: 700 }, 40, ZOOM_LIMITS), null);
  assert.equal(fitCamera(items, { width: 20, height: 10 }, 40, ZOOM_LIMITS)?.scale, ZOOM_LIMITS.min);
  assert.equal(fitCamera([{ x: 0, y: 0, width: 5, height: 5 }], { width: 800, height: 600 }, 40, ZOOM_LIMITS)?.scale, ZOOM_LIMITS.max);
});

test('cancelaciones y destrucción liberan captura y listeners', () => {
  const classes = new Set<string>();
  const browser = new EventTarget();
  const background = new EventTarget();
  let captured: number | undefined;
  const element = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: browser },
    classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name),
      toggle: (name: string, active: boolean) => active ? classes.add(name) : classes.delete(name) },
    focus: () => {}, setPointerCapture: (id: number) => { captured = id; },
    hasPointerCapture: (id: number) => captured === id, releasePointerCapture: () => { captured = undefined; },
  });
  let camera: Camera = INITIAL_CAMERA;
  const dispose = bindCanvasInput(element as unknown as HTMLElement, background as unknown as HTMLElement, {
    read: () => camera, write: (next) => { camera = next; }, limits: ZOOM_LIMITS,
  });
  const pointer = (type: string, x = 0) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 7, button: 0, buttons: 1, clientX: x, clientY: 0 });
    if (type === 'pointerdown') Object.defineProperty(event, 'target', { value: background });
    element.dispatchEvent(event);
  };
  for (const cancel of [() => pointer('pointercancel'), () => pointer('lostpointercapture'), () => browser.dispatchEvent(new Event('blur'))]) {
    pointer('pointerdown');
    assert.equal(captured, 7);
    pointer('pointermove', 12);
    cancel();
    assert.equal(captured, undefined);
    assert.equal(classes.has('is-panning'), false);
    const current = camera;
    pointer('pointermove', 100);
    assert.equal(camera, current);
  }
  pointer('pointerdown');
  dispose();
  assert.equal(captured, undefined);
  const current = camera;
  pointer('pointerdown');
  pointer('pointermove', 100);
  assert.equal(captured, undefined);
  assert.equal(camera, current);
});

test('resize en ocho direcciones conserva las aristas opuestas, también al alcanzar mínimos', () => {
  const start = { x: -75, y: -26, width: 300, height: 210 };
  const min = { width: 200, height: 145 };
  const expected: Record<ResizeEdge, readonly number[]> = {
    n: [-75, -6, 300, 190], ne: [-75, -6, 330, 190], e: [-75, -26, 330, 210],
    se: [-75, -26, 330, 230], s: [-75, -26, 300, 230], sw: [-45, -26, 270, 230],
    w: [-45, -26, 270, 210], nw: [-45, -6, 270, 190],
  };
  for (const direction of Object.keys(expected) as ResizeEdge[]) {
    const result = resizeWindow(start, direction, { x: 30, y: 20 }, min);
    assert.deepEqual([result.x, result.y, result.width, result.height], expected[direction]);
    const shrinking = resizeWindow(start, direction, { x: direction.includes('w') ? 999 : -999, y: direction.includes('n') ? 999 : -999 }, min);
    assert.equal(shrinking.width, direction === 'n' || direction === 's' ? start.width : min.width);
    assert.equal(shrinking.height, direction === 'e' || direction === 'w' ? start.height : min.height);
    if (direction.includes('w')) assert.equal(shrinking.x + shrinking.width, start.x + start.width);
    if (direction.includes('n')) assert.equal(shrinking.y + shrinking.height, start.y + start.height);
  }
});

test('colocación usa rectángulo visible del mundo y evita repetir la primera posición', () => {
  const view = { x: -800, y: -450, width: 420, height: 300 };
  const preferred = { width: 340, height: 250 };
  const min = { width: 200, height: 145 };
  const first = openingRect(view, preferred, min, []);
  assert.ok(first.x >= view.x && first.x + first.width <= view.x + view.width);
  assert.ok(first.y >= view.y && first.y + first.height <= view.y + view.height);
  assert.notDeepEqual(openingRect(view, preferred, min, [first]), first);
});

test('gestor crea, actualiza y cierra sin reordenar el DOM lógico ni acumular índices', () => {
  const store = new SpatialWindowManager({ width: 200, height: 145 }, { width: 340, height: 250 });
  const view = { x: 0, y: 0, width: 900, height: 650 };
  const records = Array.from({ length: 6 }, () => store.create('demo', 'Demo', view));
  const ids = records.map(record => record.id);
  const [first, second] = ids;
  assert.equal(new Set(ids).size, 6);
  store.move(first, { x: -20, y: -55 });
  store.rename(first, 'Nueva');
  assert.deepEqual([store.get(first)?.x, store.get(first)?.y, store.get(first)?.title], [-20, -55, 'Nueva']);
  assert.equal(store.get(second), records[1]);
  const original = store.get(first)!;
  store.setGeometry(first, { ...original, width: NaN });
  assert.equal(store.get(first), original);
  for (let index = 0; index < 3; index++) for (const id of ids) store.select(id);
  store.select(first);
  assert.deepEqual(store.windows().map(window => window.id), ids);
  assert.equal(store.get(first)?.order, 6);
  assert.equal(store.activeId(), first);
  store.close(first);
  assert.equal(store.get(first), undefined);
  assert.equal(store.activeId(), ids[5]);
  assert.deepEqual(store.windows().map(window => window.order), [1, 2, 3, 4, 5]);
});
