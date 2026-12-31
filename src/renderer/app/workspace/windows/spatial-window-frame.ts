import { Component, DestroyRef, ElementRef, inject, input, output } from '@angular/core';
import { worldToScreen, type Camera, type ScreenPoint, type Size, type WorldRect } from '../spatial/camera';
import type { WorldInteraction } from '../viewport/workspace-viewport';
import { outsideResizeEdge, resizeWindow, type ResizeEdge } from './window-geometry';
import type { SpatialWindow } from './window-manager';

@Component({
  selector: 'spatial-window-frame',
  standalone: true,
  template: `
    <header class="spatial-window-header">
      <h2 class="spatial-window-grip" [id]="model().id + '-title'" (pointerdown)="start($event, 'move')">
        @if (presentation(); as style) { <span class="material-symbols-outlined window-leading-icon" aria-hidden="true">{{ style.icon }}</span> }
        <span class="window-title-label">{{ displayTitle() ?? model().title }}</span>
        @if (presentation()?.label; as label) { <span class="window-label">{{ label }}</span> }
      </h2>
      <div class="spatial-window-actions">
        <ng-content select="[window-header-actions]" />
        <ng-content select="[window-header-git]" />
        @if (presentation()?.status; as status) { <button type="button" class="window-header-status" [class.is-running]="presentation()?.running" (click)="focusContent.emit()">{{ status }}</button> }
        <button type="button" class="spatial-window-close" [attr.aria-label]="closeLabel() ?? 'Cerrar ' + (displayTitle() ?? model().title)" title="Cerrar" (click)="closed.emit()">@if (presentation()) { <span class="material-symbols-outlined" aria-hidden="true">close</span> } @else { × }</button>
      </div>
    </header>
    @if (gitSwitching()) { <div class="window-git-progress" aria-hidden="true"></div> }
    <div class="spatial-window-content"><ng-content /></div>
    @for (edge of edges; track edge) {
      <div class="spatial-window-resize" [attr.data-edge]="edge" aria-hidden="true" (pointerdown)="start($event, edge)"></div>
    }
  `,
  host: {
    role: 'region', tabindex: '-1',
    '[attr.aria-labelledby]': 'model().id + "-title"',
    '[attr.data-window-id]': 'model().id',
    '[class.is-active]': 'active()',
    '[class.terminal-frame]': '!!presentation()',
    '[class.has-terminal-panes]': 'paneLayout()',
    '[style.left.px]': 'model().x', '[style.top.px]': 'model().y',
    '[style.width.px]': 'model().width', '[style.height.px]': 'model().height',
    '[style.z-index]': 'model().order',
    '(pointerdown)': 'activated.emit()', '(focusin)': 'activated.emit()',
  },
})
export class SpatialWindowFrame {
  readonly model = input.required<SpatialWindow>();
  readonly displayTitle = input<string>();
  readonly closeLabel = input<string>();
  readonly active = input.required<boolean>();
  readonly presentation = input<{ icon: string; label?: string; status?: string; running?: boolean }>();
  readonly gitSwitching = input(false);
  readonly paneLayout = input(false);
  readonly minSize = input.required<Size>();
  readonly begin = input.required<() => WorldInteraction | null>();
  readonly activated = output<void>();
  readonly focusContent = output<void>();
  readonly closed = output<void>();
  readonly geometryChange = output<WorldRect>();
  protected readonly edges: readonly ResizeEdge[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private disposeGesture?: () => void;

  constructor() { inject(DestroyRef).onDestroy(() => this.disposeGesture?.()); }

  focusFrame(): void { this.element.focus({ preventScroll: true }); }
  startMove(event: PointerEvent): void { this.start(event, 'move'); }

  containsFocus(): boolean { return this.element.contains(this.element.ownerDocument.activeElement); }

  outsideResizeAt(point: ScreenPoint, camera: Camera): ResizeEdge | undefined {
    const model = this.model();
    const origin = worldToScreen(model, camera);
    return outsideResizeEdge({ ...origin, width: model.width * camera.scale, height: model.height * camera.scale }, point);
  }

  startOutsideResize(event: PointerEvent, edge: ResizeEdge): void {
    this.start(event, edge);
    if (event.defaultPrevented) this.activated.emit();
  }

  protected start(event: PointerEvent, mode: ResizeEdge | 'move'): void {
    if (event.button !== 0 || this.disposeGesture) return;
    const interaction = this.begin()();
    if (!interaction) return;
    const host = this.element;
    const pointer = event.pointerId;
    try { host.setPointerCapture(pointer); }
    catch (error: unknown) {
      interaction.release();
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      throw error;
    }
    event.preventDefault();
    if (!this.containsFocus()) this.focusFrame();
    const origin = interaction.toWorld({ x: event.clientX, y: event.clientY });
    const { x, y, width, height } = this.model();
    const initial = { x, y, width, height };
    const min = this.minSize();
    const abort = new AbortController();
    const options = { signal: abort.signal };
    let pending: WorldRect | undefined;
    let frame: number | null = null;

    const flush = () => {
      frame = null;
      if (pending) { this.geometryChange.emit(pending); pending = undefined; }
    };
    const update = (next: PointerEvent) => {
      const world = interaction.toWorld({ x: next.clientX, y: next.clientY });
      const delta = { x: world.x - origin.x, y: world.y - origin.y };
      pending = mode === 'move' ? { ...initial, x: x + delta.x, y: y + delta.y }
        : resizeWindow(initial, mode, delta, min);
      frame ??= requestAnimationFrame(flush);
    };
    const finish = (commit: boolean) => {
      abort.abort();
      this.disposeGesture = undefined;
      if (frame !== null) cancelAnimationFrame(frame);
      if (commit) flush();
      interaction.release();
      if (host.hasPointerCapture(pointer)) host.releasePointerCapture(pointer);
      host.classList.remove('is-manipulating');
    };

    this.disposeGesture = () => finish(false);
    host.classList.add('is-manipulating');
    host.addEventListener('pointermove', next => {
      if (next.pointerId !== pointer) return;
      if (next.buttons & 1) update(next);
      else finish(true);
    }, options);
    host.addEventListener('pointerup', next => {
      if (next.pointerId !== pointer) return;
      update(next);
      finish(true);
    }, options);
    const cancelPointer = (next: PointerEvent) => { if (next.pointerId === pointer) finish(true); };
    host.addEventListener('pointercancel', cancelPointer, options);
    host.addEventListener('lostpointercapture', cancelPointer, options);
    host.addEventListener('keydown', next => { if (next.key === 'Escape') finish(true); }, { ...options, capture: true });
    host.addEventListener('focusout', next => { if (!(next.relatedTarget instanceof Node) || !host.contains(next.relatedTarget)) finish(true); }, options);
    host.ownerDocument.defaultView?.addEventListener('blur', () => finish(true), options);
  }
}
