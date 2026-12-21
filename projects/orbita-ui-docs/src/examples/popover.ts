import { Component, input, signal } from '@angular/core';
import { PopoverDirective, PopoverPosition } from 'orbita-ui';

@Component({
  selector: 'demo-popover', imports: [PopoverDirective],
  template: `
    <button [ouiPopover]="options" #panel="ouiPopover"
      [popoverConfig]="{position: position(), panelClass: custom() ? 'ejemplo' : [], width: custom() ? 220 : undefined}"
      (closed)="result.set($event)">Elegir color</button>
    <ng-template #options let-ref="ref">
      <button (click)="ref.close('Azul')">Azul</button>
      <button (click)="ref.close('Lila')">Lila</button>
    </ng-template>
    <select aria-label="Posición" (change)="change($event)">
      @for (item of positions; track item) { <option>{{ item }}</option> }
    </select>
    <p aria-live="polite">{{ result() || 'Sin selección' }}</p>
  `,
  styles: [`
    :host { display: block; padding-top: 30px; }
    select { margin-inline-start: 12px; }
    p { margin: 52px 0 0; }
  `]
})
export class PopoverExample {
  readonly custom = input(false);
  readonly positions: PopoverPosition[] = [
    'bottom-start', 'bottom-center', 'bottom-end',
    'top-start', 'top-center', 'top-end', 'left', 'right'
  ];
  readonly position = signal(this.positions[0]);
  readonly result = signal<unknown>(undefined);
  change(event: Event) {
    if (event.target instanceof HTMLSelectElement)
      this.position.set(this.positions[event.target.selectedIndex]);
  }
}
