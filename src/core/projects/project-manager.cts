import { randomUUID } from 'node:crypto';
import type { Project, ProjectCatalog, ProjectState } from '../../shared/project-api.js';
import { ProjectStore } from '../persistence/project-store.cjs';
import { identityKey, observeProject, requireDirectory, sameDirectory, type DirectoryIdentity } from './project-directory.cjs';
import { emptyCatalog, ProjectFault, text, validateCatalog } from './project-validation.cjs';

type Guard = () => boolean;
export class ProjectManager {
  private catalog: ProjectCatalog = emptyCatalog();
  private storage: ProjectState['storage'] = 'blocked';
  private message = '';
  private readonly observations = new Map<string, ProjectState['observations'][number]>();
  private readonly checks = new Set<string>();
  private readonly checking = new Set<string>();
  private pending = Promise.resolve();
  private readonly ready: Promise<void>;
  constructor(private readonly store: ProjectStore, private readonly changed: (state: ProjectState) => void = () => {}) {
    this.ready = store.load().then(state => { this.catalog = state.catalog; this.storage = state.storage; this.message = state.message; });
  }
  async load(): Promise<ProjectState> { await this.ready; this.schedule(this.catalog.projects.map(project => project.id)); return this.state(); }
  private state(): ProjectState {
    return { catalog: this.catalog, storage: this.storage, message: this.message,
      observations: this.catalog.projects.map(project => this.observations.get(project.id) ?? { id: project.id, availability: 'unknown', git: 'unknown' }) };
  }
  private emit(): void { this.changed(this.state()); }
  private schedule(ids: readonly string[]): void {
    for (const id of ids) if (!this.checking.has(id)) this.checks.add(id);
    this.pump();
  }
  private pump(): void {
    while (this.checking.size < 4 && this.checks.size) {
      const id = this.checks.values().next().value;
      if (!id) break;
      this.checks.delete(id);
      const project = this.catalog.projects.find(item => item.id === id);
      if (!project) continue;
      this.checking.add(id);
      void observeProject(project).then(observation => {
        if (this.catalog.projects.find(item => item.id === id)?.directory === project.directory) {
          this.observations.set(id, observation); this.emit();
        }
      }).finally(() => {
        this.checking.delete(id);
        const latest = this.catalog.projects.find(item => item.id === id);
        if (latest && latest.directory !== project.directory) this.checks.add(id);
        this.pump();
      });
    }
  }
  private transaction(run: () => Promise<ProjectState>): Promise<ProjectState> {
    const result = this.pending.then(() => this.ready).then(run);
    this.pending = result.then(() => {}, () => {});
    return result;
  }
  private writable(authorized: Guard, expected?: number): void {
    if (!authorized()) throw new ProjectFault('NOT_AUTHORIZED', 'El documento ya no está autorizado.');
    if (this.storage !== 'ready') throw new ProjectFault('READ_ONLY', this.message || 'El registro es de solo lectura.');
    if (expected !== undefined && expected !== this.catalog.revision) throw new ProjectFault('CONFLICT', 'El registro cambió. Revisa los datos y confirma de nuevo.');
  }
  private find(id: string): Project {
    const project = this.catalog.projects.find(item => item.id === id);
    if (!project) throw new ProjectFault('NOT_FOUND', 'El proyecto ya no está registrado.');
    return project;
  }
  private async commit(next: ProjectCatalog, authorized: Guard): Promise<ProjectState> {
    const catalog = validateCatalog({ ...next, revision: this.catalog.revision + 1 });
    await this.store.save(catalog, authorized);
    const old = this.catalog;
    this.catalog = catalog;
    for (const [id] of this.observations) if (!catalog.projects.some(project => project.id === id && old.projects.find(item => item.id === id)?.directory === project.directory)) this.observations.delete(id);
    this.emit();
    return this.state();
  }
  private async unique(directory: string, excluding?: string): Promise<DirectoryIdentity> {
    const identity = await requireDirectory(directory);
    for (const project of this.catalog.projects) {
      if (project.id === excluding) continue;
      if (project.directory === identity.directory) throw new ProjectFault('DUPLICATE', 'Ese directorio ya está registrado.');
      const other = await requireDirectory(project.directory).catch(() => null);
      if (other && sameDirectory(identity, other)) throw new ProjectFault('DUPLICATE', 'Ese directorio ya está registrado, posiblemente mediante un alias.');
    }
    return identity;
  }
  register(name: string, directory: string, expected: number, authorized: Guard): Promise<ProjectState> {
    return this.transaction(async () => {
      this.writable(authorized, expected);
      const cleanName = text(name, 120).trim();
      if (this.catalog.projects.length >= 128) throw new ProjectFault('LIMIT', 'Se admite un máximo de 128 proyectos.');
      const location = await this.unique(directory);
      const project = { id: randomUUID(), name: cleanName, directory: location.directory, directoryIdentity: identityKey(location) };
      this.writable(authorized, expected);
      const result = await this.commit({ ...this.catalog, projects: [...this.catalog.projects, project], activeProjectId: this.catalog.activeProjectId ?? project.id }, authorized);
      this.schedule([project.id]);
      return result;
    });
  }
  update(id: string, name: string, directory: string | null, expected: number, authorized: Guard): Promise<ProjectState> {
    return this.transaction(async () => {
      this.writable(authorized, expected); const old = this.find(id);
      const cleanName = text(name, 120).trim();
      const location = directory === null ? null : await this.unique(directory, id);
      const next = { ...old, name: cleanName, directory: location?.directory ?? old.directory,
        directoryIdentity: location ? identityKey(location) : old.directoryIdentity ?? null };
      this.writable(authorized, expected);
      const result = await this.commit({ ...this.catalog, projects: this.catalog.projects.map(project => project.id === id ? next : project) }, authorized);
      this.schedule([id]); return result;
    });
  }
  remove(id: string, expected: number, authorized: Guard): Promise<ProjectState> {
    return this.transaction(async () => {
      this.writable(authorized, expected); this.find(id);
      return this.commit({ ...this.catalog, projects: this.catalog.projects.filter(project => project.id !== id),
        activeProjectId: this.catalog.activeProjectId === id ? null : this.catalog.activeProjectId,
        bindings: this.catalog.bindings.filter(binding => binding.projectId !== id) }, authorized);
    });
  }
  select(id: string | null, authorized: Guard): Promise<ProjectState> {
    return this.transaction(async () => {
      this.writable(authorized); if (id !== null) this.find(id);
      if (id === this.catalog.activeProjectId) return this.state();
      return this.commit({ ...this.catalog, activeProjectId: id }, authorized);
    });
  }
  async refresh(id: string): Promise<ProjectState> { await this.ready; this.find(id); this.observations.delete(id); this.schedule([id]); return this.state(); }
  async has(id: string): Promise<boolean> { await this.ready; return this.catalog.projects.some(project => project.id === id); }
  async registeredDirectory(id: string): Promise<string> {
    await this.ready;
    const project = this.find(id);
    const location = await requireDirectory(project.directory);
    if (this.find(id) !== project || (project.directoryIdentity && project.directoryIdentity !== identityKey(location))) {
      throw new ProjectFault('DIRECTORY_UNAVAILABLE', 'La ubicación del proyecto cambió. Comprueba el registro antes de continuar.');
    }
    return location.directory;
  }
  terminalTarget(id: string, workspaceId: string, windowId: string, authorized: Guard, target?: (root: string) => Promise<string>): Promise<string> {
    let directory = '';
    return this.transaction(async () => {
      this.writable(authorized); const project = this.find(id);
      const location = await requireDirectory(project.directory);
      if (project.directoryIdentity && project.directoryIdentity !== identityKey(location)) throw new ProjectFault('DIRECTORY_UNAVAILABLE', 'La identidad del directorio cambió. Revisa y confirma su ubicación antes de abrir otra terminal.');
      directory = target ? await target(location.directory) : location.directory;
      this.writable(authorized);
      const bindings = this.catalog.bindings.filter(binding => binding.workspaceId !== workspaceId || binding.windowId !== windowId);
      if (bindings.length >= 64) throw new ProjectFault('LIMIT', 'Se alcanzó el límite de asociaciones de terminal.');
      return this.commit({ ...this.catalog, bindings: [...bindings, { workspaceId, windowId, projectId: id }] }, authorized);
    }).then(() => directory);
  }
  forget(workspaceId: string, windowId: string, authorized: Guard): Promise<ProjectState> {
    return this.transaction(async () => {
      this.writable(authorized);
      const bindings = this.catalog.bindings.filter(binding => binding.workspaceId !== workspaceId || binding.windowId !== windowId);
      return bindings.length === this.catalog.bindings.length ? this.state() : this.commit({ ...this.catalog, bindings }, authorized);
    });
  }
  async reconcile(workspaceId: string, ids: readonly string[]): Promise<void> {
    await this.transaction(async () => {
      if (this.storage !== 'ready') return this.state();
      const visible = new Set(ids);
      const bindings = this.catalog.bindings.filter(binding => binding.workspaceId !== workspaceId || visible.has(binding.windowId));
      if (bindings.length === this.catalog.bindings.length) return this.state();
      return this.commit({ ...this.catalog, bindings }, () => true);
    });
  }
  async reconcileAll(layouts: readonly { id: string; windows: readonly { id: string }[] }[]): Promise<void> {
    const frames = new Map(layouts.map(layout => [layout.id, new Set(layout.windows.map(window => window.id))]));
    await this.transaction(async () => {
      if (this.storage !== 'ready') return this.state();
      const bindings = this.catalog.bindings.filter(binding => frames.get(binding.workspaceId)?.has(binding.windowId));
      if (bindings.length === this.catalog.bindings.length) return this.state();
      return this.commit({ ...this.catalog, bindings }, () => true);
    });
  }
  async drain(): Promise<void> { await this.ready; await this.pending; await this.store.drain(); }
}
