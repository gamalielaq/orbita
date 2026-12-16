import assert from 'node:assert/strict';
import type { WebContents } from 'electron';

interface Snapshot {
  view: { left: number; top: number; right: number; bottom: number };
  camera: { x: number; y: number; scale: number };
  cards: { x: string; y: string; left: number; top: number; right: number; bottom: number }[];
  controls: number[];
  panning: boolean;
}

export async function verifyCanvas(contents: WebContents): Promise<void> {
  const snapshot = async (): Promise<Snapshot> => contents.executeJavaScript(`new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const viewport = document.querySelector('.workspace-viewport');
      const matrix = new DOMMatrix(getComputedStyle(document.querySelector('.canvas-world')).transform);
      const controls = document.querySelector('.canvas-controls').getBoundingClientRect();
      resolve({
        view: viewport.getBoundingClientRect().toJSON(),
        camera: { x: matrix.e, y: matrix.f, scale: matrix.a },
        cards: [...viewport.querySelectorAll('spatial-window-frame')].map(el => ({
          ...el.getBoundingClientRect().toJSON(), x: el.style.left, y: el.style.top,
        })),
        controls: [controls.x, controls.y],
        panning: viewport.classList.contains('is-panning'),
      });
    }));
  })`);
  const click = (label: string) => contents.executeJavaScript(`document.querySelector(
    '.canvas-controls button[title="' + ${JSON.stringify(label)} + '"]'
  ).click()`);
  const wheel = (selector: string, x: number, y: number, deltaY: number) => contents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(
    new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y}, deltaY: ${deltaY} })
  )`);
  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.05, `${actual} ≈ ${expected}`);
  const waitForX = async (expected: number) => {
    let latest = await snapshot();
    for (let attempt = 0; attempt < 12 && Math.abs(latest.camera.x - expected) >= 0.05; attempt++) latest = await snapshot();
    near(latest.camera.x, expected);
  };

  await click('Restablecer cámara');
  const initial = await snapshot();
  assert.equal(initial.cards.length, 4);
  const x = initial.view.left + 30;
  const y = initial.view.top + 32;
  assert.equal(await wheel('.spatial-window-content', x, y, -120), true, 'La rueda del contenido no se intercepta');
  assert.equal(await wheel('.canvas-background', x, y, -120), false);
  const zoomed = await snapshot();
  assert.ok(zoomed.camera.scale > 1);
  near(zoomed.camera.x + 30 * zoomed.camera.scale, 30);
  near(zoomed.camera.y + 32 * zoomed.camera.scale, 32);
  assert.deepEqual(zoomed.controls, initial.controls);
  await click('Restablecer zoom al 100 %');
  near((await snapshot()).camera.scale, 1);
  await click('Acercar');
  near((await snapshot()).camera.scale, 1.2);
  await click('Alejar');
  near((await snapshot()).camera.scale, 1);
  await click('Restablecer cámara');
  await snapshot();

  const send = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', button: 'left' | 'middle', dx = 0, dy = 0) =>
    contents.sendInputEvent({ type, button, x: Math.round(x + dx), y: Math.round(y + dy), clickCount: 1,
      modifiers: type === 'mouseMove' ? [button === 'left' ? 'leftbuttondown' : 'middlebuttondown'] : [] });
  const waitForCapture = async () => {
    for (let attempt = 0; attempt < 24; attempt++) if ((await snapshot()).panning) return;
    console.error(await contents.executeJavaScript(`({point:[${x},${y}],hit:document.elementFromPoint(${x},${y})?.className,focus:document.activeElement?.className})`));
    assert.fail('El fondo no capturó el puntero.');
  };
  send('mouseDown', 'left');
  await waitForCapture();
  send('mouseMove', 'left', -40, 22); // cursor crosses the viewport boundary into the activity bar
  await waitForX(-40);
  send('mouseUp', 'left', -40, 22);
  const panned = await snapshot();
  near(panned.camera.x, -40);
  near(panned.camera.y, 22);
  assert.equal(panned.panning, false);

  send('mouseDown', 'middle');
  await waitForCapture();
  send('mouseMove', 'middle', 15, 11);
  await waitForX(-25);
  send('mouseUp', 'middle', 15, 11);
  const middle = await snapshot();
  near(middle.camera.x, -25);
  near(middle.camera.y, 33);

  await contents.executeJavaScript(`document.querySelector('.workspace-viewport').focus()`);
  contents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
  await snapshot();
  const cardX = Math.round(x);
  const cardY = Math.round(y);
  contents.sendInputEvent({ type: 'mouseDown', button: 'left', x: cardX, y: cardY, clickCount: 1 });
  await waitForCapture();
  contents.sendInputEvent({ type: 'mouseMove', button: 'left', x: cardX + 30, y: cardY - 12, modifiers: ['leftbuttondown'] });
  await waitForX(5);
  contents.sendInputEvent({ type: 'mouseUp', button: 'left', x: cardX + 30, y: cardY - 12, clickCount: 1 });
  contents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
  const spacePan = await snapshot();
  near(spacePan.camera.x, 5);
  near(spacePan.camera.y, 21);

  await click('Encuadrar todos los elementos');
  const fitted = await snapshot();
  assert.ok(fitted.cards.every(card => card.left >= fitted.view.left && card.top >= fitted.view.top &&
    card.right <= fitted.view.right && card.bottom <= fitted.view.bottom));
  assert.deepEqual(fitted.cards.map(({ x, y }) => [x, y]), initial.cards.map(({ x, y }) => [x, y]));
  await click('Restablecer cámara');
  assert.deepEqual((await snapshot()).camera, initial.camera);
  assert.equal(contents.getZoomFactor(), 1);
}
