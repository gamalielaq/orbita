import { Component, inject, computed, ElementRef, input, signal, output, viewChild } from '@angular/core';
import { IconButton, ModalPanelDirective, PanelHeader, PopoverDirective } from 'orbita-ui';
import type { Project, ProjectBinding, ProjectObservation } from '../../../shared/project-api';
import type { WorkspaceCollection, WorkspaceEntry } from '../../../shared/workspace-api';
import { WORKSPACE_LIMIT } from '../../../shared/workspace-api';
import { workspaceDirectory, workspaceLastOpenedLabel, workspaceProjectCount } from './workspace-presentation';

import { SettingsService } from '../features/settings/settings.service';

type WorkspaceFilter = 'all' | 'active' | 'favorites';
interface WorkspaceGroup {
  readonly kind: 'favorite' | 'recent' | 'all';
  readonly label: string;
  readonly entries: readonly WorkspaceEntry[];
}

@Component({
  selector: 'orbita-workspace-switcher', standalone: true, imports: [IconButton, ModalPanelDirective, PanelHeader, PopoverDirective],
  templateUrl: './workspace-switcher.html',
  styleUrl: './workspace-switcher.scss',
})
export class WorkspaceSwitcher {
  readonly projects = input.required<readonly Project[]>();
  readonly projectBindings = input<readonly ProjectBinding[]>([]);
  readonly countedProject = input<string | null>(null);
  readonly worktreeCount = input<number>();
  protected readonly projectById = computed(() => new Map(this.projects().map(project => [project.id, project])));
  private readonly launcher = viewChild.required<ElementRef<HTMLDialogElement>>('launcher');
  private readonly modal = viewChild.required(ModalPanelDirective);
  readonly name = input.required<string>();
  readonly collection = input.required<WorkspaceCollection>();
  readonly busy = input(false);
  readonly writable = input(true);
  readonly live = input<ReadonlyMap<string, number>>(new Map());
  readonly activated = output<string>();
  readonly labels = input.required<ReadonlyMap<string, string>>();
  readonly folderEnabled = input.required<boolean>();
  readonly create = output<'folder' | 'blank' | {projectId: string}>();
  readonly manageRequested = output<HTMLElement>();

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly popover = viewChild.required(PopoverDirective);
  private readonly alphabetic = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  private readonly now = signal(Date.now());
  protected readonly workspaceQuery = signal('');
  protected readonly filter = signal<WorkspaceFilter>('all');
  protected readonly workspaceLimit = WORKSPACE_LIMIT;
  protected readonly activeCount = computed(() => this.collection().workspaces.filter(entry => (this.live().get(entry.layout.id) ?? 0) > 0).length);
  protected readonly workspaceMatches = computed(() => {
    const query = this.workspaceQuery().trim().toLocaleLowerCase('es');
    return this.collection().workspaces.filter(entry => {
      if (this.filter() === 'active' && !(this.live().get(entry.layout.id) ?? 0)) return false;
      if (this.filter() === 'favorites' && !entry.navigation?.favorite) return false;
      const name = this.labels().get(entry.layout.id) ?? entry.layout.name;
      const directory = workspaceDirectory(entry, this.projects()) ?? '';
      return `${name} ${directory}`.toLocaleLowerCase('es').includes(query);
    });
  });
  protected readonly groups = computed<readonly WorkspaceGroup[]>(() => {
    const entries = this.workspaceMatches();
    const compare = (a: WorkspaceEntry, b: WorkspaceEntry) => this.alphabetic.compare(
      this.labels().get(a.layout.id) ?? a.layout.name, this.labels().get(b.layout.id) ?? b.layout.name);
    const favorites = entries.filter(entry => entry.navigation?.favorite).sort(compare);
    if (this.filter() === 'favorites') return [{ kind: 'favorite', label: 'Favoritos', entries: favorites }];
    const recent = entries.filter(entry => !entry.navigation?.favorite && entry.navigation?.lastOpenedAt !== null && entry.navigation?.lastOpenedAt !== undefined)
      .sort((a, b) => (b.navigation?.lastOpenedAt ?? 0) - (a.navigation?.lastOpenedAt ?? 0) || compare(a, b)).slice(0, 2);
    const featured = new Set([...favorites, ...recent].map(entry => entry.layout.id));
    const groups: WorkspaceGroup[] = [
      { kind: 'favorite', label: 'Favoritos', entries: favorites },
      { kind: 'recent', label: 'Recientes', entries: recent },
      { kind: 'all', label: 'Todos los espacios', entries: entries.filter(entry => !featured.has(entry.layout.id)).sort(compare) },
    ];
    return groups.filter(group => group.entries.length > 0);
  });

  protected selectorOpened(): void {
    this.workspaceQuery.set('');
    this.filter.set('all');
    this.now.set(Date.now());
  }

  protected openedLabel(entry: WorkspaceEntry): string {
    return workspaceLastOpenedLabel(entry.navigation?.lastOpenedAt, this.now());
  }

  protected directory(entry: WorkspaceEntry): string { return workspaceDirectory(entry, this.projects()) ?? 'Sin proyecto'; }
  protected projectCount(entry: WorkspaceEntry): number { return workspaceProjectCount(entry, this.projects(), this.projectBindings()); }

  readonly observations = input<readonly ProjectObservation[]>([]);
  protected readonly available = computed(() => new Set(this.observations()
    .filter(item => item.availability === 'available').map(item => item.id)));
  protected readonly settings = inject(SettingsService);
  readonly newName = signal('');
  protected readonly invalidName = computed(() => this.newName().length > 120 || /[\x00-\x1f]/.test(this.newName()));
  readonly duplicate = signal<Project | null>(null);
  readonly createSeparate = output<Project>();
  protected readonly existing = computed(() => this.collection().workspaces.filter(item => this.directory(item) === this.duplicate()?.directory));
  protected readonly favorites = computed(() => new Set(this.settings.value().workspace.favoriteProjects));
  readonly feedback = signal('');
  protected async favorite(id: string): Promise<void> {
    const prefs = this.settings.value();
    const ids = new Set(this.projects().filter(project => this.favorites().has(project.id)).map(project => project.id));
    if (!ids.delete(id)) ids.add(id);
    const ok = await this.settings.save({ ...prefs, workspace: { ...prefs.workspace, favoriteProjects: [...ids] } });
    this.feedback.set(ok ? '' : this.settings.message() || 'No se pudo guardar el favorito.');
  }
  protected readonly query = signal('');
  protected readonly matches = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.projects().filter(item => `${item.name} ${item.directory}`.toLowerCase().includes(term));
  });

  protected readonly projectGroups = computed(() => {
    const candidates = this.matches();
    const latest = this.settings.value().workspace.recentProjects ?? [];
    const favorites = candidates.filter(item => this.favorites().has(item.id));
    const recent = latest.flatMap(id => candidates.filter(item => item.id === id && !this.favorites().has(id))).slice(0,3);
    const featured = new Set([...favorites, ...recent]);
    return [
      { title: 'Favoritos', items: favorites },
      { title: 'Recientes', items: recent },
      { title: 'Proyectos registrados', items: candidates.filter(item => !featured.has(item)) },
    ].filter(group => group.items.length);
  });

  protected navigate(event: KeyboardEvent, search: HTMLInputElement): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.key === '/' && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault();
      search.focus();
      return;
    }
    const rows = Array.from(this.launcher().nativeElement.querySelectorAll<HTMLButtonElement>('.library li .open-project:enabled'));
    if (event.key === 'Enter' && event.target === search) {
      event.preventDefault();
      rows[0]?.click();
      return;
    }
    if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      (event.target !== search && !rows.includes(event.target as HTMLButtonElement))) return;
    event.preventDefault();
    const index = rows.findIndex(row => row === event.target);
    if (event.key === 'ArrowUp') (index === 0 ? search : rows.at(index < 0 ? -1 : index - 1))?.focus();
    else (rows[index + 1] ?? search).focus();
  }

  close(): void {
    this.popover().close();
    this.modal().close();
  }

  show(): void {
    if (!this.busy()) this.popover().open();
  }

  startCreation(): void {
    if (this.busy() || !this.writable() || this.collection().workspaces.length >= this.workspaceLimit) return;
    this.popover().close();
    this.newName.set(''); this.duplicate.set(null); this.feedback.set('');
    this.query.set('');
    this.modal().open(this.trigger().nativeElement);
  }

  protected manage(): void {
    if (this.busy()) return;
    this.popover().close();
    this.manageRequested.emit(this.trigger().nativeElement);
  }

  protected back(): void {
    this.modal().close();
    this.popover().open().element.querySelector<HTMLButtonElement>('.workspace-new')?.focus();
  }
}
