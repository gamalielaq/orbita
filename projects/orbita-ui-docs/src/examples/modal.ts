import { Component, signal } from '@angular/core';
import { ModalPanelDirective, PanelHeader } from 'orbita-ui';

@Component({
  selector: 'demo-modal', imports: [ModalPanelDirective, PanelHeader],
  template: `
    <button #origin (click)="panel.open(origin)">Abrir diálogo</button>
    <label><input type="checkbox" #outside checked (change)="allow.set(outside.checked)"> Clic exterior</label>
    <dialog ouiModalPanel #panel="ouiModalPanel" aria-label="Editar nombre"
      [closeOnOutsideClick]="allow()" (closed)="status.set('Cerrado')"
      (opened)="status.set('Abierto')">
      <header ouiPanelHeader heading="Editar nombre" subtitle="Perfil de ejemplo"
        closeLabel="Cerrar" (closeRequested)="panel.close()"></header>
      <label>Nombre <input #name autofocus value="Luna"></label>
      <button (click)="saved.set(name.value); panel.close()">Guardar</button>
    </dialog>
    <p aria-live="polite">{{ status() }} · {{ saved() }}</p>
  `
})
export class ModalExample {
  readonly status = signal('Cerrado');
  readonly saved = signal('Luna');
  readonly allow = signal(true);
}
