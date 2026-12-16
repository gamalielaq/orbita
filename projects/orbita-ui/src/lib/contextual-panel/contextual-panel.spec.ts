import { Component, OnDestroy, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ContextualPanel, IconButton, type PanelMode } from '../../public-api';

let destroyed = 0;
@Component({ selector: 'stateful-content', template: '<input aria-label="Draft"><button (click)="count.set(count()+1)">{{count()}}</button>' })
class StatefulContent implements OnDestroy {
  readonly count = signal(0);
  ngOnDestroy(): void { destroyed++; }
}
@Component({ imports: [ContextualPanel, IconButton, StatefulContent], template: `
  <button id="opener" (click)="mode.set('floating')">Open</button>
  <button id="outside">Outside</button>
  <div #bounds id="bounds"><oui-contextual-panel label="Inspector" [(mode)]="mode" [(width)]="width" [boundary]="bounds">
    <stateful-content />
    <button ouiPanelActions ouiIconButton label="Refresh" [disabled]="disabled()">↻</button>
    <span ouiPanelFooter>Footer</span>
  </oui-contextual-panel></div>` })
class Host {
  readonly mode = signal<PanelMode>('hidden');
  readonly width = signal<number | undefined>(undefined);
  readonly disabled = signal(false);
}

describe('ContextualPanel public API (DOM simulation, not native popover coverage)', () => {
  let fixture: ComponentFixture<Host>;
  let shown: WeakSet<HTMLElement>;
  let openers: WeakMap<HTMLElement, HTMLElement>;
  const originalMatches = HTMLElement.prototype.matches;
  const show = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
  const hide = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover');
  const capture = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'setPointerCapture');
  const hasCapture = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hasPointerCapture');
  const release = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'releasePointerCapture');

  beforeEach(async () => {
    destroyed = 0; shown = new WeakSet(); openers = new WeakMap();
    vi.stubGlobal('ResizeObserver', class { observe(): void {} unobserve(): void {} disconnect(): void {} });
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1280 });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 900 });
    vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
      return selector === ':popover-open' ? shown.has(this) : originalMatches.call(this, selector);
    });
    Object.defineProperties(HTMLElement.prototype, {
      showPopover: { configurable: true, value: function (this: HTMLElement) { shown.add(this); if (document.activeElement instanceof HTMLElement) openers.set(this, document.activeElement); } },
      hidePopover: { configurable: true, value: function (this: HTMLElement) { shown.delete(this); openers.get(this)?.focus(); } },
      setPointerCapture: { configurable: true, value: () => {} },
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: { configurable: true, value: () => {} },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.id === 'bounds') return new DOMRect(0, 0, 1000, 800);
      const width = Number.parseFloat(this.closest<HTMLElement>('oui-contextual-panel')?.style.getPropertyValue('--_oui-panel-width') ?? '') || 320;
      return new DOMRect(0, 0, width, 200);
    });
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    await settle();
  });
  afterEach(() => { fixture.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  afterAll(() => {
    for (const [name, descriptor] of Object.entries({ showPopover: show, hidePopover: hide, setPointerCapture: capture, hasPointerCapture: hasCapture, releasePointerCapture: release })) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  });
  async function settle(): Promise<void> { fixture.detectChanges(); await fixture.whenStable(); }
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const surface = (): HTMLElement => root().querySelector('section')!;
  async function open(): Promise<void> { root().querySelector<HTMLButtonElement>('#opener')!.focus(); root().querySelector<HTMLButtonElement>('#opener')!.click(); await settle(); }
  const key = (element: HTMLElement, value: string, shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true }); element.dispatchEvent(event); return event;
  };

  it('starts hidden but instantiates projected content exactly once', () => {
    expect(surface().hidden).toBe(true); expect(root().querySelector('stateful-content')).not.toBeNull(); expect(destroyed).toBe(0);
  });
  it('opens a named non-modal region and focuses it without a focus trap', async () => {
    await open(); expect(shown.has(surface())).toBe(true); expect(surface().getAttribute('role')).toBe('region');
    expect(surface().getAttribute('aria-label')).toBe('Inspector'); expect(document.activeElement).toBe(surface()); expect(surface().hasAttribute('aria-modal')).toBe(false);
  });
  it('preserves node identity, input selection, component state and focus through all modes', async () => {
    await open(); const content = root().querySelector('stateful-content')!; const input = content.querySelector('input')!;
    content.querySelector('button')!.click(); input.value = 'unsaved draft'; input.focus(); input.setSelectionRange(2, 7);
    fixture.componentInstance.mode.set('docked'); await settle();
    expect(document.activeElement).toBe(input); expect(input.selectionStart).toBe(2);
    fixture.componentInstance.mode.set('floating'); await settle();
    expect(document.activeElement).toBe(input); expect(input.selectionEnd).toBe(7);
    fixture.componentInstance.mode.set('hidden'); await settle(); fixture.componentInstance.mode.set('docked'); await settle();
    expect(root().querySelector('stateful-content')).toBe(content); expect(input.value).toBe('unsaved draft'); expect(content.querySelector('button')!.textContent).toBe('1'); expect(destroyed).toBe(0);
  });
  it('restores the trigger on close, but does not steal focus from outside', async () => {
    await open(); key(surface(), 'Escape'); await settle(); expect(fixture.componentInstance.mode()).toBe('hidden'); expect(document.activeElement?.id).toBe('opener');
    await open(); const outside = root().querySelector<HTMLButtonElement>('#outside')!; outside.focus(); fixture.componentInstance.mode.set('hidden'); await settle(); expect(document.activeElement).toBe(outside);
  });
  it('does not handle Escape outside the panel or already consumed by projected content', async () => {
    await open(); key(root().querySelector<HTMLElement>('#outside')!, 'Escape'); expect(fixture.componentInstance.mode()).toBe('floating');
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); event.preventDefault(); surface().dispatchEvent(event); expect(fixture.componentInstance.mode()).toBe('floating');
  });
  it('default actions toggle docking and close via model outputs', async () => {
    await open(); root().querySelector<HTMLButtonElement>('button[aria-label="Dock panel"]')!.click(); await settle(); expect(fixture.componentInstance.mode()).toBe('docked');
    root().querySelector<HTMLButtonElement>('button[aria-label="Undock panel"]')!.click(); await settle(); expect(fixture.componentInstance.mode()).toBe('floating');
    root().querySelector<HTMLButtonElement>('button[aria-label="Close panel"]')!.click(); await settle(); expect(fixture.componentInstance.mode()).toBe('hidden');
  });
  it('keyboard resize is bounded and exposes separator semantics', async () => {
    await open(); const handle = root().querySelector<HTMLElement>('[role="separator"]')!;
    key(handle, 'ArrowRight'); await settle(); expect(fixture.componentInstance.width()).toBe(328);
    key(handle, 'ArrowRight', true); await settle(); expect(fixture.componentInstance.width()).toBe(360);
    key(handle, 'End'); await settle(); expect(fixture.componentInstance.width()).toBe(640);
    key(handle, 'Home'); await settle(); expect(fixture.componentInstance.width()).toBe(200);
    expect(handle.getAttribute('aria-orientation')).toBe('vertical'); expect(handle.getAttribute('aria-valuemin')).toBe('200');
  });
  it('accumulates key repeats without waiting for a layout frame', async () => {
    await open(); const handle = root().querySelector<HTMLElement>('[role="separator"]')!;
    key(handle, 'ArrowRight'); key(handle, 'ArrowRight'); await settle();
    expect(fixture.componentInstance.width()).toBe(336);
  });
  it('supports RTL keyboard resize', async () => {
    await open(); root().querySelector<HTMLElement>('oui-contextual-panel')!.style.direction = 'rtl';
    key(root().querySelector<HTMLElement>('[role="separator"]')!, 'ArrowLeft'); await settle(); expect(fixture.componentInstance.width()).toBe(328);
  });
  it('pointer resize emits width and Escape cancels without closing', async () => {
    await open(); const handle = root().querySelector<HTMLElement>('[role="separator"]')!;
    handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 4, button: 0, clientX: 100, bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointermove', { pointerId: 4, clientX: 145, bubbles: true })); await settle(); expect(fixture.componentInstance.width()).toBe(365);
    key(handle, 'Escape'); await settle(); expect(fixture.componentInstance.width()).toBeUndefined(); expect(fixture.componentInstance.mode()).toBe('floating');
  });
  it('cancels an interrupted pointer gesture', async () => {
    await open(); const handle = root().querySelector<HTMLElement>('[role="separator"]')!;
    handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, button: 0, clientX: 100, bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: 300, bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 5, bubbles: true })); await settle(); expect(fixture.componentInstance.width()).toBeUndefined();
  });
  it('keeps native button semantics, accessible naming and disabled state', async () => {
    const button = root().querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
    expect(button.type).toBe('button'); expect(button.getAttribute('aria-label')).toBe('Refresh');
    fixture.componentInstance.disabled.set(true); await settle(); expect(button.disabled).toBe(true);
  });
});
