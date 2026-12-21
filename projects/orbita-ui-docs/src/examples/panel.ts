import { Component } from '@angular/core';
import { ContextualPanel } from 'orbita-ui';

@Component({
  selector: 'demo-panel', imports: [ContextualPanel],
  template: `
    <div #area>
      <button (click)="panel.open()">Flotar</button>
      <button (click)="panel.open('docked')">Acoplar</button>
      <oui-contextual-panel #panel label="Notas" [boundary]="area">
        <label>Mensaje <input placeholder="Escribe y cambia de modo"></label>
        <button ouiPanelFooter (click)="panel.close()">Cerrar</button>
      </oui-contextual-panel>
    </div>
  `,
  styles: ['div { min-height: 270px; }']
})
export class PanelExample {}
