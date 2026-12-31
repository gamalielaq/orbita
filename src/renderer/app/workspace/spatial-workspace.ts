import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, effect, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { SavedPane, SavedTerminal, WorkspaceSnapshot } from '../../../shared/workspace-api';
import { TERMINAL_VIEW_LIMIT, WORKSPACE_PANE_LIMIT, WORKSPACE_WINDOW_LIMIT } from '../../../shared/workspace-api';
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
import { bindPaneResize, canSplitPane, displayedPaneRatio, findPane, paneKeyboardRatio, paneLayoutFitsStorage, paneLeaves, paneMinimumSize, paneResizeLimits, paneSizeAt, removePane, resizePane, splitPane, withPaneTerminals, type PaneSize, type PaneSplit } from './windows/pane-tree';
import { WorkspacePersistence } from './workspace-persistence';
import type { Camera, ScreenPoint } from './spatial/camera';
import type { ResizeEdge } from './windows/window-geometry';

const defaultTerminal: SavedTerminal = { profile: 'auto', cwd: null };

@Component({
  selector: 'spatial-workspace',
  standalone: true,
  imports: [NgTemplateOutlet, WorkspaceViewport, SpatialWindowFrame, TerminalSlot, TerminalProfileEditor, AgentLaunchDialog, TerminalGitSelector, DemoWindowContent],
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
      <ng-template #paneTree let-node let-frameId="frameId">
        @if (node.kind === 'split') {
          <div #paneBounds class="terminal-pane-split" [class.vertical]="node.axis === 'vertical'" [class.horizontal]="node.axis === 'horizontal'" [attr.data-split-id]="node.id" [attr.data-pane-node-id]="node.id">
            <div class="terminal-pane-branch" [style.flex-grow]="paneRatio(node)" [style.min-width.px]="paneMinimumSize(node.first).width" [style.min-height.px]="paneMinimumSize(node.first).height"><ng-container [ngTemplateOutlet]="paneTree" [ngTemplateOutletContext]="{ $implicit: node.first, frameId: frameId }" /></div>
            <div class="terminal-pane-divider" role="separator" tabindex="0" [attr.aria-label]="node.axis === 'vertical' ? 'Redimensionar paneles laterales' : 'Redimensionar paneles apilados'"
              title="Flechas para redimensionar; Inicio/Fin para los límites; Escape para cancelar el arrastre"
              [attr.aria-orientation]="node.axis === 'vertical' ? 'vertical' : 'horizontal'" [attr.aria-valuemin]="paneLimits(node).min * 100" [attr.aria-valuemax]="paneLimits(node).max * 100" [attr.aria-valuenow]="paneRatio(node) * 100"
              (pointerdown)="beginPaneResize(frameId, node.id, node.axis, node.ratio, $event)" (keydown)="keyPaneResize(frameId, node.id, node.axis, node.ratio, $event)"></div>
            <div class="terminal-pane-branch" [style.flex-grow]="1 - paneRatio(node)" [style.min-width.px]="paneMinimumSize(node.second).width" [style.min-height.px]="paneMinimumSize(node.second).height"><ng-container [ngTemplateOutlet]="paneTree" [ngTemplateOutletContext]="{ $implicit: node.second, frameId: frameId }" /></div>
          </div>
        } @else {
          <section #paneBounds class="terminal-pane" [class.is-active-pane]="activePaneId(frameId) === node.id" [attr.data-pane-id]="node.id" [attr.data-pane-node-id]="node.id" (pointerdown)="selectPane(frameId, node.id)" (focusin)="selectPane(frameId, node.id)">
            <header class="terminal-pane-header">
              <h3 class="terminal-pane-grip" (pointerdown)="startPaneMove(frameId, node.id, $event)"><span class="material-symbols-outlined" aria-hidden="true">terminal</span><span class="terminal-pane-name">{{ terminalDisplayName(node.id) }}</span></h3>
              <div class="terminal-pane-actions">
                <button type="button" class="terminal-pane-action" title="Dividir verticalmente" aria-label="Dividir verticalmente" [disabled]="!canSplit(node.id, 'vertical')" (click)="splitTerminal(frameId, node.id, 'vertical')"><span class="material-symbols-outlined" aria-hidden="true">vertical_split</span></button>
                <button type="button" class="terminal-pane-action" title="Dividir horizontalmente" aria-label="Dividir horizontalmente" [disabled]="!canSplit(node.id, 'horizontal')" (click)="splitTerminal(frameId, node.id, 'horizontal')"><span class="material-symbols-outlined" aria-hidden="true">horizontal_split</span></button>
                <orbita-terminal-git-selector [context]="terminalGitContext(node.id)" />
                @if (terminalChrome(node.id).status; as status) { <span class="terminal-pane-status" [class.is-running]="terminalChrome(node.id).running">{{ status }}</span> }
                <button type="button" class="terminal-pane-action terminal-pane-close" [attr.aria-label]="'Cerrar ' + terminalDisplayName(node.id)" title="Cerrar" (click)="closePane(frameId, node.id)"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
              </div>
            </header>
            @if (terminalDirectoryContext(node.id)?.switching()) { <div class="terminal-pane-git-progress" aria-hidden="true"></div> }
            <div class="terminal-pane-body">
              @for (config of [configFor(node.id)]; track config) {
                <orbita-terminal-slot [windowId]="node.id" [workspaceId]="initialLayout()?.id" [visible]="visible()" [projectId]="projectTargets().get(node.id)?.id" [worktree]="projectTargets().get(node.id)?.worktree" [configuration]="config" [requireStart]="restoredCustom().has(node.id)" [forceDirectory]="true" [splitFrom]="splitSources().get(node.id)" [canAutoFocus]="isActive" (configurationChange)="setConfiguration(node.id, $event)" />
              }
            </div>
          </section>
        }
      </ng-template>
      @for (window of windows.windows(); track window.id) {
        <spatial-window-frame [model]="window" [active]="windows.activeId() === window.id" [minSize]="windows.minSize"
          [displayTitle]="window.kind === 'terminal' ? hasPanes(window.id) ? paneCount(window.id) + ' terminales' : terminalDisplayName(singlePaneId(window.id)) : undefined"
          [closeLabel]="hasPanes(window.id) ? 'Cerrar panel ' + terminalDisplayName(activePaneId(window.id)) : undefined"
          [gitSwitching]="window.kind === 'terminal' && !hasPanes(window.id) && !!terminalDirectoryContext(singlePaneId(window.id))?.switching()"
          [paneLayout]="hasPanes(window.id)" [attr.data-project-id]="projectAssociations().get(window.id) ?? null" [begin]="beginGesture" (activated)="windows.select(window.id)" (closed)="closeActivePane(window.id)"
          (geometryChange)="windows.setGeometry(window.id, $event)" [presentation]="window.kind === 'terminal' ? hasPanes(window.id) ? paneChrome : terminalChrome(singlePaneId(window.id)) : undefined"
          (focusContent)="focusTerminal(window.id)">
          <div window-header-actions class="terminal-header-split-actions" [hidden]="window.kind !== 'terminal' || hasPanes(window.id)">
            <button type="button" title="Dividir verticalmente" aria-label="Dividir verticalmente" [disabled]="!canSplit(singlePaneId(window.id), 'vertical')" (click)="splitTerminal(window.id, singlePaneId(window.id), 'vertical')"><span class="material-symbols-outlined" aria-hidden="true">vertical_split</span></button>
            <button type="button" title="Dividir horizontalmente" aria-label="Dividir horizontalmente" [disabled]="!canSplit(singlePaneId(window.id), 'horizontal')" (click)="splitTerminal(window.id, singlePaneId(window.id), 'horizontal')"><span class="material-symbols-outlined" aria-hidden="true">horizontal_split</span></button>
          </div>
          <orbita-terminal-git-selector window-header-git [context]="window.kind === 'terminal' && !hasPanes(window.id) ? terminalGitContext(singlePaneId(window.id)) : undefined" />
          @if (window.kind === 'terminal') {
            @if (hasPanes(window.id)) {
              <div class="terminal-pane-canvas" [style.min-width.px]="paneMinimumSize(paneTreeFor(window.id)).width" [style.min-height.px]="paneMinimumSize(paneTreeFor(window.id)).height">
                <ng-container [ngTemplateOutlet]="paneTree" [ngTemplateOutletContext]="{ $implicit: paneTreeFor(window.id), frameId: window.id }" />
              </div>
            }
            @else {
              <div #paneBounds class="terminal-single-pane" [attr.data-pane-node-id]="singlePaneId(window.id)">
              @for (config of [configFor(singlePaneId(window.id))]; track config) {
                <orbita-terminal-slot [windowId]="singlePaneId(window.id)" [workspaceId]="initialLayout()?.id" [visible]="visible()" [projectId]="projectTargets().get(singlePaneId(window.id))?.id" [worktree]="projectTargets().get(singlePaneId(window.id))?.worktree" [configuration]="config" [requireStart]="restoredCustom().has(singlePaneId(window.id))" [forceDirectory]="singlePaneId(window.id) !== window.id" [splitFrom]="splitSources().get(singlePaneId(window.id))" [canAutoFocus]="isActive"
                  (configurationChange)="setConfiguration(singlePaneId(window.id), $event)" />
              }
              </div>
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
  protected readonly paneMinimumSize = paneMinimumSize;
  protected readonly paneChrome = { icon: 'terminal' };
  private readonly gitContexts = inject(TerminalGitContexts);
  private readonly paneTrees = signal<ReadonlyMap<string, SavedPane>>(new Map());
  private readonly activePanes = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly splitSources = signal<ReadonlyMap<string, string>>(new Map());
  private readonly paneBounds = viewChildren<ElementRef<HTMLElement>>('paneBounds');
  private readonly paneSizes = signal<ReadonlyMap<string, PaneSize>>(new Map());
  private paneResizeCleanup?: () => void;
  private resizingPane?: { frameId: string; splitId: string; divider: HTMLElement };
  protected paneLimits(node: PaneSplit): { min: number; max: number } {
    const size = this.paneSizes().get(node.id) ?? paneMinimumSize(node);
    return paneResizeLimits(node, node.axis === 'vertical' ? size.width : size.height);
  }
  protected paneRatio(node: PaneSplit): number {
    const { min, max } = this.paneLimits(node);
    return Math.max(min, Math.min(max, node.ratio));
  }
  protected paneTreeFor(frameId: string): SavedPane {
    return this.paneTrees().get(frameId) ?? { kind: 'terminal', id: frameId, terminal: this.configFor(frameId) };
  }
  protected hasPanes(frameId: string): boolean { return this.paneTreeFor(frameId).kind === 'split'; }
  protected paneCount(frameId: string): number { return paneLeaves(this.paneTreeFor(frameId)).length; }
  protected singlePaneId(frameId: string): string { return paneLeaves(this.paneTreeFor(frameId))[0]?.id ?? frameId; }
  protected activePaneId(frameId: string): string {
    const leaves = paneLeaves(this.paneTreeFor(frameId));
    return leaves.find(pane => pane.id === this.activePanes().get(frameId))?.id ?? leaves[0]?.id ?? frameId;
  }
  private ownerWindow(paneId: string): string | undefined {
    return this.windows.windows().find(frame => frame.kind === 'terminal' && paneLeaves(this.paneTreeFor(frame.id)).some(pane => pane.id === paneId))?.id;
  }
  protected terminalDirectoryContext(frameId: string) {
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
  terminalCount(): number { return this.windows.windows().filter(window => window.kind === 'terminal').reduce((count, window) => count + this.paneCount(window.id), 0); }
  liveTerminalCount(): number { return this.terminals().filter(view => view.headerState().running).length; }
  agentEntries(): readonly AgentPanelEntry[] {
    return this.terminals().flatMap(slot => {
      const id = slot.paneId();
      if (!id) return [];
      const state = slot.agentState();
      const frame = this.windows.get(this.ownerWindow(id) ?? '');
      return state && frame ? [{ ...state, windowId: id, title: frame.title, selected: this.windows.activeId() === frame.id && this.activePaneId(frame.id) === id }] : [];
    });
  }
  focusAgent(id: string): void {
    if (!this.ready() || !this.terminalSlot(id)?.agentState()) return;
    const frameId = this.ownerWindow(id);
    if (!frameId) return;
    this.activePanes.update(current => new Map(current).set(frameId, id));
    this.windows.select(frameId);
    this.focusAfterRender(frameId);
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
  private readonly destroyRef = inject(DestroyRef);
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
    this.destroyRef.onDestroy(() => this.paneResizeCleanup?.());
    effect(onCleanup => {
      const elements = this.paneBounds().map(ref => ref.nativeElement);
      const measure = () => {
        const resizing = this.resizingPane?.divider.parentElement;
        if (resizing && (!resizing.clientWidth || !resizing.clientHeight)) this.paneResizeCleanup?.();
        this.paneSizes.update(current => {
          const next = new Map<string, PaneSize>();
          let changed = current.size !== elements.length;
          for (const element of elements) {
            const id = element.dataset['paneNodeId'];
            if (!id) continue;
            const previous = current.get(id);
            const size = element.clientWidth > 0 && element.clientHeight > 0
              ? { width: element.clientWidth, height: element.clientHeight } : previous;
            if (size) next.set(id, size);
            if (previous?.width !== size?.width || previous?.height !== size?.height) changed = true;
          }
          return changed ? next : current;
        });
      };
      const observer = new ResizeObserver(measure);
      for (const element of elements) observer.observe(element);
      untracked(measure);
      onCleanup(() => observer.disconnect());
    });
    effect(() => {
      const ready = this.ready();
      const frames = this.windows.windows();
      const trees = this.paneTrees();
      const elements = this.paneBounds();
      const resize = this.resizingPane;
      if (resize && (!ready || !frames.some(frame => frame.id === resize.frameId) ||
          !findPane(trees.get(resize.frameId) ?? this.paneTreeFor(resize.frameId), resize.splitId) ||
          !resize.divider.isConnected || !elements.some(ref => ref.nativeElement === resize.divider.parentElement))) {
        untracked(() => this.paneResizeCleanup?.());
      }
    });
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
      this.configurations(); this.paneTrees(); this.activePanes(); this.profile(); this.directory();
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
    const panes = saved.windows.flatMap(window => paneLeaves(window.panes ?? { kind: 'terminal', id: window.id, terminal: window.terminal }));
    this.paneTrees.set(new Map(saved.windows.flatMap(window => window.panes ? [[window.id, window.panes] as const] : [])));
    this.activePanes.set(new Map(saved.windows.flatMap(window => window.activePaneId ? [[window.id, window.activePaneId] as const] : [])));
    this.splitSources.set(new Map());
    this.configurations.set(new Map(panes.map(pane => [pane.id, pane.terminal])));
    this.restoredCustom.set(new Set(panes.filter(pane => pane.terminal.agent || isCustomProfile(pane.terminal.profile)).map(pane => pane.id)));
    this.windows.restore(saved.windows, saved.activeId);
    this.viewport().restoreCamera(saved.camera);
  }

  currentSnapshot(): WorkspaceSnapshot | undefined { return this.loading() ? undefined : this.snapshot(true); }

  private snapshot(final = false): WorkspaceSnapshot {
    const camera = final ? this.viewport().snapshotCamera() : this.viewport().camera();
    const windows = this.windows.windows().filter(window => window.kind === 'terminal').map(window => {
      const tree = this.paneTrees().get(window.id);
      const panes = tree && withPaneTerminals(tree, id => this.configFor(id));
      const first = panes ? paneLeaves(panes)[0] : undefined;
      return { id: window.id, title: window.title, kind: 'terminal' as const, x: window.x, y: window.y, width: window.width,
        height: window.height, order: window.order, terminal: first?.terminal ?? this.configFor(window.id),
        ...(panes ? { panes, activePaneId: this.activePaneId(window.id) } : {}) };
    });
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
    this.splitSources.update(current => { const next = new Map(current); next.delete(id); return next; });
    if (this.projectTargets().has(id) || this.projectAssociations().has(id)) {
      this.projectTargets.update(current => { const next = new Map(current); next.delete(id); return next; });
      this.associationCleared.emit(id);
    }
    this.configurations.update(current => new Map(current).set(id, config));
    this.focusAfterRender(this.ownerWindow(id) ?? id);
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
  protected readonly isActive = (id: string) => {
    const frameId = this.ownerWindow(id);
    return this.visible() && !!frameId && this.windows.activeId() === frameId && this.activePaneId(frameId) === id;
  };
  private terminalSlot(id: string): TerminalSlot | undefined { return this.terminals().find(slot => slot.paneId() === id); }
  protected terminalChrome(id: string) { return this.terminalSlot(id)?.headerState() ?? { icon: 'terminal', status: 'Iniciando', running: false }; }
  protected focusTerminal(id: string): void { this.terminalSlot(this.activePaneId(id))?.focus(); }
  protected canSplit(id: string, axis: PaneSplit['axis'] = 'vertical'): boolean {
    const state = this.terminalSlot(id)?.sessionState();
    const frameId = this.ownerWindow(id);
    const tree = frameId ? this.paneTreeFor(frameId) : undefined;
    const rootSize = tree && this.paneSizes().get(tree.id);
    const contextCwd = this.terminalDirectoryContext(id)?.cwd();
    const sourceAvailable = state && (state.cwdTracking === 'observed' || state.cwdTracking === 'agent-launch' ||
      (state.cwdTracking === undefined && isBuiltinProfile(state.profile) && !!contextCwd));
    return this.ready() && !!frameId && !!state && state.status === 'running' && !!sourceAvailable &&
      !!tree && !!(contextCwd || state.cwd) && canSplitPane(tree, id, {
        leafCount: this.terminalCount(), liveCount: this.sessions.capacityUsage(), axis, size: rootSize && paneSizeAt(tree, id, rootSize),
      });
  }
  protected splitTerminal(frameId: string, paneId: string, axis: 'vertical' | 'horizontal'): void {
    if (!this.canSplit(paneId, axis) || this.ownerWindow(paneId) !== frameId) return;
    const state = this.terminalSlot(paneId)?.sessionState();
    const cwd = this.terminalDirectoryContext(paneId)?.cwd() || state?.cwd;
    if (!state || !cwd) return;
    this.paneResizeCleanup?.();
    const id = crypto.randomUUID();
    const configuration: SavedTerminal = { profile: state.profile, cwd };
    const previous = this.paneTreeFor(frameId);
    const tree = splitPane(previous, paneId, axis, id, configuration, crypto.randomUUID());
    if (tree === previous) return;
    const snapshot = this.snapshot();
    const persistedTree = withPaneTerminals(tree, pane => pane === id ? configuration : this.configFor(pane));
    const candidate = { ...snapshot, activeId: frameId, windows: snapshot.windows.map(frame => frame.id === frameId
      ? { ...frame, panes: persistedTree, activePaneId: id, terminal: paneLeaves(persistedTree)[0].terminal } : frame) };
    if (!paneLayoutFitsStorage(candidate) || !this.sessions.reserve(this.initialLayout()?.id ?? '', id)) return;
    this.splitSources.update(current => new Map(current).set(id, state.id));
    this.configurations.update(current => new Map(current).set(id, configuration));
    this.paneTrees.update(current => new Map(current).set(frameId, tree));
    this.activePanes.update(current => new Map(current).set(frameId, id));
    this.windows.select(frameId);
    this.focusAfterRender(frameId);
  }
  protected selectPane(frameId: string, paneId: string): void {
    if (!this.ready() || !paneLeaves(this.paneTreeFor(frameId)).some(pane => pane.id === paneId)) return;
    if (this.activePanes().get(frameId) !== paneId) this.activePanes.update(current => new Map(current).set(frameId, paneId));
    this.windows.select(frameId);
  }
  protected closeActivePane(frameId: string): void {
    if (this.windows.get(frameId)?.kind !== 'terminal') this.close(frameId);
    else this.closePane(frameId, this.activePaneId(frameId));
  }
  protected closePane(frameId: string, paneId: string): void {
    this.paneResizeCleanup?.();
    const restoreFocus = this.frames().find(frame => frame.model().id === frameId)?.containsFocus();
    const tree = this.paneTreeFor(frameId);
    if (!paneLeaves(tree).some(pane => pane.id === paneId)) return;
    const next = removePane(tree, paneId);
    if (!next) { this.close(frameId); return; }
    const wasActive = this.activePaneId(frameId) === paneId;
    this.sessions.close(this.initialLayout()?.id ?? '', paneId);
    this.configurations.update(current => { const updated = new Map(current); updated.delete(paneId); return updated; });
    this.splitSources.update(current => { const updated = new Map(current); updated.delete(paneId); return updated; });
    this.restoredCustom.update(current => new Set([...current].filter(id => id !== paneId)));
    if (this.projectTargets().has(paneId) || (paneId === frameId && this.projectAssociations().has(frameId))) {
      this.projectTargets.update(current => { const updated = new Map(current); updated.delete(paneId); return updated; });
      if (paneId === frameId) this.associationCleared.emit(frameId);
    }
    this.paneTrees.update(current => new Map(current).set(frameId, next));
    if (wasActive) this.activePanes.update(current => new Map(current).set(frameId, paneLeaves(next)[0].id));
    if ((wasActive || restoreFocus) && this.windows.activeId() === frameId) this.focusAfterRender(frameId);
  }
  protected startPaneMove(frameId: string, paneId: string, event: PointerEvent): void {
    this.selectPane(frameId, paneId);
    this.frames().find(frame => frame.model().id === frameId)?.startMove(event);
  }
  protected beginPaneResize(frameId: string, splitId: string, axis: 'vertical' | 'horizontal', initial: number, event: PointerEvent): void {
    if (!this.ready() || event.button !== 0 || this.paneResizeCleanup) return;
    const divider = event.currentTarget;
    if (!(divider instanceof HTMLElement)) return;
    const node = findPane(this.paneTreeFor(frameId), splitId);
    const parent = divider.parentElement;
    if (node?.kind !== 'split' || !parent || node.axis !== axis) return;
    const bounds = parent.getBoundingClientRect();
    const dividerBounds = divider.getBoundingClientRect();
    const available = axis === 'vertical' ? bounds.width - dividerBounds.width : bounds.height - dividerBounds.height;
    if (available <= 0) return;
    const extent = axis === 'vertical' ? parent.clientWidth : parent.clientHeight;
    const startRatio = displayedPaneRatio(node, extent);
    const { min, max } = paneResizeLimits(node, extent);
    if (min === max) return;
    const interaction = this.viewport().beginWorldInteraction();
    if (!interaction) return;
    event.preventDefault(); event.stopPropagation();
    this.windows.select(frameId);
    const start = axis === 'vertical' ? event.clientX : event.clientY;
    let moved = false;
    this.resizingPane = { frameId, splitId, divider };
    this.paneResizeCleanup = bindPaneResize(divider, event.pointerId, {
      move: next => {
        const delta = (axis === 'vertical' ? next.clientX : next.clientY) - start;
        if (!delta && !moved) return;
        moved = true;
        if (!delta) { this.updatePaneRatio(frameId, splitId, initial); return; }
        const ratio = Math.max(min, Math.min(max, startRatio + delta / available));
        this.updatePaneRatio(frameId, splitId, ratio);
      },
      finish: commit => {
        this.paneResizeCleanup = undefined;
        this.resizingPane = undefined;
        if (!commit) this.updatePaneRatio(frameId, splitId, initial);
      },
      release: () => interaction.release(),
    });
    if (!this.paneResizeCleanup) this.resizingPane = undefined;
  }
  protected keyPaneResize(frameId: string, splitId: string, axis: 'vertical' | 'horizontal', _ratio: number, event: KeyboardEvent): void {
    if (!this.ready() || this.paneResizeCleanup || event.altKey || event.ctrlKey || event.metaKey) return;
    const node = findPane(this.paneTreeFor(frameId), splitId);
    const parent = event.currentTarget instanceof HTMLElement ? event.currentTarget.parentElement : null;
    if (node?.kind !== 'split' || !parent || node.axis !== axis) return;
    const extent = axis === 'vertical' ? parent.clientWidth : parent.clientHeight;
    const next = paneKeyboardRatio(node, extent, event.key, event.shiftKey);
    if (next === undefined) return;
    event.preventDefault(); event.stopPropagation();
    this.updatePaneRatio(frameId, splitId, next);
  }
  private updatePaneRatio(frameId: string, splitId: string, ratio: number): void {
    this.paneTrees.update(current => {
      const tree = current.get(frameId);
      if (!tree) return current;
      const next = resizePane(tree, splitId, ratio);
      return next === tree ? current : new Map(current).set(frameId, next);
    });
  }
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
    if (!this.demo && !this.canCreateTerminal()) return;
    const selectedGitDirectory = this.selectedGitDirectory();
    if (!projectId && !selectedGitDirectory) {
      projectId = this.activeProject()?.id;
      projectDirectory = this.activeProject()?.directory;
    }
    const window = this.windows.create(this.demo ? 'demo' : 'terminal', this.demo ? 'Ventana ' + ++this.sequence : this.nextTerminalTitle(), this.viewport().visibleWorld());
    if (this.demo) this.focusAfterRender(window.id);
    else {
      if (!this.sessions.reserve(this.initialLayout()?.id ?? '', window.id)) { this.windows.close(window.id); return; }
      this.setConfiguration(window.id, { cwd: projectId ? projectDirectory ?? null : selectedGitDirectory ?? this.directory() ?? null, profile: this.profile() });
      if (projectId) this.projectTargets.update(current => new Map(current).set(window.id, { id: projectId, worktree }));
    }
  }

  openAgent(selection: AgentSelection): void {
    if (!this.canCreateTerminal()) return;
    const window = this.windows.create('terminal', `${AGENTS[selection.agent]} · CLI`, this.viewport().visibleWorld());
    if (!this.sessions.reserve(this.initialLayout()?.id ?? '', window.id)) { this.windows.close(window.id); return; }
    this.setConfiguration(window.id, { profile: selection.profile, cwd: selection.projectId ? null : this.directory() ?? null, agent: selection.agent });
    if (selection.projectId) this.projectTargets.update(current => new Map(current).set(window.id, { id: selection.projectId!, worktree: selection.worktree }));
  }

  protected close(id: string): void {
    this.paneResizeCleanup?.();
    const restoreFocus = this.frames().find(frame => frame.model().id === id)?.containsFocus();
    const leaves = paneLeaves(this.paneTreeFor(id));
    for (const pane of leaves) this.sessions.close(this.initialLayout()?.id ?? '', pane.id);
    this.windows.close(id);
    if (this.projectTargets().has(id) || this.projectAssociations().has(id)) this.associationCleared.emit(id);
    this.projectTargets.update(current => { const next = new Map(current); for (const pane of leaves) next.delete(pane.id); return next; });
    this.configurations.update(current => { const next = new Map(current); for (const pane of leaves) next.delete(pane.id); return next; });
    this.splitSources.update(current => { const next = new Map(current); for (const pane of leaves) next.delete(pane.id); return next; });
    this.paneTrees.update(current => { const next = new Map(current); next.delete(id); return next; });
    this.activePanes.update(current => { const next = new Map(current); next.delete(id); return next; });
    this.restoredCustom.update(ids => new Set([...ids].filter(value => !leaves.some(pane => pane.id === value))));
    if (restoreFocus) this.focusAfterRender(this.windows.activeId());
  }

  private canCreateTerminal(): boolean {
    return this.ready() && this.windows.windows().length < WORKSPACE_WINDOW_LIMIT &&
      this.terminalCount() < WORKSPACE_PANE_LIMIT && this.sessions.capacityUsage() < TERMINAL_VIEW_LIMIT;
  }

  private focusAfterRender(id: string | null): void {
    afterNextRender(() => this.focusCurrent(id), { injector: this.injector });
  }

  private focusCurrent(id: string | null): void {
      if (!this.visible() || this.windows.activeId() !== id) return;
      if (id) {
        if (!this.terminalSlot(this.activePaneId(id))?.focus()) this.frames().find(frame => frame.model().id === id)?.focusFrame();
      }
      else if (this.headerActions()) this.viewport().focus();
      else this.createButton().nativeElement.focus({ preventScroll: true });
  }
}
