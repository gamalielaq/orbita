import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { FIT_MARGIN, INITIAL_CAMERA, ZOOM_LIMITS, clientToScreen, fitCamera, screenToWorld, zoomAt, type Camera, type ScreenPoint, type WorldPoint, type WorldRect } from '../spatial/camera';
import { bindCanvasInput } from '../spatial/canvas-input';

export interface WorldInteraction {
  toWorld(client: ScreenPoint): WorldPoint;
  release(): void;
}

@Component({
  selector: 'workspace-viewport',
  standalone: true,
  templateUrl: './workspace-viewport.html',
})
export class WorkspaceViewport {
  readonly worldBounds = input<readonly WorldRect[]>([]);
  readonly outsideResize = input<(point: ScreenPoint, camera: Camera, start?: PointerEvent) => string | undefined>();
  readonly fitMargin = input(FIT_MARGIN);
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly background = viewChild.required<ElementRef<HTMLElement>>('background');
  private current: Camera = INITIAL_CAMERA;
  private frame: number | null = null;
  private readonly visible = signal<Camera>(INITIAL_CAMERA);
  readonly camera = this.visible.asReadonly();
  protected readonly windowGesture = signal(false);

  protected readonly transform = computed(() => {
    const { x, y, scale } = this.visible();
    return `translate(${x}px, ${y}px) scale(${scale})`;
  });
  protected readonly percentage = computed(() => Math.round(this.visible().scale * 100));
  protected readonly canZoomIn = computed(() => this.visible().scale < ZOOM_LIMITS.max);
  protected readonly canZoomOut = computed(() => this.visible().scale > ZOOM_LIMITS.min);
  protected readonly grid = computed(() => {
    const { x, y, scale } = this.visible();
    let step = 24 * scale;
    while (step < 12) step *= 2;
    const offset = (value: number) => ((value % step) + step) % step - 1;
    return { step: `${step}px`, x: `${offset(x)}px`, y: `${offset(y)}px` };
  });

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const viewport = this.viewport().nativeElement;
      const background = this.background().nativeElement;
      const listeners = new AbortController();
      const outside = (event: PointerEvent, start: boolean) => {
        if (event.target !== background || this.windowGesture() || viewport.classList.contains('is-panning') ||
            viewport.classList.contains('is-space-pan') || (start ? event.button !== 0 : !!event.buttons)) return;
        const { left: x, top: y } = viewport.getBoundingClientRect();
        return this.outsideResize()?.(clientToScreen({ x: event.clientX, y: event.clientY }, { x, y }), this.visible(), start ? event : undefined);
      };
      viewport.addEventListener('pointerdown', event => { outside(event, true); }, { capture: true, signal: listeners.signal });
      viewport.addEventListener('pointermove', event => { background.style.cursor = outside(event, false) ?? ''; }, { signal: listeners.signal });
      viewport.addEventListener('pointerleave', () => { background.style.cursor = ''; }, { signal: listeners.signal });
      const unbind = bindCanvasInput(this.viewport().nativeElement, this.background().nativeElement, {
        read: () => this.current,
        write: (camera) => this.update(camera),
        locked: () => this.windowGesture(),
        limits: ZOOM_LIMITS,
      });
      destroy.onDestroy(() => {
        listeners.abort();
        unbind();
        if (this.frame !== null) cancelAnimationFrame(this.frame);
      });
    });
  }

  private update(camera: Camera): void {
    if (this.windowGesture() || camera === this.current) return;
    this.current = camera;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      this.visible.set(this.current);
    });
  }

  focus(): void { this.viewport().nativeElement.focus({ preventScroll: true }); }
  resetViewport(): void { this.resetCamera(); }
  snapshotCamera(): Camera { return this.current; }

  restoreCamera(camera: Camera): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.current = camera;
    this.visible.set(camera);
  }

  visibleWorld(): WorldRect {
    const { clientWidth, clientHeight } = this.viewport().nativeElement;
    const camera = this.current;
    return { ...screenToWorld({ x: 0, y: 0 }, camera), width: clientWidth / camera.scale, height: clientHeight / camera.scale };
  }

  beginWorldInteraction(): WorldInteraction | null {
    const element = this.viewport().nativeElement;
    if (this.windowGesture() || element.classList.contains('is-panning')) return null;
    // Keep the camera that the user saw when they grabbed the frame.
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    const camera = this.current = this.visible();
    const { left: x, top: y } = element.getBoundingClientRect();
    this.windowGesture.set(true);
    let released = false;
    return {
      toWorld: (client) => screenToWorld(clientToScreen(client, { x, y }), camera),
      release: () => { if (!released) { released = true; this.windowGesture.set(false); } },
    };
  }

  protected zoomBy(factor: number): void { this.setZoom(this.current.scale * factor); }

  protected setZoom(scale: number): void {
    const { clientWidth, clientHeight } = this.viewport().nativeElement;
    this.update(zoomAt(this.current, { x: clientWidth / 2, y: clientHeight / 2 }, scale, ZOOM_LIMITS));
  }

  protected resetCamera(): void { this.update(INITIAL_CAMERA); }

  protected fit(): void {
    const { clientWidth, clientHeight } = this.viewport().nativeElement;
    const camera = fitCamera(this.worldBounds(), { width: clientWidth, height: clientHeight }, this.fitMargin(), ZOOM_LIMITS);
    if (camera) this.update(camera);
  }
}
