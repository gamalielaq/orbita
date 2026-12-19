import { Component, DestroyRef, Directive, ElementRef, Injectable, InjectionToken, Injector, TemplateRef, Type, ViewContainerRef, ViewChild, inject, input, output, signal } from '@angular/core';
import { ConnectedPosition, Overlay } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { ReplaySubject } from 'rxjs';

export type PopoverPosition = `${'bottom' | 'top'}-${'start' | 'center' | 'end'}` | 'left' | 'right';
export interface PopoverConfig<D = unknown> {
    data?: D;
    position?: PopoverPosition;
    gap?: number;
    margin?: number;
    width?: string | number;
    minWidth?: string | number;
    maxWidth?: string | number;
    maxHeight?: string | number;
    panelClass?: string | string[];
    closeOnEscape?: boolean;
    closeOnOutsideClick?: boolean;
    autoFocus?: boolean;
    restoreFocus?: boolean;
    trigger?: 'click' | 'hover' | 'manual';
    openDelay?: number;
    closeDelay?: number;
}

export const POPOVER_DATA = new InjectionToken<unknown>('Popover data');
export const POPOVER_DEFAULTS = new InjectionToken<Omit<PopoverConfig, 'data'>>('Popover defaults');

export class PopoverRef<R = unknown> {
    private readonly result = new ReplaySubject<R | undefined>(1);
    readonly closed = this.result.asObservable();
    private done = false;

    constructor(readonly element: HTMLElement, private readonly dispose: () => void) { }

    close(value?: R): void {
        if (this.done) return;
        this.done = true;
        this.dispose();
        this.result.next(value);
        this.result.complete();
    }
}

type Content = Type<unknown> | TemplateRef<unknown>;

@Component({
    selector: 'oui-popover-container',
    hostDirectives: [CdkScrollable],
    template: '<ng-template #outlet />',
    styles: [':host {display:block; min-width:0; max-width:100%; max-height:100%; overflow:auto; overscroll-behavior:contain}'],
})
class PopoverContainer {
    @ViewChild('outlet', { read: ViewContainerRef, static: true }) views!: ViewContainerRef;
}

function positions(first: PopoverPosition, gap: number): ConnectedPosition[] {
    const order: PopoverPosition[] = [first];
    if (first === 'left' || first === 'right') order.push(first === 'left' ? 'right' : 'left');
    else order.push(first.replace(/top|bottom/, side => side === 'top' ? 'bottom' : 'top') as PopoverPosition);
    order.push('bottom-start', 'top-start', 'bottom-end', 'top-end', 'right', 'left');
    return [...new Set(order)].map((side): ConnectedPosition => {
        if (side === 'left' || side === 'right') {
            const left = side === 'left';
            return { originX: left ? 'start' : 'end', overlayX: left ? 'end' : 'start', originY: 'center', overlayY: 'center', offsetX: left ? -gap : gap };
        }
        const top = side.startsWith('top');
        const x = side.split('-')[1] as ConnectedPosition['originX'];
        return { originX: x, overlayX: x, originY: top ? 'top' : 'bottom', overlayY: top ? 'bottom' : 'top', offsetY: top ? -gap : gap };
    });
}

interface Entry {
    ref: PopoverRef;
    origin: HTMLElement;
    parent?: Entry;
}

@Injectable({ providedIn: 'root' })
export class PopoverService {
    private readonly overlay = inject(Overlay);
    private readonly injector = inject(Injector);
    private readonly checker = inject(InteractivityChecker);
    private readonly entries: Entry[] = [];
    readonly defaults = inject(POPOVER_DEFAULTS, { optional: true }) ?? {};

    constructor() {
        inject(DestroyRef).onDestroy(() => this.entries.slice().reverse().forEach(item => item.ref.close()));
    }

    open<D = unknown, R = unknown>(origin: HTMLElement, content: Content, options: PopoverConfig<D> = {}, injector = this.injector): PopoverRef<R> {
        const config = { ...this.defaults, ...options };
        const margin = Math.max(0, config.margin ?? 8);
        const strategy = this.overlay.position().flexibleConnectedTo(origin)
            .withPopoverLocation('inline').withViewportMargin(margin).withPush(true)
            .withFlexibleDimensions(true).withGrowAfterOpen(true)
            .withPositions(positions(config.position ?? 'bottom-start', config.gap ?? 6));
        const overlay = this.overlay.create({
            positionStrategy: strategy, scrollStrategy: this.overlay.scrollStrategies.reposition(),
            usePopover: true, width: config.width, minWidth: config.minWidth,
            maxWidth: config.maxWidth, maxHeight: config.maxHeight, panelClass: config.panelClass,
        });
        const element = overlay.overlayElement;
        element.classList.add('oui-popover');
        const parent = this.entries.slice().reverse().find(item => item.ref.element.contains(origin));
        let observer: ResizeObserver | undefined;
        const ref = new PopoverRef<R>(element, () => {
            for (const child of this.entries.filter(item => item.parent === entry)) child.ref.close();
            this.entries.splice(this.entries.indexOf(entry), 1);
            observer?.disconnect();
            const focused = element.contains(origin.ownerDocument.activeElement);
            overlay.dispose();
            if (focused && config.restoreFocus !== false) origin.focus({ preventScroll: true });
        });
        const entry: Entry = { origin, parent, ref: ref as PopoverRef };
        this.entries.push(entry);
        try {
            const context = Injector.create({
                parent: injector, providers: [
                    { provide: PopoverRef, useValue: ref }, { provide: POPOVER_DATA, useValue: config.data },
                ]
            });
            const container = overlay.attach(new ComponentPortal(PopoverContainer, null, context));
            const views = container.instance.views;
            if (content instanceof TemplateRef) {
                views.createEmbeddedView(content, { $implicit: config.data, ref }, { injector: context }).detectChanges();
            } else {
                views.createComponent(content, { injector: context }).changeDetectorRef.detectChanges();
            }
            if (!this.entries.includes(entry)) return ref;
            overlay.keydownEvents().subscribe(event => {
                if (event.key !== 'Escape' || event.defaultPrevented || config.closeOnEscape === false) return;
                event.preventDefault();
                ref.close();
            });
            overlay.outsidePointerEvents().subscribe(event => {
                if (config.closeOnOutsideClick === false || origin.contains(event.target as Node)) return;
                if (!this.contains(entry.ref, event.target as Node)) ref.close();
            });
            overlay.detachments().subscribe(() => ref.close());
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(() => overlay.updatePosition());
                observer.observe(origin);
                observer.observe(element);
            }
            overlay.updatePosition();
            if (config.autoFocus) this.focus(element);
            return ref;
        } catch (error) {
            ref.close();
            throw error;
        }
    }

    contains(ref: PopoverRef, node: Node): boolean {
        return ref.element.contains(node) || this.entries.some(item => item.parent?.ref === ref && this.contains(item.ref, node));
    }

    focus(element: HTMLElement): void {
        const target = Array.from(element.querySelectorAll<HTMLElement>('*')).find(node => this.checker.isTabbable(node));
        element.tabIndex = -1;
        (target ?? element).focus({ preventScroll: true });
    }
}

@Directive({
    selector: '[ouiPopover]', exportAs: 'ouiPopover',
    host: {
        '[attr.aria-expanded]': 'expanded()',
        '(click)': 'toggle($event)', '(pointerenter)': 'enter($event)', '(pointerleave)': 'leave()',
        '(keydown.arrowdown)': 'keyboard($event)',
    },
})
export class PopoverDirective {
    readonly ouiPopover = input.required<Content>();
    readonly popoverConfig = input<PopoverConfig>({});
    readonly opened = output<PopoverRef>();
    readonly closed = output<unknown>();
    readonly expanded = signal(false);
    private readonly service = inject(PopoverService);
    private readonly injector = inject(Injector);
    private readonly origin = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private timer?: ReturnType<typeof setTimeout>;
    private ref?: PopoverRef;
    private preview = false;
    private get config(): PopoverConfig { return { ...this.service.defaults, ...this.popoverConfig() }; }

    constructor() { inject(DestroyRef).onDestroy(() => this.close()); }

    open(preview = false): PopoverRef {
        clearTimeout(this.timer);
        if (this.ref) return this.ref;
        const ref = this.service.open(this.origin, this.ouiPopover(), { ...this.config, autoFocus: preview ? false : this.config.autoFocus }, this.injector);
        this.ref = ref;
        this.preview = preview;
        this.expanded.set(true);
        const cancel = () => clearTimeout(this.timer);
        const leave = () => this.leave();
        const blur = () => { if (!ref.element.matches(':hover')) this.leave(); };
        ref.element.addEventListener('focusout', blur);
        ref.element.addEventListener('pointerenter', cancel);
        ref.element.addEventListener('pointerleave', leave);
        ref.closed.subscribe(value => {
            cancel();
            ref.element.removeEventListener('focusout', blur);
            ref.element.removeEventListener('pointerenter', cancel);
            ref.element.removeEventListener('pointerleave', leave);
            this.ref = undefined;
            this.preview = false;
            this.expanded.set(false);
            this.closed.emit(value);
        });
        if (this.ref === ref) this.opened.emit(ref);
        return ref;
    }

    close(): void { clearTimeout(this.timer); this.ref?.close(); }

    protected toggle(event: MouseEvent): void {
        if (this.config.trigger === 'manual') return;
        if (this.preview) { this.preview = false; clearTimeout(this.timer); }
        else if (this.ref) { this.close(); return; }
        const ref = this.open();
        if (this.ref === ref && !event.detail && this.config.autoFocus !== false) this.service.focus(ref.element);
    }

    protected keyboard(event: Event): void {
        if (this.config.trigger === 'manual') return;
        event.preventDefault();
        this.preview = false;
        this.service.focus(this.open().element);
    }

    protected enter(event: PointerEvent): void {
        clearTimeout(this.timer);
        if (this.config.trigger !== 'hover' || event.pointerType === 'touch' || event.buttons) return;
        this.timer = setTimeout(() => { if (!this.origin.matches(':disabled')) this.open(true); }, this.config.openDelay ?? 160);
    }

    protected leave(): void {
        clearTimeout(this.timer);
        if (!this.preview) return;
        this.timer = setTimeout(() => {
            const active = this.origin.ownerDocument.activeElement;
            if (this.ref && !(active && this.service.contains(this.ref, active))) this.close();
        }, this.config.closeDelay ?? 240);
    }
}
