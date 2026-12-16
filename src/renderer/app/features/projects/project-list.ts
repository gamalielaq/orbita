import { Component, input, output, signal } from '@angular/core';
import { IconButton } from 'orbita-ui';
import type { Project, ProjectObservation } from '../../../../shared/project-api';

@Component({
  selector: 'orbita-project-list', standalone: true, imports: [IconButton],
  template: `
    <ul class="project-list" aria-label="Proyectos registrados">
      @for (project of projects(); track project.id) {
        <li class="project-card" [class.is-active]="project.id === activeId()" [attr.data-project-id]="project.id">
          <button type="button" class="project-select" [disabled]="busy() || !writable()" [attr.aria-pressed]="project.id === activeId()" (click)="selected.emit(project.id)">
            <span class="material-symbols-outlined project-folder" aria-hidden="true">folder</span>
            <span class="project-summary"><strong>{{ project.name }}</strong><span class="project-path" [title]="project.directory">{{ project.directory }}</span></span>
            @if (project.id === activeId()) { <span class="project-active-mark" aria-label="Proyecto activo">●</span> }
          </button>
          <div class="project-metadata"><span [class.project-warning]="availability(project.id) !== 'available'">{{ availabilityLabel(project.id) }}</span><span>{{ gitLabel(project.id) }}</span></div>
          <div class="project-row-actions">
            <button type="button" class="project-terminal" [disabled]="busy() || !writable() || availability(project.id) !== 'available'" (click)="terminalRequested.emit(project.id)"><span class="material-symbols-outlined" aria-hidden="true">terminal</span>Abrir terminal</button>
            <button ouiIconButton [label]="'Comprobar ' + project.name" [disabled]="busy()" (click)="refreshed.emit(project.id)"><span class="material-symbols-outlined" aria-hidden="true">refresh</span></button>
            <button ouiIconButton [label]="'Editar ' + project.name" [disabled]="busy() || !writable()" (click)="edited.emit(project)"><span class="material-symbols-outlined" aria-hidden="true">edit</span></button>
            <button ouiIconButton [label]="'Quitar ' + project.name" [disabled]="busy() || !writable()" (click)="confirming.set(project.id)"><span class="material-symbols-outlined" aria-hidden="true">remove_circle_outline</span></button>
          </div>
          @if (confirming() === project.id) {
            <div class="project-remove-confirmation" role="group" [attr.aria-label]="'Confirmar baja de ' + project.name">
              <p>Quitar del registro no elimina sus archivos ni cierra sus terminales.</p>
              <button type="button" [disabled]="busy()" (click)="confirming.set(null)">Cancelar</button>
              <button type="button" [disabled]="busy()" (click)="removed.emit(project.id)">Quitar del registro</button>
            </div>
          }
        </li>
      }
    </ul>`,
})
export class ProjectList {
  readonly projects = input.required<readonly Project[]>();
  readonly observations = input<readonly ProjectObservation[]>([]);
  readonly activeId = input<string | null>(null);
  readonly busy = input(false);
  readonly writable = input(false);
  readonly selected = output<string>();
  readonly terminalRequested = output<string>();
  readonly refreshed = output<string>();
  readonly edited = output<Project>();
  readonly removed = output<string>();
  protected readonly confirming = signal<string | null>(null);
  protected availability(id: string): ProjectObservation['availability'] { return this.observations().find(item => item.id === id)?.availability ?? 'unknown'; }
  protected availabilityLabel(id: string): string {
    return { available: 'Disponible', missing: 'Directorio no encontrado', inaccessible: 'Sin acceso', 'not-directory': 'No es un directorio', replaced: 'Identidad del directorio distinta: revisar', unknown: 'Sin comprobar' }[this.availability(id)];
  }
  protected gitLabel(id: string): string {
    const git = this.observations().find(item => item.id === id)?.git ?? 'unknown';
    return { detected: 'Git detectado', 'not-detected': 'Sin Git detectado', unknown: 'Git sin comprobar' }[git];
  }
}
