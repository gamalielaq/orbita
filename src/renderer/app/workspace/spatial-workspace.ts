import { Component, DestroyRef, ElementRef, Injector, afterNextRender, effect, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { SavedTerminal, WorkspaceSnapshot } from '../../../shared/workspace-api';
import { TerminalService } from '../features/terminal/terminal.service';
import { TerminalSlot, WorkspaceTerminals } from '../features/terminal/workspace-terminals';
import { TerminalProfileEditor } from '../features/terminal/terminal-profile-editor';
import { AgentLaunchDialog, type AgentSelection } from '../features/terminal/agent-launch-dialog';
import type { AgentPanelEntry } from '../features/terminal/agent-panel';
import { AGENTS } from '../../../shared/agent-api';
import { TerminalProfilesService } from '../features/terminal/terminal-profiles.service';
import { TerminalGitContexts } from '../features/terminal/terminal-git.service';
import { terminalDirectoryName } from '../features/terminal/terminal-name';
import { TerminalGitSelector } from '../features/terminal/terminal-git-selector';
import { BUILTIN_PROFILES, isBuiltinProfile, isCustomProfile } from '../../../shared/terminal-profiles';
import { WorkspaceViewport } from './viewport/workspace-viewport';
import { DemoWindowContent } from './windows/demo-window-content';
import { SpatialWindowFrame } from './windows/spatial-window-frame';
import { SpatialWindowManager } from './windows/window-manager';
import { WorkspacePersistence } from './workspace-persistence';
import type { Camera, ScreenPoint } from './spatial/camera';
import type { ResizeEdge } from './windows/window-geometry';

const defaultTerminal: SavedTerminal = { profile: 'auto', cwd: null };

@Component({
  selector: 'spatial-workspace',
  standalone: true,
  imports: [WorkspaceViewport, SpatialWindowFrame, TerminalSlot, TerminalProfileEditor, AgentLaunchDialog, TerminalGitSelector, DemoWindowContent],
  template: `
    <workspace-viewport [worldBounds]="windows.windows()" [outsideResize]="outsideResize" [attr.inert]="loading() || closing() || collectionClosing() || !visible() ? '' : null">
      <div workspace-toolbar class="canvas-controls canvas-creation-toolbar orbita-chrome" [hidden]="headerActions()">
        <button #createButton type="button" [title]="demo ? 'Nueva ventana' : 'Nueva terminal'" (click)="create()"><span class="material-symbols-outlined text-body-sm text-accent" aria-hidden="true">terminal</span><span>{{ demo ? '+ Ventana' : 'Terminal' }}</span></button>
        @if (!demo) {
          @if (initialLayout() && !headerActions()) { <orbita-agent-launch-dialog [defaultProfile]="profile()" [defaultProject]="activeProject()?.id" (launched)="openAgent($event)" /> }
        }
      </div>
      @if (!demo) {
        <section workspace-empty class="workspace-empty-state orbita-chrome" aria-label="Espacio de trabajo vacío">
          <span class="material-symbols-outlined" aria-hidden="true">workspaces</span>
          <h2>{{ initialLayout()?.name ?? workspaceName() }}</h2>
          <p>Tu espacio está listo. Abre una terminal para comenzar.</p>
          <button type="button" class="workspace-empty-terminal" [disabled]="loading() || closing() || collectionClosing()" (click)="create()"><span class="material-symbols-outlined" aria-hidden="true">terminal</span>Abrir terminal</button>
          <p class="workspace-empty-hint">No necesitas asociar un proyecto. Puedes añadirlo después desde Proyectos.</p>
        </section>
      }
      <button workspace-action type="button" [hidden]="demo" [disabled]="choosing()" [attr.title]="directory() ?? 'Usar el directorio personal por defecto'" (click)="chooseDirectory()">Directorio…</button>
      @if (!demo) {
        <select workspace-action class="terminal-profile" aria-label="Shell de nuevas terminales" [value]="profile()" (change)="setProfile($event)">
          <option value="auto" [selected]="profile() === 'auto'">Shell automática</option>
          @for (entry of builtinProfiles; track entry.id) {
            <option [value]="entry.id" [selected]="profile() === entry.id" [disabled]="!!profiles.state() && !profiles.state()?.available?.includes(entry.id)">{{ entry.name }}{{ profiles.state() && !profiles.state()?.available?.includes(entry.id) ? ' · no disponible' : '' }}</option>
          }
          @for (entry of profiles.state()?.catalog?.profiles ?? []; track entry.id) {
            <option [value]="entry.id" [selected]="profile() === entry.id" [disabled]="!profiles.state()?.available?.includes(entry.id)">{{ entry.name }}{{ !profiles.state()?.available?.includes(entry.id) ? ' · no disponible' : '' }}</option>
          }
          @if (missingDefault()) { <option [value]="profile()" [selected]="true" disabled>Perfil eliminado o no disponible</option> }
        </select>
      }
      @if (!demo && initialLayout() && profiles.api) { <orbita-terminal-profile-editor workspace-action /> }
      <span workspace-action class="terminal-directory-error" [hidden]="!directoryError()" role="alert">{{ directoryError() }}</span>
      @for (window of windows.windows(); track window.id) {
        <spatial-window-frame [model]="window" [active]="windows.activeId() === window.id" [minSize]="windows.minSize"
          [displayTitle]="window.kind === 'terminal' ? terminalDisplayName(window.id) : undefined"
          [attr.data-project-id]="projectAssociations().get(window.id) ?? null" [begin]="beginGesture" (activated)="windows.select(window.id)" (closed)="close(window.id)"
          (geometryChange)="windows.setGeometry(window.id, $event)" [presentation]="window.kind === 'terminal' ? terminalChrome(window.id) : undefined"
          (focusContent)="focusTerminal(window.id)">
          <orbita-terminal-git-selector window-header-git [context]="window.kind === 'terminal' ? terminalGitContext(window.id) : undefined" />
          @if (window.kind === 'terminal') {
            @for (config of [configFor(window.id)]; track config) {
              <orbita-terminal-slot [windowId]="window.id" [workspaceId]="initialLayout()?.id" [visible]="visible()" [projectId]="projectTargets().get(window.id)?.id" [worktree]="projectTargets().get(window.id)?.worktree" [configuration]="config" [requireStart]="restoredCustom().has(window.id)" [canAutoFocus]="isActive"
                (configurationChange)="setConfiguration(window.id, $event)" />
            }
          } @else {
            <workspace-demo-window-content />
          }
        </spatial-window-frame>
      }
    </workspace-viewport>
  `,
})
export class SpatialWorkspace {
  private readonly gitContexts = inject(TerminalGitContexts);
  private terminalDirectoryContext(frameId: string) {
    const space = this.initialLayout()?.id ?? 'principal';
    return this.gitContexts.entries().find(context => context.workspaceId === space && context.frameId === frameId);
  }
  protected terminalGitContext(frameId: string) {
    const context = this.terminalDirectoryContext(frameId);
    return context?.snapshot() ? context : undefined;
  }
  protected terminalDisplayName(frameId: string): string {
    const space = this.initialLayout()?.id ?? 'principal';
    const cwd = this.terminalDirectoryContext(frameId)?.cwd() ?? this.gitContexts.lastDirectory(space, frameId) ?? this.configFor(frameId).cwd;
    return cwd ? terminalDirectoryName(cwd) : 'Iniciando';
  }
  readonly unavailable = output<string>();
  readonly associationCleared = output<string>();
  readonly initialLayout = input<WorkspaceSnapshot>();
  readonly headerActions = input(false);
  readonly activeProject = input<{ readonly id: string; readonly directory: string }>();
  readonly selectedGitDirectory = input<string | null>(null);
  readonly visible = input(true);
  readonly collectionClosing = input(false);
  readonly snapshotChanged = output<WorkspaceSnapshot>();
  readonly projectAssociations = input<ReadonlyMap<string, string>>(new Map());
  protected readonly projectTargets = signal<ReadonlyMap<string, { id: string; worktree?: string }>>(new Map());
  workspaceId(): string { return this.workspace.id; }
  openProjectTerminal(projectId: string, directory: string, worktree?: string): void { this.create(projectId, directory, worktree); }
  workspaceName(): string { return this.workspace.name; }
  terminalCount(): number { return this.windows.windows().filter(window => window.kind === 'terminal').length; }
  liveTerminalCount(): number { return this.terminals().filter(view => view.headerState().running).length; }
  agentEntries(): readonly AgentPanelEntry[] {
    return this.terminals().flatMap(slot => {
      const state = slot.agentState();
      const frame = this.windows.get(slot.windowId());
      return state && frame ? [{ ...state, windowId: frame.id, title: frame.title, selected: this.windows.activeId() === frame.id }] : [];
    });
  }
  focusAgent(id: string): void {
    if (!this.ready() || !this.terminals().some(slot => slot.windowId() === id && slot.agentState())) return;
    this.windows.select(id);
    this.focusAfterRender(id);
  }
  openTerminal(): void { this.create(); }
  ready(): boolean { return !this.loading() && !this.closing() && !this.collectionClosing() && this.visible(); }
  terminalProfile(): SavedTerminal['profile'] { return this.profile(); }
  focusViewport(): void { this.viewport().focus(); }
  restoreFocus(): void { this.focusCurrent(this.windows.activeId()); }
  resetViewport(): void { this.viewport().resetViewport(); }
  protected readonly demo = location.search === '?workspace-demo=1';
  protected readonly windows = new SpatialWindowManager({ width: 200, height: 145 }, this.demo ? { width: 340, height: 250 } : { width: 800, height: 420 });
  protected readonly directory = signal<string | undefined>(undefined);
  protected readonly profile = signal<SavedTerminal['profile']>('auto');
  protected readonly restoredCustom = signal<ReadonlySet<string>>(new Set());
  protected readonly profiles = inject(TerminalProfilesService);
  protected readonly builtinProfiles = (['pwsh', 'powershell', 'cmd', 'gitbash'] as const).map(id => ({ id, name: BUILTIN_PROFILES[id] }));
  protected missingDefault(): boolean {
    const id = this.profile();
    return isCustomProfile(id) && !this.profiles.state()?.catalog.profiles.some(item => item.id === id);
  }
  protected readonly choosing = signal(false);
  protected readonly directoryError = signal('');
  private readonly configurations = signal<ReadonlyMap<string, SavedTerminal>>(new Map());
  private readonly service = inject(TerminalService);
  private readonly persistence = inject(WorkspacePersistence);
  protected readonly loading = signal(!this.demo && this.persistence.available);
  protected readonly closing = this.persistence.closing;
  private readonly viewport = viewChild.required(WorkspaceViewport);
  private readonly frames = viewChildren(SpatialWindowFrame);
  private readonly terminals = viewChildren(TerminalSlot);
  private readonly createButton = viewChild.required<ElementRef<HTMLButtonElement>>('createButton');
  private readonly injector = inject(Injector);
  private readonly sessions = inject(WorkspaceTerminals);
  private sequence = 0;

  private nextTerminalTitle(): string {
    const titles = new Set(this.windows.windows().map(frame => frame.title));
    let number = 1;
    while (titles.has('Terminal ' + number)) number++;
    return 'Terminal ' + number;
  }
  private workspace = { id: 'principal', name: 'Principal' };

  constructor() {
    // Only update the default for future terminals. Existing PTYs keep their own cwd.
    effect(() => {
      const root = this.initialLayout()?.defaultTerminal.cwd;
      if (root !== undefined && this.headerActions()) this.directory.set(root ?? undefined);
    });
    if (!this.loading()) return;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const initial = this.initialLayout();
      if (initial) {
        this.restore(initial);
        if (!this.profiles.state()) void this.profiles.refresh();
        this.loading.set(false);
        if (initial.activeId && this.visible()) this.focusAfterRender(initial.activeId);
        return;
      }
      const remove = this.persistence.watchClose(() => this.snapshot(true));
      destroy.onDestroy(() => { remove(); this.persistence.cancelPending(); });
      void this.persistence.load().then(result => {
        if (destroy.destroyed) return;
        const saved = 'snapshot' in result ? result.snapshot : null;
        if (saved) this.restore(saved);
        this.persistence.initialize(result, this.snapshot());
        this.loading.set(false);
        if (saved?.activeId) this.focusAfterRender(saved.activeId);
      });
    });
    effect(() => {
      if (this.loading()) return;
      this.viewport().camera(); this.windows.windows(); this.windows.activeId();
      this.configurations(); this.profile(); this.directory();
      if (this.initialLayout()) {
        const value = this.snapshot();
        untracked(() => this.snapshotChanged.emit(value));
      } else this.persistence.schedule(() => this.snapshot());
    });
  }

  private restore(saved: WorkspaceSnapshot): void {
    this.workspace = { id: saved.id, name: saved.name };
    this.profile.set(saved.defaultTerminal.profile);
    this.directory.set(saved.defaultTerminal.cwd ?? undefined);
    this.configurations.set(new Map(saved.windows.map(window => [window.id, window.terminal])));
    this.restoredCustom.set(new Set(saved.windows.filter(window => window.terminal.agent || isCustomProfile(window.terminal.profile)).map(window => window.id)));
    this.windows.restore(saved.windows, saved.activeId);
    this.viewport().restoreCamera(saved.camera);
  }

  currentSnapshot(): WorkspaceSnapshot | undefined { return this.loading() ? undefined : this.snapshot(true); }

  private snapshot(final = false): WorkspaceSnapshot {
    const camera = final ? this.viewport().snapshotCamera() : this.viewport().camera();
    const windows = this.windows.windows().filter(window => window.kind === 'terminal').map(window => ({
      id: window.id, title: window.title, kind: 'terminal' as const, x: window.x, y: window.y, width: window.width,
      height: window.height, order: window.order, terminal: this.configFor(window.id),
    }));
    return { schemaVersion: 1, ...this.workspace, camera, activeId: this.windows.activeId(),
      defaultTerminal: { profile: this.profile(), cwd: this.directory() ?? null }, windows };
  }

  protected setProfile(event: Event): void {
    const profile = (event.target as HTMLSelectElement).value;
    if (profile === 'auto' || isBuiltinProfile(profile) || isCustomProfile(profile)) this.profile.set(profile);
  }

  protected configFor(id: string): SavedTerminal { return this.configurations().get(id) ?? defaultTerminal; }

  protected setConfiguration(id: string, config: SavedTerminal): void {
    if (this.configurations().has(id)) this.sessions.close(this.initialLayout()?.id ?? '', id);
    if (this.restoredCustom().has(id)) this.restoredCustom.update(ids => new Set([...ids].filter(value => value !== id)));
    if (this.projectTargets().has(id) || this.projectAssociations().has(id)) {
      this.projectTargets.update(current => { const next = new Map(current); next.delete(id); return next; });
      this.associationCleared.emit(id);
    }
    this.configurations.update(current => new Map(current).set(id, config));
    this.focusAfterRender(id);
  }

  protected readonly beginGesture = () => this.viewport().beginWorldInteraction();
  protected readonly outsideResize = (point: ScreenPoint, camera: Camera, start?: PointerEvent): string | undefined => {
    let match: { frame: SpatialWindowFrame; edge: ResizeEdge; order: number } | undefined;
    for (const frame of this.frames()) {
      const model = frame.model();
      if (match && model.order <= match.order) continue;
      const edge = frame.outsideResizeAt(point, camera);
      if (edge) match = { frame, edge, order: model.order };
    }
    if (!match) return undefined;
    if (start) match.frame.startOutsideResize(start, match.edge);
    return `${match.edge}-resize`;
  };
  protected readonly isActive = (id: string) => this.visible() && this.windows.activeId() === id;
  protected terminalChrome(id: string) { return this.terminals().find(view => view.windowId() === id)?.headerState() ?? { icon: 'terminal', status: 'Iniciando' }; }
  protected focusTerminal(id: string): void { this.terminals().find(view => view.windowId() === id)?.focus(); }
  protected async chooseDirectory(): Promise<void> {
    if (this.choosing()) return;
    this.choosing.set(true);
    this.directoryError.set('');
    try {
      const result = await this.service.api?.chooseDirectory();
      if (!result) this.directoryError.set('Selector no disponible.');
      else if (!result.ok) this.directoryError.set(result.error.message);
      else if (result.value !== null) this.directory.set(result.value);
    } catch { this.directoryError.set('No se pudo abrir el selector.'); }
    finally { this.choosing.set(false); }
  }

  protected create(projectId?: string, projectDirectory?: string, worktree?: string): void {
    if (this.loading() || this.closing() || this.collectionClosing() || !this.visible()) return;
    const selectedGitDirectory = this.selectedGitDirectory();
    if (!projectId && !selectedGitDirectory) {
      projectId = this.activeProject()?.id;
      projectDirectory = this.activeProject()?.directory;
    }
    const window = this.windows.create(this.demo ? 'demo' : 'terminal', this.demo ? 'Ventana ' + ++this.sequence : this.nextTerminalTitle(), this.viewport().visibleWorld());
    if (this.demo) this.focusAfterRender(window.id);
    else {
      this.setConfiguration(window.id, { cwd: projectId ? projectDirectory ?? null : selectedGitDirectory ?? this.directory() ?? null, profile: this.profile() });
      if (projectId) this.projectTargets.update(current => new Map(current).set(window.id, { id: projectId, worktree }));
    }
  }

  openAgent(selection: AgentSelection): void {
    if (this.loading() || this.collectionClosing() || !this.visible()) return;
    const window = this.windows.create('terminal', `${AGENTS[selection.agent]} · CLI`, this.viewport().visibleWorld());
    this.setConfiguration(window.id, { profile: selection.profile, cwd: selection.projectId ? null : this.directory() ?? null, agent: selection.agent });
    if (selection.projectId) this.projectTargets.update(current => new Map(current).set(window.id, { id: selection.projectId!, worktree: selection.worktree }));
  }

  protected close(id: string): void {
    const restoreFocus = this.frames().find(frame => frame.model().id === id)?.containsFocus();
    this.sessions.close(this.initialLayout()?.id ?? '', id);
    this.windows.close(id);
    if (this.projectTargets().has(id) || this.projectAssociations().has(id)) this.associationCleared.emit(id);
    this.projectTargets.update(current => { const next = new Map(current); next.delete(id); return next; });
    this.configurations.update(current => { const next = new Map(current); next.delete(id); return next; });
    if (this.restoredCustom().has(id)) this.restoredCustom.update(ids => new Set([...ids].filter(value => value !== id)));
    if (restoreFocus) this.focusAfterRender(this.windows.activeId());
  }

  private focusAfterRender(id: string | null): void {
    afterNextRender(() => this.focusCurrent(id), { injector: this.injector });
  }

  private focusCurrent(id: string | null): void {
      if (!this.visible() || this.windows.activeId() !== id) return;
      if (id) {
        if (!this.terminals().find(view => view.windowId() === id)?.focus()) this.frames().find(frame => frame.model().id === id)?.focusFrame();
      }
      else if (this.headerActions()) this.viewport().focus();
      else this.createButton().nativeElement.focus({ preventScroll: true });
  }
}
