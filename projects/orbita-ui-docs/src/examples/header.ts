import { Component, signal } from '@angular/core';
import { PanelHeader } from 'orbita-ui';

@Component({
  selector: 'demo-header', imports: [PanelHeader],
  template: `
    @if (visible()) {
      <header ouiPanelHeader heading="Colección" subtitle="3 elementos"
        closeLabel="Cerrar" (closeRequested)="visible.set(false)">
        <span ouiPanelIcon aria-hidden="true">◇</span>
        <button ouiPanelActions (click)="count.set(count()+1)">Añadir ({{ count() }})</button>
      </header>
    } @else {
      <button (click)="visible.set(true)">Mostrar encabezado</button>
    }
  `
})
export class HeaderExample {
  readonly visible = signal(true);
  readonly count = signal(0);
}
