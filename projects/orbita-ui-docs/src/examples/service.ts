import { Component, inject, input, signal } from '@angular/core';
import { POPOVER_DATA, PopoverRef, PopoverService } from 'orbita-ui';

@Component({
  template: `
    <button (click)="ref.close(true)">Confirmar {{ label }}</button>
    <button (click)="ref.close(false)">Cancelar</button>
  `
})
class Question {
  readonly label = inject(POPOVER_DATA) as string;
  readonly ref = inject<PopoverRef<boolean>>(PopoverRef);
}

@Component({
  selector: 'demo-service',
  template: `
    <button #origin (click)="open(origin)">Publicar</button>
    <p aria-live="polite">{{ result() }}</p>
  `
})
export class ServiceExample {
  readonly custom = input(false);
  private readonly service = inject(PopoverService);
  private current?: PopoverRef<boolean>;
  readonly result = signal('Borrador');
  open(origin: HTMLElement) {
    this.current?.close();
    this.current = this.service.open<string, boolean>(origin, Question,
      { data: 'publicación', autoFocus: true, panelClass: this.custom() ? 'ejemplo' : [] });
    this.current.closed.subscribe(ok => this.result.set(ok ? 'Publicado' : 'Cancelado'));
  }
  ngOnDestroy() { this.current?.close(); }
}
