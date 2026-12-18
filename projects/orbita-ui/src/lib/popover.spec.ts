import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { POPOVER_DATA, PopoverRef, PopoverService, PopoverDirective } from '../public-api';

@Component({template: '<button (click)="ref.close(data)">inside</button>'})
class Content {
  readonly data = inject(POPOVER_DATA);
  readonly ref = inject(PopoverRef);
}

@Component({imports: [PopoverDirective], template: '<button [ouiPopover]="tpl">open</button><ng-template #tpl let-close="ref"><button (click)="close.close()">done</button></ng-template>'})
class Host {}

describe('Popover', () => {
  const origin = document.createElement('button');
  beforeEach(() => { document.body.append(origin); });
  afterEach(() => origin.remove());

  it('returns data once and disposes the portal', () => {
    const ref = TestBed.inject(PopoverService).open(origin, Content, {data: 42});
    const values: unknown[] = [];
    ref.closed.subscribe({next: value => values.push(value), complete: () => values.push('done')});
    ref.element.querySelector('button')!.click();
    ref.close();
    expect(values).toEqual([42, 'done']);
    expect(ref.element.isConnected).toBe(false);
  });

  it('keeps ancestors open and closes deepest first', () => {
    const service = TestBed.inject(PopoverService);
    const parent = service.open(origin, Content);
    const trigger = parent.element.querySelector('button')!;
    const child = service.open(trigger, Content);
    child.element.click();
    expect(parent.element.isConnected).toBe(true);
    child.element.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    expect(child.element.isConnected).toBe(false);
    expect(parent.element.isConnected).toBe(true);
    const next = service.open(trigger, Content);
    document.body.click();
    expect(next.element.isConnected || parent.element.isConnected).toBe(false);
  });

  it('toggles a template and cleans up on host destruction', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    button.click();
    expect(document.querySelector('.oui-popover button')?.textContent).toBe('done');
    button.click();
    expect(document.querySelector('.oui-popover')).toBeNull();
    button.click();
    fixture.destroy();
    expect(document.querySelector('.oui-popover')).toBeNull();
  });
});

@Component({template:''})
class Immediate {
  readonly ref = inject(PopoverRef);
  ngOnInit(): void { this.ref.close('early'); }
}

@Component({imports:[PopoverDirective], template:`
  <button [ouiPopover]="content" [popoverConfig]="{trigger:'hover',openDelay:0,closeDelay:0}"
    (opened)="events.push('open')" (closed)="events.push('closed')">trigger</button>
  <ng-template #panel><button>child</button></ng-template>
  <button [ouiPopover]="panel" [popoverConfig]="{trigger:'hover',openDelay:0,closeDelay:0}">preview</button>
`})
class HoverHost {
  readonly content = Immediate;
  readonly events: string[] = [];
}

describe('Popover lifecycle', () => {
  it('does not emit opened after a synchronous close', () => {
    const fixture = TestBed.createComponent(HoverHost);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    expect(fixture.componentInstance.events).toEqual(['closed']);
  });

  it('allows crossing the gap and closes after focus leaves a preview', async () => {
    const fixture = TestBed.createComponent(HoverHost);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelectorAll('button')[1] as HTMLButtonElement;
    const delay = () => new Promise(resolve => setTimeout(resolve, 15));
    button.dispatchEvent(new PointerEvent('pointerenter', {pointerType:'mouse'}));
    await delay();
    button.dispatchEvent(new PointerEvent('pointerleave'));
    const pane = document.querySelector<HTMLElement>('.oui-popover')!;
    pane.dispatchEvent(new PointerEvent('pointerenter'));
    await delay();
    expect(pane.isConnected).toBe(true);
    pane.querySelector('button')!.focus();
    pane.dispatchEvent(new PointerEvent('pointerleave'));
    await delay();
    expect(pane.isConnected).toBe(true);
    button.focus();
    await delay();
    expect(pane.isConnected).toBe(false);
  });
});

describe('Popover configuration', () => {
  it('supports manual dismissal, sizes and focus restoration', () => {
    const button = document.createElement('button');
    document.body.append(button);
    try {
      const ref = TestBed.inject(PopoverService).open(button, Content, {
        autoFocus: true, closeOnEscape: false, closeOnOutsideClick: false,
        width: 245, minWidth: '8rem', maxWidth: '90vw', maxHeight: 350, panelClass: 'custom-pane',
      });
      expect(ref.element.classList.contains('custom-pane')).toBe(true);
      expect(ref.element.style.width).toBe('245px');
      expect(ref.element.style.maxHeight).toBe('350px');
      expect(ref.element.contains(document.activeElement)).toBe(true);
      document.body.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
      expect(ref.element.isConnected).toBe(true);
      ref.close();
      expect(document.activeElement).toBe(button);
    } finally {
      button.remove();
    }
  });
});
