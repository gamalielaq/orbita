import { DestroyRef, Directive, ElementRef, booleanAttribute, inject, input, output, signal } from '@angular/core';

/** Native modal lifecycle; structure, dimensions and presentation belong to the consumer. */
@Directive({
    selector: 'dialog[ouiModalPanel]',
    exportAs: 'ouiModalPanel',
    host: {
        '[attr.closedby]': 'closeOnOutsideClick() ? "any" : closeOnEscape() ? "closerequest" : "none"',
        '(keydown)': 'keydown($event)',
        '(cancel)': 'cancel($event)',
        '(close)': 'nativeClosed()',
    },
})
export class ModalPanelDirective {
    readonly closeOnEscape = input(true, { transform: booleanAttribute });
    readonly closeOnOutsideClick = input(true, { transform: booleanAttribute });
    readonly opened = output<void>();
    readonly closed = output<void>();
    private readonly active = signal(false);
    readonly isOpen = this.active.asReadonly();
    private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
    private opener: HTMLElement | null = null;

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            if (this.dialog.open) this.dialog.close();
            this.finish(false);
        });
    }

    open(returnFocus?: HTMLElement): void {
        if (this.dialog.open) return;
        const focused = this.dialog.ownerDocument.activeElement;
        this.opener = returnFocus ?? (focused instanceof HTMLElement ? focused : null);
        this.dialog.showModal();
        this.dialog.scrollTop = 0;
        this.active.set(true);
        this.opened.emit();
    }

    close(): void {
        if (this.dialog.open) this.dialog.close();
        this.finish(true);
    }

    protected keydown(event: KeyboardEvent): void {
        if (event.key === 'Escape' && !this.closeOnEscape()) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    protected cancel(event: Event): void {
        if (event.defaultPrevented) return;
        event.preventDefault();
        this.close();
    }

    protected nativeClosed(): void {
        // Native close events are queued; an earlier close must not dismiss a reopened panel.
        if (!this.dialog.open) this.finish(true);
    }

    private finish(emit: boolean): void {
        if (!this.active()) return;
        this.active.set(false);
        const opener = this.opener;
        this.opener = null;
        if (opener?.isConnected && !opener.closest('[inert], :disabled, [hidden]')) opener.focus({ preventScroll: true });
        if (emit) this.closed.emit();
    }
}
