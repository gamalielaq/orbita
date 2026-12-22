import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { Project, ProjectDirectorySelection, ProjectResult, ProjectState } from '../../../../shared/project-api';

export interface ProjectDraft {
  readonly id: string | null;
  readonly name: string;
  readonly directory: string;
  readonly selection: ProjectDirectorySelection | null;
  readonly revision: number;
}
@Injectable({ providedIn: 'root' })
export class ProjectService {
  readonly state = signal<ProjectState | null>(null);
  readonly projects = computed(() => this.state()?.catalog.projects ?? []);
  readonly activeId = computed(() => this.state()?.catalog.activeProjectId ?? null);
  readonly writable = computed(() => this.state()?.storage === 'ready');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly draft = signal<ProjectDraft | null>(null);
  private readonly api = window.desktop?.projects;
  constructor() {
    const destroy = inject(DestroyRef);
    if (location.search !== '' && location.search !== '?welcome=1') return;
    if (!this.api) { this.error.set('Gestión de proyectos disponible en la aplicación de escritorio.'); return; }
    destroy.onDestroy(this.api.onProjectsChanged(state => { if (!destroy.destroyed) this.accept(state); }));
    void this.load();
  }
  private accept(state: ProjectState): void {
    if (state.catalog.revision >= (this.state()?.catalog.revision ?? -1)) this.state.set(state);
  }
  private async change(run: () => Promise<ProjectResult<ProjectState>>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true); this.error.set('');
    try {
      const result = await run();
      if (result.ok) { this.accept(result.value); return true; }
      this.error.set(result.error.message);
      if (result.error.code === 'CONFLICT' && this.api) {
        const latest = await this.api.loadProjects();
        if (latest.ok) {
          this.accept(latest.value);
          this.draft.update(draft => draft ? { ...draft, revision: latest.value.catalog.revision,
            directory: draft.selection ? draft.directory : latest.value.catalog.projects.find(project => project.id === draft.id)?.directory ?? draft.directory } : null);
        }
      }
      return false;
    } catch { this.error.set('No se pudo comunicar con la gestión de proyectos.'); return false; }
    finally { this.busy.set(false); }
  }
  async load(): Promise<void> { const api = this.api; if (api) await this.change(() => api.loadProjects()); }
  edit(project: Project | null): void {
    if (this.busy() || !this.writable()) return;
    this.error.set('');
    this.draft.set({ id: project?.id ?? null, name: project?.name ?? '', directory: project?.directory ?? '', selection: null, revision: this.state()?.catalog.revision ?? 0 });
  }
  cancel(): void { if (!this.busy()) { this.draft.set(null); this.error.set(''); } }
  async pickWorkspaceDirectory(): Promise<ProjectDirectorySelection | null> {
    const api = this.api;
    if (!api || !this.writable() || this.busy() || this.draft()?.selection) return null;
    this.busy.set(true); this.error.set('');
    try {
      const result = await api.chooseProjectDirectory(null);
      if (result.ok) return result.value;
      this.error.set(result.error.message);
    } catch { this.error.set('No se pudo abrir el selector de directorio.'); }
    finally { this.busy.set(false); }
    return null;
  }

  async chooseWorkspaceProject(): Promise<Project | null> {
    const selection = await this.pickWorkspaceDirectory();
    return selection ? this.resolveWorkspaceProject(selection) : null;
  }

  async resolveWorkspaceProject(selection: ProjectDirectorySelection): Promise<Project | null> {
    const api = this.api;
    const revision = this.state()?.catalog.revision;
    if (!api || revision === undefined || !this.writable() || this.busy()) return null;
    let selected: Project | null = null;
    const success = await this.change(async () => {
      const { directory, suggestedName, selectionId } = selection;
      const existing = this.projects().find(project => project.directory === directory);
      const saved = existing ? { ok: true as const, value: this.state()! }
        : await api.registerProject({ selectionId, name: suggestedName, revision });
      if (!saved.ok) return saved;
      selected = saved.value.catalog.projects.find(project => project.directory === directory) ?? null;
      if (!selected || (selected.directoryIdentity && selected.directoryIdentity !== selection.directoryIdentity)) {
        return { ok: false, error: { code: 'DIRECTORY_UNAVAILABLE', message: 'Comprueba la carpeta en Proyectos antes de abrirla.' } };
      }
      return saved;
    });
    return success ? selected : null;
  }

  async choose(): Promise<void> {
    const draft = this.draft(); const api = this.api;
    if (!draft || !api || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const result = await api.chooseProjectDirectory(draft.id);
      if (!result.ok) this.error.set(result.error.message);
      else if (result.value) this.draft.update(current => current && current.id === draft.id ? { ...current,
        name: current.name || result.value!.suggestedName, directory: result.value!.directory, selection: result.value } : current);
    } catch { this.error.set('No se pudo abrir el selector de directorio.'); }
    finally { this.busy.set(false); }
  }
  async save(): Promise<void> {
    const api = this.api; const draft = this.draft();
    if (!api || !draft) return;
    if (!draft.id && !draft.selection) { this.error.set('Selecciona un directorio existente.'); return; }
    const saved = await this.change(() => draft.id ? api.updateProject({ id: draft.id, name: draft.name, selectionId: draft.selection?.selectionId ?? null, revision: draft.revision })
      : api.registerProject({ name: draft.name, selectionId: draft.selection!.selectionId, revision: draft.revision }));
    if (saved) this.draft.set(null);
  }
  async select(id: string | null): Promise<void> { const api = this.api; if (api) await this.change(() => api.setActiveProject(id)); }
  async remove(id: string): Promise<boolean> {
    const api = this.api; const revision = this.state()?.catalog.revision;
    return api && revision !== undefined ? this.change(() => api.removeProject(id, revision)) : false;
  }
  async refresh(id: string): Promise<void> { const api = this.api; if (api) await this.change(() => api.refreshProject(id)); }
  async forget(windowId: string, workspaceId?: string): Promise<void> {
    // Do not drop explicit frame removal merely because another UI operation is pending.
    const api = this.api; if (!api) return;
    try {
      const result = await api.forgetTerminal(windowId, workspaceId);
      if (result.ok) this.accept(result.value); else this.error.set(result.error.message);
    } catch { this.error.set('No se pudo guardar la desasociación. Se reconciliará al reiniciar.'); }
  }
  associations(workspaceId: string): ReadonlyMap<string, string> {
    return new Map(this.state()?.catalog.bindings.filter(binding => binding.workspaceId === workspaceId).map(binding => [binding.windowId, binding.projectId]) ?? []);
  }
}
