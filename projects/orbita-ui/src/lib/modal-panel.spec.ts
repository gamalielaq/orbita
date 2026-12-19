import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ModalPanelDirective, PanelHeader } from '../public-api';

@Component({
    imports: [ModalPanelDirective, PanelHeader],
    template: `
    <button id="opener" (click)="panel.open(opener)" #opener>Open</button>
    <dialog ouiModalPanel #panel="ouiModalPanel" aria-labelledby="title" aria-describedby="subtitle"
      [closeOnEscape]="escape()" [closeOnOutsideClick]="outside()" (opened)="events.push('opened')" (closed)="events.push('closed')">
      @if (header()) {
        <header ouiPanelHeader heading="Create" subtitle="Choose a method" headingId="title" subtitleId="subtitle"
          [showClose]="showClose()" [closeTemplate]="custom() ? customClose : null" (closeRequested)="panel.close()">
          <span ouiPanelIcon id="icon">Icon</span>
          <button ouiPanelActions id="extra" (click)="actions++">Extra</button>
        </header>
      }
      <input aria-label="Draft">
      <footer><button id="footer-close" (click)="panel.close()">Done</button></footer>
    </dialog>
    <ng-template #customClose let-close="close"><button id="custom-close" (click)="close()">Custom close</button></ng-template>
  `,
})
class Host {
    readonly escape = signal(true);
    readonly outside = signal(true);
    readonly custom = signal(false);
    readonly header = signal(true);
    readonly showClose = signal(true);
    readonly events: string[] = [];
    actions = 0;
}

describe('ModalPanel and optional PanelHeader (native dialog simulated)', () => {
    let fixture: ComponentFixture<Host>;
    let dialog: HTMLDialogElement;
    const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

    beforeEach(() => {
        Object.defineProperties(HTMLDialogElement.prototype, {
            showModal: {
                configurable: true, value: function (this: HTMLDialogElement) {
                    this.open = true;
                    this.querySelector('input')?.focus();
                }
            },
            close: { configurable: true, value: function (this: HTMLDialogElement) { this.open = false; } },
        });
        fixture = TestBed.createComponent(Host);
        fixture.detectChanges();
        dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    });
    afterEach(() => {
        fixture.destroy();
        for (const [name, descriptor] of Object.entries({ showModal: show, close })) {
            if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
            else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
        }
    });
    const button = (selector: string): HTMLButtonElement => fixture.nativeElement.querySelector(selector) as HTMLButtonElement;
    function open(): void { button('#opener').focus(); button('#opener').click(); fixture.detectChanges(); }

    it('opens idempotently, closes once and preserves content between openings', () => {
        open(); open();
        const draft = dialog.querySelector('input')!;
        draft.value = 'unsaved';
        button('header button[aria-label="Close panel"]').click();
        button('#footer-close').click();
        expect(dialog.open).toBe(false);
        expect(document.activeElement).toBe(button('#opener'));
        expect(fixture.componentInstance.events).toEqual(['opened', 'closed']);
        open();
        expect(dialog.querySelector('input')).toBe(draft);
        expect(draft.value).toBe('unsaved');
    });

    it('routes native cancellation through close and respects cancellation consumed by the owner', () => {
        open();
        const consumed = new Event('cancel', { cancelable: true });
        consumed.preventDefault();
        dialog.dispatchEvent(consumed);
        expect(dialog.open).toBe(true);
        const cancel = new Event('cancel', { cancelable: true });
        dialog.dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        expect(dialog.open).toBe(false);
        expect(fixture.componentInstance.events).toEqual(['opened', 'closed']);
    });

    it('configures Escape and outside dismissal independently', () => {
        fixture.componentInstance.escape.set(false);
        fixture.detectChanges();
        open();
        expect(dialog.getAttribute('closedby')).toBe('any');
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        dialog.querySelector('input')!.dispatchEvent(escape);
        expect(escape.defaultPrevented).toBe(true);
        expect(dialog.open).toBe(true);
        // A native outside request is still accepted while keyboard Escape is disabled.
        dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        expect(dialog.open).toBe(false);
        fixture.componentInstance.outside.set(false);
        fixture.detectChanges();
        expect(dialog.getAttribute('closedby')).toBe('none');
        fixture.componentInstance.escape.set(true);
        fixture.detectChanges();
        expect(dialog.getAttribute('closedby')).toBe('closerequest');
    });

    it('handles native form/light dismissal and ignores a queued close from a previous opening', () => {
        open();
        dialog.close();
        dialog.dispatchEvent(new Event('close'));
        expect(fixture.componentInstance.events).toEqual(['opened', 'closed']);
        expect(document.activeElement).toBe(button('#opener'));
        open();
        dialog.dispatchEvent(new Event('close'));
        expect(dialog.open).toBe(true);
        button('#footer-close').click();
        dialog.dispatchEvent(new Event('close'));
        expect(fixture.componentInstance.events).toEqual(['opened', 'closed', 'opened', 'closed']);
    });

    it('projects icons and actions, labels the modal and routes custom close presentation to the same owner', () => {
        fixture.componentInstance.custom.set(true);
        fixture.detectChanges();
        open();
        expect(dialog.querySelector('#title')?.textContent).toBe('Create');
        expect(dialog.querySelector('#subtitle')?.textContent).toBe('Choose a method');
        expect(dialog.querySelector('#icon')).not.toBeNull();
        button('#extra').click();
        expect(fixture.componentInstance.actions).toBe(1);
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('button[aria-label="Close panel"]')).toBeNull();
        button('#custom-close').click();
        expect(dialog.open).toBe(false);
        expect(fixture.componentInstance.events).toEqual(['opened', 'closed']);
    });

    it('allows hiding close, replacing or omitting the header and closing from the footer', () => {
        fixture.componentInstance.showClose.set(false);
        fixture.detectChanges();
        expect(dialog.querySelector('button[aria-label="Close panel"]')).toBeNull();
        fixture.componentInstance.header.set(false);
        fixture.detectChanges();
        dialog.removeAttribute('aria-labelledby');
        dialog.removeAttribute('aria-describedby');
        dialog.setAttribute('aria-label', 'Headerless');
        open();
        expect(dialog.querySelector('header')).toBeNull();
        button('#footer-close').click();
        expect(dialog.open).toBe(false);
    });

    it('closes an active native modal when its owner is destroyed', () => {
        open();
        fixture.destroy();
        expect(dialog.open).toBe(false);
        expect(fixture.componentInstance.events).toEqual(['opened']);
    });
});
