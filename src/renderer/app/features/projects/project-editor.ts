import { Component, model, input, output } from '@angular/core';
import type { ProjectDraft } from './project.service';

@Component({
  selector: 'orbita-project-editor', standalone: true,
  template: `
    <form class="project-editor" (submit)="submit($event)">
      <div class="project-editor-intro"><span class="material-symbols-outlined" aria-hidden="true">folder_open</span>
        <h3>{{ draft().id ? 'Editar proyecto' : 'Añadir proyecto local' }}</h3>
        <p>Registra un directorio existente. No se crearán carpetas ni archivos.</p>
      </div>
      <fieldset [disabled]="busy()">
        <label for="project-name">Nombre del proyecto</label>
        <input id="project-name" name="projectName" required maxlength="120" autocomplete="off" [value]="draft().name" (input)="rename($event)">
        <label for="project-location">Ubicación</label>
        <input id="project-location" name="projectLocation" readonly [value]="draft().directory" placeholder="Selecciona un directorio local">
        <button class="project-directory-button" type="button" (click)="chooseRequested.emit()"><span class="material-symbols-outlined" aria-hidden="true">folder_open</span>{{ draft().directory ? 'Actualizar ubicación…' : 'Abrir directorio local…' }}</button>
        @if (draft().id) { <p class="project-help">Actualizar la ubicación no mueve archivos ni cambia las terminales abiertas.</p> }
        <div class="project-form-actions"><button type="button" (click)="dismissed.emit()">Cancelar</button><button type="submit" class="project-primary" [disabled]="!draft().name.trim() || (!draft().id && !draft().selection)">{{ draft().id ? 'Guardar cambios' : 'Registrar proyecto' }}</button></div>
      </fieldset>
    </form>`,
})
export class ProjectEditor {
  readonly draft = model.required<ProjectDraft>();
  readonly busy = input(false);
  readonly chooseRequested = output<void>();
  readonly dismissed = output<void>();
  readonly saveRequested = output<void>();
  protected rename(event: Event): void { this.draft.update(draft => ({ ...draft, name: (event.target as HTMLInputElement).value })); }
  protected submit(event: Event): void { event.preventDefault(); if (!this.busy()) this.saveRequested.emit(); }
}
