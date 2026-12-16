import assert from 'node:assert/strict';
import type { WebContents } from 'electron';

const settle = (contents: WebContents) => contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');

export async function createWindows(contents: WebContents): Promise<void> {
  assert.equal(await contents.executeJavaScript('document.querySelector("button[title^=Encuadrar]").disabled'), true);
  for (let index = 0; index < 4; index++) {
    await contents.executeJavaScript(`document.querySelector('button[title="Nueva ventana"]').click()`);
    await settle(contents);
  }
  const state = await contents.executeJavaScript(`(() => {
    const frames = [...document.querySelectorAll('spatial-window-frame')];
    const view = document.querySelector('.workspace-viewport').getBoundingClientRect();
    return {
      unique: new Set(frames.map(el => el.dataset.windowId)).size,
      positions: new Set(frames.map(el => el.style.left + ':' + el.style.top)).size,
      visible: frames.every(el => { const r = el.getBoundingClientRect(); return r.left >= view.left && r.right <= view.right && r.top >= view.top && r.bottom <= view.bottom; }),
      focus: frames.at(-1) === document.activeElement && frames.at(-1).classList.contains('is-active'),
      handles: frames[0].querySelectorAll('[data-edge]').length,
    };
  })()`);
  assert.deepEqual(state, { unique: 4, positions: 4, visible: true, focus: true, handles: 8 });
}

interface FrameState {
  x: number; y: number; width: number; height: number; scale: number; camera: string;
  active: boolean; moving: boolean; order: number; input: string; presses: string; focused: boolean;
}

export async function verifyWindows(contents: WebContents): Promise<void> {
  const last = 'spatial-window-frame:last-of-type';
  const state = async (): Promise<FrameState> => {
    await settle(contents);
    return contents.executeJavaScript(`(() => {
      const frame = document.querySelector('${last}');
      const input = frame.querySelector('input');
      const { left, top, width, height, zIndex } = frame.style;
      const camera = getComputedStyle(document.querySelector('.canvas-world')).transform;
      return { x: parseFloat(left), y: parseFloat(top), width: parseFloat(width), height: parseFloat(height),
        scale: new DOMMatrix(camera).a, camera, order: +zIndex, active: frame.classList.contains('is-active'),
        moving: frame.classList.contains('is-manipulating'), input: input.value, focused: document.activeElement === input,
        presses: frame.querySelector('.demo-window-counter').textContent.trim() };
    })()`);
  };
  const button = (title: string) => contents.executeJavaScript(`document.querySelector('button[title="' + ${JSON.stringify(title)} + '"]').click()`);
  const point = async (selector: string): Promise<{ x: number; y: number }> => contents.executeJavaScript(`(() => {
    const r = document.querySelector(${JSON.stringify(`${last} ${selector}`)}).getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  const send = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', x: number, y: number) =>
    contents.sendInputEvent({ type, button: 'left', x, y, clickCount: 1, modifiers: type === 'mouseMove' ? ['leftbuttondown'] : [] });
  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.1, `${actual} ≈ ${expected}`);
  const waitForState = async (check: (value: FrameState) => boolean, label: string): Promise<FrameState> => {
    for (const end = Date.now() + 4000; Date.now() < end;) {
      const value = await state();
      if (check(value)) return value;
    }
    throw new Error(`No se verificó: ${label}`);
  };

  await contents.executeJavaScript(`document.querySelector('spatial-window-frame input').focus({preventScroll:true})`);
  await settle(contents);
  assert.equal(await contents.executeJavaScript(`document.activeElement.closest('spatial-window-frame').style.zIndex`), '4');
  await contents.executeJavaScript(`document.querySelector('${last} input').focus({preventScroll:true})`);
  await contents.insertText('nota independiente');
  await contents.executeJavaScript(`document.querySelector('${last} .demo-window-counter').click()`);
  const baseline = await state();
  assert.equal(baseline.input, 'nota independiente');
  assert.equal(baseline.presses, 'Pulsaciones: 1');
  assert.equal(baseline.focused, true);
  assert.equal(baseline.order, 4);
  const text = await contents.executeJavaScript(`(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('${last} .demo-window-eyebrow'));
    const rect = range.getBoundingClientRect();
    return { x1: Math.round(rect.left + 2), x2: Math.round(rect.right - 2), y: Math.round(rect.top + rect.height / 2) };
  })()`);
  let selectedText = '';
  for (let gesture = 0; gesture < 3 && !selectedText; gesture++) {
    send('mouseDown', text.x1, text.y);
    await settle(contents);
    send('mouseMove', text.x2, text.y);
    for (let attempt = 0; attempt < 12 && !selectedText; attempt++) {
      await settle(contents);
      selectedText = await contents.executeJavaScript('getSelection().toString()');
    }
    send('mouseUp', text.x2, text.y);
    await settle(contents);
    selectedText ||= await contents.executeJavaScript('getSelection().toString()');
  }
  const selected = await state();
  assert.deepEqual([selected.x, selected.y, selected.camera], [baseline.x, baseline.y, baseline.camera]);
  assert.ok(selectedText.length > 0, 'El texto del contenido debe poder seleccionarse');
  const inside = await point('.demo-window-eyebrow');
  contents.sendInputEvent({ type: 'mouseWheel', x: inside.x, y: inside.y, deltaX: 0, deltaY: -100 });
  let scrollTop = 0;
  for (let attempt = 0; attempt < 20 && scrollTop === 0; attempt++) {
    await settle(contents);
    scrollTop = await contents.executeJavaScript(`document.querySelector('${last} .spatial-window-content').scrollTop`);
  }
  assert.ok(scrollTop > 0, 'La rueda debe desplazar el contenido de la ventana');
  assert.equal((await state()).camera, baseline.camera);
  await contents.executeJavaScript(`document.querySelector('${last} .spatial-window-content').scrollTop = 0`);

  for (const label of ['Acercar', 'Alejar']) {
    await button('Restablecer zoom al 100 %');
    await button(label);
    const before = await state();
    const grip = await point('.spatial-window-grip');
    send('mouseDown', grip.x, grip.y);
    assert.equal((await waitForState(value => value.moving, 'captura de movimiento')).moving, true);
    let cameraLocked = false;
    for (let attempt = 0; attempt < 10 && !cameraLocked; attempt++) {
      await state();
      cameraLocked = await contents.executeJavaScript(`document.querySelector('.canvas-camera-actions').disabled`);
    }
    assert.equal(cameraLocked, true);
    await button('Restablecer cámara');
    send('mouseMove', grip.x - 42, grip.y + 18);
    const during = await waitForState(value => Math.abs(value.x - (before.x - 42 / before.scale)) < 0.1, 'movimiento a escala');
    near(during.x, before.x - 42 / before.scale);
    near(during.y, before.y + 18 / before.scale);
    send('mouseUp', grip.x - 42, grip.y + 18);
    const moved = await waitForState(value => !value.moving, 'fin de movimiento');
    assert.equal(moved.camera, before.camera);
    assert.equal(moved.moving, false);
    assert.equal(moved.width, before.width);

    const handle = await point('[data-edge=se]');
    send('mouseDown', handle.x, handle.y);
    assert.equal((await waitForState(value => value.moving, 'captura de resize')).moving, true);
    send('mouseMove', handle.x + 30, handle.y + 24);
    const resizing = await waitForState(value => Math.abs(value.width - (moved.width + 30 / moved.scale)) < 0.1, 'resize a escala');
    near(resizing.width, moved.width + 30 / moved.scale);
    near(resizing.height, moved.height + 24 / moved.scale);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    const cancelled = await waitForState(value => !value.moving, 'cancelación de resize');
    assert.equal(cancelled.moving, false);
    send('mouseMove', handle.x + 65, handle.y + 60);
    send('mouseUp', handle.x + 65, handle.y + 60);
    const after = await state();
    assert.equal(after.width, cancelled.width);
    assert.equal(after.height, cancelled.height);
    assert.equal(after.camera, before.camera);
    assert.equal(after.input, baseline.input);
    assert.equal(after.presses, baseline.presses);
  }

  await contents.executeJavaScript(`(() => {
    const view = document.querySelector('.workspace-viewport');
    view.focus();
    for (let i = 0; i < Math.ceil(innerWidth / 16); i++) {
      view.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    }
  })()`);
  assert.equal((await state()).input, baseline.input);
  assert.equal(await contents.executeJavaScript(`document.querySelector('${last}').getBoundingClientRect().right < document.querySelector('.workspace-viewport').getBoundingClientRect().left`), true);
  await button('Encuadrar todos los elementos');
  await settle(contents);
  assert.equal(await contents.executeJavaScript(`(() => {
    const view = document.querySelector('.workspace-viewport').getBoundingClientRect();
    return [...document.querySelectorAll('spatial-window-frame')].every(el => {
      const r = el.getBoundingClientRect(); return r.left >= view.left && r.top >= view.top && r.right <= view.right && r.bottom <= view.bottom;
    });
  })()`), true);

  const grip = await point('.spatial-window-grip');
  send('mouseDown', grip.x, grip.y);
  assert.equal((await state()).moving, true);
  await contents.executeJavaScript(`document.querySelector('${last} .spatial-window-close').click()`);
  send('mouseUp', grip.x, grip.y);
  await settle(contents);
  assert.deepEqual(await contents.executeJavaScript(`({
    count: document.querySelectorAll('spatial-window-frame').length,
    unlocked: !document.querySelector('.canvas-camera-actions').disabled,
    focus: document.activeElement.matches('spatial-window-frame.is-active'),
  })`), { count: 3, unlocked: true, focus: true });
}
