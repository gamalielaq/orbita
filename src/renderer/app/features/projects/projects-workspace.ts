import { Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { ProjectService } from './project.service';
import { ProjectEditor } from './project-editor';
import { ProjectList } from './project-list';
import { ProjectGit } from './project-git';

@Component({
  selector: 'orbita-projects-workspace', standalone: true, imports: [ProjectEditor, ProjectList, ProjectGit], host: { class: 'orbita-chrome' },
  template: `
    <div class="projects-workspace" [attr.aria-busy]="projects.busy()">
      @if (projects.state()?.message) { <p class="project-storage-notice" role="status">{{ projects.state()?.message }}</p> }
      @if (projects.error()) { <p class="project-error" role="alert">{{ projects.error() }}</p> }
      @if (projects.draft()) {
        <orbita-project-editor [draft]="projects.draft()!" (draftChange)="projects.draft.set($event)" [busy]="projects.busy()" (chooseRequested)="projects.choose()" (dismissed)="projects.cancel()" (saveRequested)="projects.save()" />
      } @else {
        <div class="project-search"><span class="material-symbols-outlined" aria-hidden="true">search</span><input type="search" aria-label="Buscar proyectos por nombre o ubicación" placeholder="Buscar nombre o ubicación…" [value]="query()" (input)="search($event)"></div>
        <div class="project-section-heading"><span>Proyectos locales</span><span>{{ projects.projects().length }}</span></div>
        @if (!projects.state()) { <p class="project-empty">{{ projects.error() ? 'El registro no está disponible.' : 'Cargando proyectos…' }}</p> }
        @else if (!projects.projects().length) {
          <div class="project-empty"><span class="material-symbols-outlined" aria-hidden="true">create_new_folder</span><h3>Tus proyectos, en un lugar</h3><p>Añade un directorio local para abrir terminales sin cambiar tus sesiones actuales.</p><button type="button" class="project-primary" [disabled]="!projects.writable() || projects.busy()" (click)="projects.edit(null)">Añadir proyecto</button></div>
        } @else if (!filtered().length) { <p class="project-empty">No hay proyectos que coincidan.</p> }
        <orbita-project-list [projects]="filtered()" [observations]="projects.state()?.observations ?? []" [activeId]="activeProjectId()" [busy]="projects.busy()" [writable]="projects.writable()"
          (selected)="projectSelected.emit($event)" (terminalRequested)="terminalRequested.emit($event)" (refreshed)="projects.refresh($event)" (edited)="projects.edit($event)" (removed)="projects.remove($event)" />
        @if (activeProjectId(); as active) {
          <orbita-project-git [projectId]="active" (terminalRequested)="worktreeRequested.emit({ projectId: active, directory: $event })" />
          <button type="button" class="project-clear-active" [disabled]="!projects.writable() || projects.busy()" (click)="projectSelected.emit(null)">Desmarcar proyecto activo</button>
        }
      }
    </div>`,
})
export class ProjectsWorkspace {
  private readonly git = viewChild(ProjectGit);
  readonly worktreeCount = computed(() => this.git()?.worktreeCount());
  readonly activeProjectId = input<string | null>(null);
  readonly projectSelected = output<string | null>();
  protected readonly projects = inject(ProjectService);
  protected readonly query = signal('');
  protected readonly filtered = computed(() => {
    const filter = this.query().trim().toLocaleLowerCase();
    return this.projects.projects().filter(project => `${project.name}\n${project.directory}`.toLocaleLowerCase().includes(filter));
  });
  readonly terminalRequested = output<string>();
  readonly worktreeRequested = output<{ projectId: string; directory: string }>();
  protected search(event: Event): void { this.query.set((event.target as HTMLInputElement).value); }
}
