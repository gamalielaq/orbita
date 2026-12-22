import { afterNextRender, Component, effect, DestroyRef, ElementRef, Injector, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { IconButton, ModalPanelDirective, PanelHeader } from 'orbita-ui';
import type { ProjectDirectorySelection } from '../../../../shared/project-api';
import { WORKSPACE_ICONS, type WorkspaceIcon, type WorkspaceEntry } from '../../../../shared/workspace-api';
import { WorkspaceCollectionService } from '../../workspace/workspace-collection.service';
import { workspaceDirectory, workspaceLastOpenedLabel, workspaceProjectCount } from '../../workspace/workspace-presentation';
import { ProjectService } from '../projects/project.service';
import { SettingsService } from '../settings/settings.service';

type WorkspaceFilter = 'all' | 'favorites' | 'active' | 'idle';
type WorkspaceOrder = 'recent' | 'name' | 'favorite';
interface WorkspaceDraft {
  readonly id: string;
  readonly name: string;
  readonly favorite: boolean;
  readonly startup: boolean;
  readonly icon?: WorkspaceIcon;
  readonly root?: ProjectDirectorySelection;
}

@Component({
  selector: 'orbita-workspace-manager',
  imports: [IconButton, ModalPanelDirective, PanelHeader],
  templateUrl: './workspace-manager.html',
  styleUrl: './workspace-manager.scss',
})
export class WorkspaceManager {
  readonly labels = input.required<ReadonlyMap<string, string>>();
  readonly live = input<ReadonlyMap<string, number>>(new Map());
  readonly disabled = input(false);
  readonly createRequested = output<void>();
  protected readonly collection = inject(WorkspaceCollectionService);
  protected readonly settings = inject(SettingsService);
  protected readonly projects = inject(ProjectService);
  private readonly modal = viewChild.required(ModalPanelDirective);
  private readonly searchField = viewChild.required<ElementRef<HTMLInputElement>>('search');
  private readonly injector = inject(Injector);
  private readonly destroy = inject(DestroyRef);
  private readonly alphabetic = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  private readonly now = signal(Date.now());
  private readonly operation = signal(false);
  private readonly baseline = signal<WorkspaceDraft | null>(null);
  protected readonly draft = signal<WorkspaceDraft | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<WorkspaceFilter>('all');
  protected readonly order = signal<WorkspaceOrder>('recent');
  protected readonly message = signal('');
  protected readonly entries = computed(() => this.collection.state()?.workspaces ?? []);
  protected readonly selected = computed(() => this.entries().find(entry => entry.layout.id === this.draft()?.id));
  protected readonly working = computed(() => this.operation() || this.collection.busy() || this.collection.closing() || this.settings.busy());
  protected readonly blocked = computed(() => this.disabled() || this.working() || !this.collection.writable());
  protected readonly dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.baseline()));
  protected readonly validName = computed(() => {
    const name = this.draft()?.name.trim() ?? '';
    return !!name && name.length <= 120 && !/[\u0000-\u001f]/.test(name);
  });
  protected readonly filters = computed(() => {
    const entries = this.entries();
    const active = entries.filter(entry => this.sessions(entry) > 0).length;
    return [
      { id: 'all', label: 'Todos', count: entries.length },
      { id: 'favorites', label: 'Favoritos', count: entries.filter(entry => entry.navigation?.favorite).length },
      { id: 'active', label: 'Activos', count: active },
      { id: 'idle', label: 'Sin actividad', count: entries.length - active },
    ] as const;
  });
  protected readonly matches = computed(() => {
    const term = this.query().trim().toLocaleLowerCase('es');
    return this.entries().filter(entry => {
      if (this.filter() === 'favorites' && !entry.navigation?.favorite) return false;
      if (this.filter() === 'active' && this.sessions(entry) === 0) return false;
      if (this.filter() === 'idle' && this.sessions(entry) > 0) return false;
      return `${this.label(entry)} ${this.path(entry)}`.toLocaleLowerCase('es').includes(term);
    }).sort((a, b) => {
      const name = this.alphabetic.compare(this.label(a), this.label(b));
      if (this.order() === 'name') return name;
      if (this.order() === 'favorite') return Number(!!b.navigation?.favorite) - Number(!!a.navigation?.favorite) || name;
      return (b.navigation?.lastOpenedAt ?? -1) - (a.navigation?.lastOpenedAt ?? -1) || name;
    });
  });

  protected readonly icons = WORKSPACE_ICONS;
  protected readonly pickingIcon = signal(false);
  protected readonly confirming = signal(false);
  protected readonly hiddenDraft = computed(() => this.dirty() && !this.matches().some(entry => entry.layout.id === this.draft()?.id));

  constructor() {
    effect(() => {
      if (!this.modal().isOpen() || this.working() || this.dirty()) return;
      const rows = this.matches();
      const id = this.draft()?.id;
      if (rows[0]?.layout.id !== id && !rows.some(entry => entry.layout.id === id)) this.loadDraft(rows[0]);
    });
  }

  protected requestClose(): void {
    if (this.working()) return;
    if (this.dirty()) {
      this.confirming.set(true);
      afterNextRender(() => this.searchField().nativeElement.closest('dialog')?.querySelector<HTMLButtonElement>('.manager-keep-editing')?.focus(), { injector: this.injector });
      return;
    }
    this.modal().close();
  }

  protected async changeRoot(): Promise<void> {
    if (this.blocked() || this.projects.draft()?.selection || this.projects.busy() || !this.projects.writable()) return;
    this.operation.set(true);
    this.message.set('');
    try {
      const root = await this.projects.pickWorkspaceDirectory();
      if (!root) { this.message.set(this.projects.error()); return; }
      this.draft.update(current => current ? { ...current, root } : null);
      this.message.set('Guardar registra la carpeta si es nueva y cambia la ruta para futuras terminales. No mueve archivos.');
    } finally { this.operation.set(false); this.restoreActionFocus(); }
  }

  open(returnFocus: HTMLElement): void {
    if (this.modal().isOpen() || this.collection.closing()) return;
    this.query.set(''); this.filter.set('all'); this.order.set('recent');
    this.message.set(''); this.now.set(Date.now());
    this.loadDraft(this.entries().find(entry => entry.layout.id === this.collection.state()?.activeId) ?? this.entries()[0]);
    this.modal().open(returnFocus);
  }

  protected closed(): void { this.confirming.set(false); this.pickingIcon.set(false); this.draft.set(null); this.baseline.set(null); this.message.set(''); }
  protected label(entry: WorkspaceEntry): string { return this.labels().get(entry.layout.id) ?? entry.layout.name; }
  protected sessions(entry: WorkspaceEntry): number { return this.live().get(entry.layout.id) ?? 0; }
  protected path(entry: WorkspaceEntry): string {
    return workspaceDirectory(entry, this.projects.projects()) ?? 'Sin ruta asociada';
  }
  protected icon(entry: WorkspaceEntry): string { return entry.icon ?? (entry.projectId ? 'deployed_code' : entry.layout.windows.length ? 'terminal' : 'layers'); }
  protected lastUsed(entry: WorkspaceEntry): string { return workspaceLastOpenedLabel(entry.navigation?.lastOpenedAt, this.now()) || 'Sin registro'; }
  protected projectCount(entry: WorkspaceEntry): number {
    return workspaceProjectCount(entry, this.projects.projects(), this.projects.state()?.catalog.bindings ?? []);
  }

  protected select(entry: WorkspaceEntry): void {
    if (this.working() || entry.layout.id === this.draft()?.id || !this.canLeaveDraft()) return;
    this.message.set(''); this.loadDraft(entry);
  }
  protected edit(patch: Partial<Pick<WorkspaceDraft, 'name' | 'favorite' | 'startup' | 'icon'>>): void {
    if (!this.blocked()) this.draft.update(draft => draft ? { ...draft, ...patch } : null);
  }
  protected discard(): void { if (!this.working()) { this.loadDraft(this.selected()); this.message.set(''); } }
  protected setOrder(value: string): void { if (value === 'recent' || value === 'name' || value === 'favorite') this.order.set(value); }
  protected searchShortcut(event: KeyboardEvent, search: HTMLInputElement): void {
    if (event.key === 'Escape' && this.dirty()) { event.preventDefault(); this.requestClose(); return; }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.key !== '/') return;
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault(); search.focus();
  }

  protected requestCreation(): void {
    if (this.blocked() || !this.collection.canCreate() || !this.canLeaveDraft()) return;
    this.modal().close();
    this.createRequested.emit();
  }

  protected async toggleFavorite(entry: WorkspaceEntry): Promise<void> {
    if (this.blocked() || !this.canLeaveDraft()) return;
    this.operation.set(true); this.message.set('');
    try {
      if (await this.collection.updateDetails(entry.layout.id, { favorite: !entry.navigation?.favorite })) {
        this.loadDraft(this.selected());
        this.message.set('Favorito actualizado.');
      } else this.message.set(this.collection.status() || 'No se pudo actualizar el favorito.');
    } finally { this.operation.set(false); this.restoreActionFocus(); }
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const draft = this.draft(); const baseline = this.baseline();
    if (!draft || !baseline || this.blocked() || !this.validName() || !this.dirty()) return;
    const startupChanged = draft.startup !== baseline.startup;
    if (startupChanged && !this.settings.writable()) { this.message.set('Las preferencias de inicio están en modo de solo lectura.'); return; }
    this.operation.set(true); this.message.set('');
    try {
      const name = draft.name.trim();
      const root = draft.root ? await this.projects.resolveWorkspaceProject(draft.root) : undefined;
      if (draft.root && !root) {
        this.message.set(this.projects.error() || 'Vuelva a seleccionar la carpeta.'); return;
      }
      const detailsChanged = name !== baseline.name || draft.favorite !== baseline.favorite || draft.icon !== baseline.icon || !!draft.root;
      if (detailsChanged && !await this.collection.updateDetails(draft.id, { name, favorite: draft.favorite, icon: draft.icon, root: root ?? undefined })) {
        this.message.set((this.collection.status() || 'No se pudieron guardar los cambios.') + (root ? ' El proyecto sigue registrado.' : '')); return;
      }
      // Catalog and preferences have independent stores. Retain only unsaved preference edits on a partial failure.
      const updated = { ...draft, name, root: undefined };
      this.draft.set(updated);
      this.baseline.set({ ...updated, startup: baseline.startup });
      if (startupChanged) {
        const current = this.settings.value();
        const startupId = draft.startup ? draft.id : current.workspace.startupId === draft.id ? null : current.workspace.startupId;
        if (!await this.settings.save({ ...current, workspace: { ...current.workspace, startupId } })) {
          this.message.set(`${detailsChanged ? 'El nombre y el favorito se guardaron. ' : ''}No se pudo guardar el espacio de inicio: ${this.settings.message()}`);
          return;
        }
      }
      this.loadDraft(this.entries().find(entry => entry.layout.id === draft.id));
      this.message.set('Cambios guardados.');
    } finally { this.operation.set(false); this.restoreActionFocus(); }
  }

  protected async remove(entry: WorkspaceEntry): Promise<void> {
    if (this.blocked() || this.entries().length < 2 || !this.canLeaveDraft()) return;
    this.operation.set(true); this.message.set('');
    try {
      if (!await this.collection.remove(entry.layout.id)) {
        this.message.set(this.collection.status() || 'No se eliminó el espacio.'); return;
      }
      let message = 'Espacio eliminado. Los archivos del proyecto se conservaron.';
      if (this.settings.value().workspace.startupId === entry.layout.id) {
        const current = this.settings.value();
        if (!this.settings.writable() || !await this.settings.save({ ...current, workspace: { ...current.workspace, startupId: null } })) {
          message += ' La preferencia de inicio no se pudo actualizar; el espacio eliminado se ignorará al iniciar.';
        }
      }
      this.loadDraft(this.selected() ?? this.entries().find(item => item.layout.id === this.collection.state()?.activeId) ?? this.entries()[0]);
      this.message.set(message);
    } finally { this.operation.set(false); this.restoreActionFocus(); }
  }

  private canLeaveDraft(): boolean {
    if (!this.dirty()) return true;
    this.message.set('Guarda o descarta los cambios del inspector antes de realizar otra acción.');
    return false;
  }
  private restoreActionFocus(): void {
    if (this.destroy.destroyed) return;
    afterNextRender(() => {
      if (!this.modal().isOpen()) return;
      const search = this.searchField().nativeElement;
      const focused = search.ownerDocument.activeElement;
      if (!focused || focused === search.ownerDocument.body || focused === search.closest('dialog')) search.focus({ preventScroll: true });
    }, { injector: this.injector });
  }
  private loadDraft(entry: WorkspaceEntry | undefined): void {
    this.pickingIcon.set(false); this.confirming.set(false);
    const draft = entry ? { id: entry.layout.id, icon: entry.icon, name: entry.layout.name, favorite: entry.navigation?.favorite ?? false,
      startup: this.settings.value().workspace.startupId === entry.layout.id } : null;
    this.draft.set(draft); this.baseline.set(draft);
  }
}
