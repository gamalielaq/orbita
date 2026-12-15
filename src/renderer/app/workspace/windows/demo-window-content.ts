import { Component, signal } from '@angular/core';

@Component({
  selector: 'workspace-demo-window-content',
  standalone: true,
  template: `
    <p class="demo-window-eyebrow">Ventana de prueba</p>
    <p>Selecciona este texto, escribe una nota o usa la rueda dentro de la ventana.</p>
    <label>Nota editable <input type="text" placeholder="Escribe aquí" /></label>
    <button type="button" class="demo-window-counter" (click)="count.update(increment)">Pulsaciones: {{ count() }}</button>
    <ul>
      @for (line of lines; track line) { <li>{{ line }}</li> }
    </ul>
  `,
})
export class DemoWindowContent {
  protected readonly count = signal(0);
  protected readonly increment = (value: number) => value + 1;
  protected readonly lines = [
    'El texto puede seleccionarse sin mover el marco.', 'La nota pertenece a esta instancia.',
    'El contador conserva su valor al salir del viewport.', 'Desplaza el contenido sin cambiar el zoom.',
    'La cabecera mueve la ventana.', 'Los bordes cambian sus dimensiones.',
  ];
}
