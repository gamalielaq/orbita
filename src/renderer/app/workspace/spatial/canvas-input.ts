import { clientToScreen, panCamera, wheelPixels, zoomAt, type Camera, type ZoomLimits } from './camera.js';

interface CameraAccess {
  read(): Camera;
  write(camera: Camera): void;
  locked?(): boolean;
  readonly limits: ZoomLimits;
}

export function bindCanvasInput(viewport: HTMLElement, background: HTMLElement, camera: CameraAccess): () => void {
  const abort = new AbortController();
  const options = { signal: abort.signal };
  const view = viewport.ownerDocument.defaultView;
  let space = false;
  let drag: { id: number; buttons: number; x: number; y: number } | undefined;

  const setSpace = (active: boolean) => {
    space = active;
    viewport.classList.toggle('is-space-pan', active);
  };
  const endDrag = () => {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    viewport.classList.remove('is-panning');
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  };
  const cancel = () => { setSpace(false); endDrag(); };
  const finishPointer = (event: PointerEvent) => { if (event.pointerId === drag?.id) endDrag(); };

  viewport.addEventListener('pointerdown', (event) => {
    const optedIn = event.target !== background && space && event.button === 0 && event.target instanceof Element &&
      event.target.closest('[data-canvas-pan-surface]') !== null;
    if (event.defaultPrevented || drag || camera.locked?.() || (event.target !== background && !optedIn) || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, buttons: event.button === 1 ? 4 : 1, x: event.clientX, y: event.clientY };
    viewport.classList.add('is-panning');
  }, options);
  viewport.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!(event.buttons & drag.buttons)) { endDrag(); return; }
    const delta = { x: event.clientX - drag.x, y: event.clientY - drag.y };
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (delta.x || delta.y) camera.write(panCamera(camera.read(), delta));
  }, options);
  viewport.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.id && !(event.buttons & drag.buttons)) {
      const delta = { x: event.clientX - drag.x, y: event.clientY - drag.y };
      if (delta.x || delta.y) camera.write(panCamera(camera.read(), delta));
      endDrag();
    }
  }, options);
  viewport.addEventListener('pointercancel', finishPointer, options);
  viewport.addEventListener('lostpointercapture', finishPointer, options);

  viewport.addEventListener('wheel', (event) => {
    if (event.target !== background) return;
    const { deltaMode, deltaY, clientX, clientY } = event;
    if (!deltaY) return;
    event.preventDefault();
    if (camera.locked?.()) return;
    const rect = viewport.getBoundingClientRect();
    const anchor = clientToScreen({ x: clientX, y: clientY }, { x: rect.left, y: rect.top });
    const current = camera.read();
    camera.write(zoomAt(current, anchor, current.scale * Math.exp(-wheelPixels(deltaY, deltaMode, rect.height) * 0.002), camera.limits));
  }, { ...options, passive: false });

  viewport.addEventListener('keydown', (event) => {
    if (event.target !== viewport || camera.locked?.()) return;
    if (event.code === 'Escape') { cancel(); return; }
    if (event.code === 'Space') { event.preventDefault(); setSpace(true); return; }
    // Keyboard navigation is scoped to the viewport itself, not its descendants.
    const step = space ? 96 : 32;
    let x = 0, y = 0;
    switch (event.key) {
      case 'ArrowLeft': x = step; break;
      case 'ArrowRight': x = -step; break;
      case 'ArrowUp': y = step; break;
      case 'ArrowDown': y = -step; break;
      default: return;
    }
    event.preventDefault();
    camera.write(panCamera(camera.read(), { x, y }));
  }, options);
  viewport.addEventListener('keyup', (event) => { if (event.target === viewport && event.code === 'Space') setSpace(false); }, options);
  viewport.addEventListener('blur', cancel, options);
  view?.addEventListener('blur', cancel, options);

  return () => { abort.abort(); cancel(); };
}
