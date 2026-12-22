import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { WorkspaceCollection, WorkspaceEntry, WorkspaceSave, WorkspaceSnapshot } from '../../../shared/workspace-api';
import { WORKSPACE_LIMIT } from '../../../shared/workspace-api';
import type { Settings } from '../../../shared/settings-api';
import { WorkspaceTerminals } from '../features/terminal/workspace-terminals';
import { SettingsService } from '../features/settings/settings.service';

const blank = (id: string, name: string, preferences: Settings): WorkspaceEntry => ({
  layout: { schemaVersion: 1, id, name, camera: { x: 0, y: 0, scale: 1 }, activeId: null, windows: [], defaultTerminal: { cwd: null, profile: preferences.terminal.defaultProfile } },
  projectId: null, panel: { mode: 'hidden', width: preferences.workspace.panelWidth },
  navigation: { favorite: false, lastOpenedAt: Date.now() },
});

@Injectable({ providedIn: 'root' })
export class WorkspaceCollectionService {
  // Undefined while loading; null is the standalone demo/legacy test path.
  readonly state = signal<WorkspaceCollection | null | undefined>(undefined);
  readonly visited = signal<ReadonlySet<string>>(new Set());
  readonly status = signal('');
  readonly writable = signal(false);
  readonly busy = signal(false);
  readonly closing = signal(false);
  readonly limit = WORKSPACE_LIMIT;
  readonly canCreate = computed(() => {
    const state = this.state();
    return !!state && state.workspaces.length < this.limit && this.writable() && !this.busy() && !this.closing();
  });
  private readonly sessions = inject(WorkspaceTerminals);
  private readonly api = window.desktop?.workspace;
  private readonly settings = inject(SettingsService);
  private timer?: ReturnType<typeof setTimeout>;
  private pending = Promise.resolve();
  private baseline?: string;
  private collect = () => {};

  constructor() {
    const destroy = inject(DestroyRef);
    if (!this.api || (location.search !== '' && location.search !== '?welcome=1')) { this.state.set(null); return; }
    destroy.onDestroy(this.api.onBeforeClose(() => this.finishClose()));
    destroy.onDestroy(() => clearTimeout(this.timer));
    void this.api.loadCollection().then(async result => {
      if (destroy.destroyed) return;
      if (!result) { this.state.set(null); return; }
      await this.settings.ready();
      if (destroy.destroyed) return;
      const prefs = this.settings.value();
      const restored = result.value ?? { schemaVersion: 2, activeId: 'principal', workspaces: [blank('principal', 'Principal', prefs)] } as const;
      const preferred = prefs.workspace.startupId;
      const value = preferred && restored.workspaces.some(entry => entry.layout.id === preferred) ? { ...restored, activeId: preferred } : restored;
      this.writable.set(result.status === 'ready');
      this.baseline = JSON.stringify(restored);
      this.visited.set(new Set([value.activeId]));
      this.state.set(result.status === 'ready' ? this.opened(value, value.activeId) : value);
      if ('message' in result) this.status.set(result.message);
      this.schedule();
    }, () => {
      if (destroy.destroyed) return;
      this.state.set({ schemaVersion: 2, activeId: 'principal', workspaces: [] });
      this.status.set('No se pudo cargar el catálogo de workspaces.');
    });
  }

  collectBeforeClose(collect: () => void): void { this.collect = collect; }

  update(id: string, update: (entry: WorkspaceEntry) => WorkspaceEntry): void {
    const current = this.state();
    const entry = current?.workspaces.find(item => item.layout.id === id);
    if (!current || !entry) return;
    const next = update(entry);
    if (JSON.stringify(next) === JSON.stringify(entry)) return;
    this.state.set({ ...current, workspaces: current.workspaces.map(item => item === entry ? next : item) });
    this.schedule();
  }

  record(layout: WorkspaceSnapshot): void { this.update(layout.id, entry => ({ ...entry, layout: { ...layout, name: entry.layout.name } })); }

  activate(id: string): boolean {
    const current = this.state();
    if (!current || this.busy() || this.closing() || !current.workspaces.some(entry => entry.layout.id === id)) return false;
    if (current.activeId === id) return true;
    this.collect();
    const collected = this.state();
    if (!collected) return false;
    this.visited.update(ids => new Set([...ids, id]));
    const selected = { ...collected, activeId: id };
    this.state.set(this.writable() ? this.opened(selected, id) : selected);
    this.schedule();
    return true;
  }

  rename(id: string, name: string): Promise<boolean> {
    return this.updateDetails(id, { name });
  }

  async updateDetails(id: string, patch: { readonly name?: string; readonly favorite?: boolean; readonly icon?: WorkspaceEntry['icon']; readonly root?: { id: string; directory: string } }): Promise<boolean> {
    if (!this.state()?.workspaces.some(entry => entry.layout.id === id)) return false;
    const name = patch.name?.trim();
    if (name !== undefined && (!name || name.length > 120 || /[\u0000-\u001f]/.test(name))) {
      this.status.set('El nombre debe contener entre 1 y 120 caracteres, sin caracteres de control.');
      return false;
    }
    return this.change(value => ({ ...value, workspaces: value.workspaces.map(entry => entry.layout.id === id ? {
      ...entry,
      ...(patch.root ? { projectId: patch.root.id } : {}),
      ...(patch.icon ? { icon: patch.icon } : {}),
      layout: { ...entry.layout, name: name ?? entry.layout.name,
        defaultTerminal: patch.root ? { ...entry.layout.defaultTerminal, cwd: patch.root.directory } : entry.layout.defaultTerminal },
      ...(patch.favorite === undefined ? {} : { navigation: {
        favorite: patch.favorite, lastOpenedAt: entry.navigation?.lastOpenedAt ?? null,
      } }),
    } : entry) }));
  }

  private opened(value: WorkspaceCollection, id: string, lastOpenedAt = Date.now()): WorkspaceCollection {
    return { ...value, workspaces: value.workspaces.map(entry => entry.layout.id === id ? {
      ...entry, navigation: { favorite: entry.navigation?.favorite ?? false, lastOpenedAt },
    } : entry) };
  }

  async create(name: string, project?: { id: string; directory: string }): Promise<boolean> {
    const current = this.state();
    if (!current || !name.trim()) return false;
    if (current.workspaces.length >= this.limit) { this.status.set(`Se admite un máximo de ${this.limit} espacios de trabajo.`); return false; }
    const id = crypto.randomUUID();
    const empty = blank(id, name.trim(), this.settings.value());
    const entry: WorkspaceEntry = project ? {
      ...empty, projectId: project.id,
      layout: { ...empty.layout, defaultTerminal: { ...empty.layout.defaultTerminal, cwd: project.directory } },
    } : empty;
    return this.change(value => ({ ...value, activeId: id, workspaces: [...value.workspaces, entry] }));
  }

  async remove(id: string): Promise<boolean> {
    const current = this.state();
    if (!current || current.workspaces.length < 2 || !current.workspaces.some(entry => entry.layout.id === id)) return false;
    const openedAt = Date.now();
    return this.change(value => {
      const workspaces = value.workspaces.filter(entry => entry.layout.id !== id);
      const next = { ...value, activeId: value.activeId === id ? workspaces[0].layout.id : value.activeId, workspaces };
      return value.activeId === id ? this.opened(next, next.activeId, openedAt) : next;
    }, id);
  }

  private async change(transform: (value: WorkspaceCollection) => WorkspaceCollection, removing?: string): Promise<boolean> {
    if (!this.api || !this.writable() || this.busy() || this.closing()) return false;
    this.busy.set(true);
    clearTimeout(this.timer);
    try {
      await this.pending;
      if (this.closing()) return false;
      this.collect();
      const next = transform(this.state()!);
      const result = await (removing === undefined ? this.api.saveCollection(next) : this.api.removeFromCollection(removing, next));
      if (!result.ok) { this.status.set(result.message); return false; }
      if (removing) this.sessions.remove(removing);
      this.baseline = JSON.stringify(next);
      // Hidden and visible terminals can still emit snapshots during an IPC/dialog.
      this.state.set(transform(this.state()!));
      this.visited.update(ids => new Set([...ids, next.activeId].filter(id => id !== removing)));
      this.status.set('Guardado');
      return true;
    } catch { this.status.set('No se pudo guardar el catálogo.'); return false; }
    finally { this.busy.set(false); this.schedule(); }
  }

  private schedule(): void {
    if (!this.api || !this.writable() || this.busy() || this.closing()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.pending = this.pending.then(async () => {
        if (this.busy() || this.closing()) return;
        const current = this.state();
        const fingerprint = JSON.stringify(current);
        if (!current || fingerprint === this.baseline) return;
        const result = await this.api!.saveCollection(current);
        if (result.ok) this.baseline = fingerprint;
        this.status.set(result.ok ? 'Guardado' : result.message);
      }).catch(() => { this.status.set('No se pudo guardar el catálogo.'); });
    }, 350);
  }

  private finishClose(): void {
    if (!this.api || this.state() === null || this.closing()) return;
    this.closing.set(true);
    clearTimeout(this.timer);
    this.collect();
    const value = this.state();
    const result: Promise<WorkspaceSave> = this.writable() && value ? this.api.finishCollectionClose(value) : this.api.finishClose(null);
    void result.catch(() => { this.status.set('No se pudo guardar al cerrar.'); });
  }
}
