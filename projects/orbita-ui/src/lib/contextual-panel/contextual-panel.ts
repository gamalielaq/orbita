import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, TemplateRef, afterRenderEffect, inject, input, model, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { IconButton } from '../icon-button/icon-button';

export type PanelMode = 'hidden' | 'floating' | 'docked';
export interface PanelHeaderContext {
  readonly label: string;
  readonly mode: PanelMode;
  readonly close: () => void;
  readonly toggleDock: () => void;
}

/** Non-modal presentation only. The consumer owns layout reservation and business state. */
@Component({
  selector: 'oui-contextual-panel',
  standalone: true,
  imports: [NgTemplateOutlet, IconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contextual-panel.html',
  styleUrl: './contextual-panel.css',
  host: {
    '[attr.data-mode]': 'mode()',
    '[style.--_oui-panel-width.px]': 'explicitWidth()',
    '[class.oui-resizing]': 'resizing()',
  },
})
export class ContextualPanel {
  readonly label = input.required<string>();
  readonly mode = model<PanelMode>('hidden');
  /** Undefined uses --oui-panel-width. Resizing sets a concrete width and emits widthChange. */
  readonly width = model<number | undefined>(undefined);
  readonly minWidth = input(200);
  readonly maxWidth = input(640);
  readonly boundary = input<HTMLElement | null>(null);
  readonly autoFocus = input(true);
  readonly closeLabel = input('Close panel');
  readonly dockLabel = input('Dock panel');
  readonly undockLabel = input('Undock panel');
  readonly resizeLabel = input('Resize panel');
  readonly headerTemplate = input<TemplateRef<PanelHeaderContext> | null>(null);
  protected readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  protected readonly resizing = signal(false);
  protected readonly measuredWidth = signal(320);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private previousMode: PanelMode = 'hidden';
  private opener: HTMLElement | null = null;
  private cancelResize?: () => void;
  private readonly available = signal(Number.POSITIVE_INFINITY);
  protected readonly closeAction = () => this.close();
  protected readonly dockAction = () => this.toggleDock();

  constructor() {
    afterRenderEffect(onCleanup => {
      const mode = this.mode();
      const boundary = this.boundary();
      this.width(); this.minWidth(); this.maxWidth();
      const surface = this.surface().nativeElement;
      const document = this.host.ownerDocument;
      const focused = document.activeElement;
      const retained = focused instanceof HTMLElement && surface.contains(focused) ? focused : null;
      const opening = this.previousMode === 'hidden' && mode !== 'hidden';
      if (opening) this.opener = focused instanceof HTMLElement ? focused : null;
      if (this.previousMode !== mode) this.cancelResize?.();
      if (mode !== 'floating' && surface.matches(':popover-open')) surface.hidePopover();
      if (mode === 'floating') {
        this.host.style.removeProperty('display');
        surface.hidden = false;
        if (typeof surface.showPopover !== 'function') {
          throw new Error('Orbita UI floating panels require the browser Popover API.');
        }
        surface.setAttribute('popover', 'manual');
        if (!surface.matches(':popover-open')) surface.showPopover();
      } else {
        this.available.set(Number.POSITIVE_INFINITY);
        surface.removeAttribute('popover');
        surface.style.removeProperty('left'); surface.style.removeProperty('top');
        surface.style.removeProperty('max-inline-size'); surface.style.removeProperty('max-block-size');
        surface.hidden = mode === 'hidden';
        if (mode === 'hidden') this.host.style.display = 'none';
        else this.host.style.removeProperty('display');
      }
      if (mode === 'hidden' && retained && this.opener?.isConnected && !this.opener.closest('[inert]')) {
        this.opener.focus({ preventScroll: true });
      } else if (retained && mode !== 'hidden') {
        // hidePopover may restore the opener. Preserve the SAME focused projected node instead.
        retained.focus({ preventScroll: true });
      } else if (opening && this.autoFocus()) surface.focus({ preventScroll: true });
      else if (focused instanceof HTMLElement && focused.isConnected && document.activeElement !== focused) {
        focused.focus({ preventScroll: true });
      }
      this.previousMode = mode;

      let frame = 0;
      const measure = () => {
        frame = 0;
        if (mode === 'floating') this.positionFloating();
        this.measuredWidth.set(Math.round(surface.getBoundingClientRect().width));
      };
      const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
      if (mode !== 'hidden') measure();
      const observer = new ResizeObserver(schedule);
      if (mode !== 'hidden') observer.observe(surface);
      if (boundary && mode === 'floating') observer.observe(boundary);
      document.defaultView?.addEventListener('resize', schedule);
      document.addEventListener('scroll', schedule, true);
      const themeObserver = new MutationObserver(schedule);
      if (mode !== 'hidden') for (let ancestor: HTMLElement | null = this.host; ancestor; ancestor = ancestor.parentElement) {
        themeObserver.observe(ancestor, { attributes: true, attributeFilter: ['class', 'style', 'dir'] });
      }
      onCleanup(() => {
        observer.disconnect(); themeObserver.disconnect(); cancelAnimationFrame(frame);
        document.defaultView?.removeEventListener('resize', schedule);
        document.removeEventListener('scroll', schedule, true);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.cancelResize?.();
      const surface = this.surface().nativeElement;
      if (surface.matches(':popover-open')) surface.hidePopover();
    });
  }

  open(mode: Exclude<PanelMode, 'hidden'> = 'floating'): void { this.mode.set(mode); }
  close(): void { this.mode.set('hidden'); }
  toggleDock(): void { if (this.mode() !== 'hidden') this.mode.set(this.mode() === 'docked' ? 'floating' : 'docked'); }

  protected explicitWidth(): number | null {
    const value = this.width();
    return value !== undefined && Number.isFinite(value) ? this.clamp(value) : null;
  }
  protected minimum(): number { return Math.min(this.validMinimum(), this.available()); }
  protected maximum(): number {
    const value = this.maxWidth();
    return Math.min(Math.max(this.validMinimum(), Number.isFinite(value) ? value : 640), this.available());
  }
  private validMinimum(): number { return Number.isFinite(this.minWidth()) ? Math.max(0, this.minWidth()) : 200; }
  private clamp(value: number): number { return Math.max(this.minimum(), Math.min(this.maximum(), value)); }

  private positionFloating(): void {
    const surface = this.surface().nativeElement;
    const document = this.host.ownerDocument;
    const viewport = document.documentElement;
    const boundary = this.boundary()?.getBoundingClientRect();
    const configuredGap = Number.parseFloat(getComputedStyle(surface).getPropertyValue('--oui-panel-gap'));
    const gap = Number.isFinite(configuredGap) ? Math.max(0, configuredGap) : 16;
    const left = Math.max(0, boundary?.left ?? 0) + gap;
    const top = Math.max(0, boundary?.top ?? 0) + gap;
    const right = Math.min(viewport.clientWidth, boundary?.right ?? viewport.clientWidth) - gap;
    const bottom = Math.min(viewport.clientHeight, boundary?.bottom ?? viewport.clientHeight) - gap;
    this.available.set(Math.max(0, right - left));
    surface.style.maxInlineSize = `${this.available()}px`;
    surface.style.maxBlockSize = `min(var(--oui-panel-max-height, 480px), ${Math.max(0, bottom - top)}px)`;
    surface.style.left = `${getComputedStyle(surface).direction === 'rtl' ? Math.max(left, right - surface.getBoundingClientRect().width) : left}px`;
    surface.style.top = `${top}px`;
  }

  protected escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation();
    if (this.cancelResize) this.cancelResize();
    else this.close();
  }

  protected resizeKey(event: KeyboardEvent): void {
    const direction = getComputedStyle(this.host).direction === 'rtl' ? -1 : 1;
    const step = event.shiftKey ? 32 : 8;
    const requested = this.width();
    const current = requested !== undefined && Number.isFinite(requested) ? this.clamp(requested) : this.measuredWidth();
    let next: number;
    if (event.key === 'Home') next = this.minimum();
    else if (event.key === 'End') next = this.maximum();
    else if (event.key === 'ArrowRight') next = current + step * direction;
    else if (event.key === 'ArrowLeft') next = current - step * direction;
    else return;
    event.preventDefault(); event.stopPropagation(); this.width.set(this.clamp(next));
  }

  protected startResize(event: PointerEvent): void {
    if (event.button !== 0 || this.cancelResize) return;
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    const original = this.width();
    const width = this.surface().nativeElement.getBoundingClientRect().width;
    const start = event.clientX;
    const direction = getComputedStyle(this.host).direction === 'rtl' ? -1 : 1;
    try { handle.setPointerCapture(event.pointerId); } catch { return; }
    event.preventDefault(); handle.focus({ preventScroll: true }); this.resizing.set(true);
    const abort = new AbortController();
    const finish = (commit: boolean) => {
      abort.abort(); this.cancelResize = undefined; this.resizing.set(false);
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      if (!commit) this.width.set(original);
    };
    this.cancelResize = () => finish(false);
    handle.addEventListener('pointermove', next => {
      if (next.pointerId === event.pointerId) this.width.set(this.clamp(width + (next.clientX - start) * direction));
    }, { signal: abort.signal });
    handle.addEventListener('pointerup', next => { if (next.pointerId === event.pointerId) finish(true); }, { signal: abort.signal });
    handle.addEventListener('pointercancel', () => finish(false), { signal: abort.signal });
    handle.addEventListener('lostpointercapture', () => finish(false), { signal: abort.signal });
  }
}
