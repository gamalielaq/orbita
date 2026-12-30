import { Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { ContextualPanel, IconButton, type PanelMode } from 'orbita-ui';
import type { DesktopApi } from '../../../../shared/desktop-api';
import type { Project } from '../../../../shared/project-api';
import { SpatialWorkspace } from '../../workspace/spatial-workspace';
import { WorkspacePersistence } from '../../workspace/workspace-persistence';
import { WorkspaceCollectionService } from '../../workspace/workspace-collection.service';
import { WorkspaceSwitcher } from '../../workspace/workspace-switcher';
import { ProjectService } from '../../features/projects/project.service';
import { ProjectsWorkspace } from '../../features/projects/projects-workspace';
import { Welcome } from '../../features/welcome/welcome';
import { ShellHeader } from '../shell-header/shell-header';
import { NavigationRail } from '../navigation-rail/navigation-rail';
import { workspaceDirectory } from '../../workspace/workspace-presentation';
import { SettingsService } from '../../features/settings/settings.service';
import { SettingsDialog } from '../../features/settings/settings-dialog';
import { ProjectGitStates } from '../../features/projects/project-git-state';
import { ProjectGit } from '../../features/projects/project-git';
import { ShellStatus } from '../shell-status/shell-status';
import type { AgentSelection } from '../../features/terminal/agent-launch-dialog';
import { AgentPanel } from '../../features/terminal/agent-panel';
import { WorkspaceManager } from '../../features/workspaces/workspace-manager';
import { AssistantComposer } from '../../features/assistant/assistant-composer';
import { TerminalGitContexts } from '../../features/terminal/terminal-git.service';


declare global { interface Window { readonly desktop?: DesktopApi; } }

@Component({
  selector: 'application-shell', standalone: true,
  imports: [SpatialWorkspace, WorkspaceSwitcher, Welcome, ShellHeader, NavigationRail, ContextualPanel, IconButton, ProjectsWorkspace, ProjectGit, SettingsDialog, ShellStatus, AgentPanel, WorkspaceManager, AssistantComposer],
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  protected readonly projects = inject(ProjectService);
  protected readonly collection = inject(WorkspaceCollectionService);
  protected readonly activeEntry = computed(() => this.collection.state()?.workspaces.find(entry => entry.layout.id === this.collection.state()?.activeId));
  protected readonly activeProjectId = computed(() => {
    const id = this.collection.state() ? this.activeEntry()?.projectId : this.projects.activeId();
    return this.projects.projects().some(project => project.id === id) ? id ?? null : null;
  });
  protected readonly activeProject = computed(() => this.projects.projects().find(project => project.id === this.activeProjectId()));
  private readonly terminalGit = inject(TerminalGitContexts);
  private readonly projectGit = inject(ProjectGitStates);
  protected readonly activeProjectGitRoot = computed(() => {
    const project = this.activeProject();
    return project ? this.projectGit.forProject(project.id).snapshot()?.root ?? null : null;
  });
  protected readonly gitContexts = computed(() => {
    const seen = new Set<string>();
    const project = this.activeProject();
    const contexts = [...(project ? [this.projectGit.forProject(project.id)] : []),
      ...this.terminalGit.entries().filter(context => context.workspaceId === (this.collection.state()?.activeId ?? 'principal'))];
    return contexts.filter(context => {
      const repo = context.snapshot();
      if (!repo) return false;
      const root = repo.root.toLowerCase();
      if (seen.has(root)) return false;
      seen.add(root);
      return true;
    });
  });
  protected readonly selectedGitContextId = signal<string | null>(null);
  protected readonly selectedGitDirectory = computed(() => this.terminalGit.entries().find(context =>
    context.id === this.selectedGitContextId() && context.workspaceId === (this.collection.state()?.activeId ?? 'principal'))?.snapshot()?.root ?? null);
  protected readonly projectAssociations = computed(() => this.projects.associations(this.workspace()?.workspaceId() ?? 'principal'));
  protected projectForWorkspace(id: string | null): Project | undefined { return this.projects.projects().find(project => project.id === id); }
  protected readonly status = signal('Consultando la versión…');
  private readonly legacyPersistence = inject(WorkspacePersistence).status;
  protected readonly persistence = computed(() => this.collection.state() ? this.collection.status() : this.legacyPersistence());
  protected readonly welcome = signal(location.search === '?welcome=1');
  // Presentation gate only; authorization remains in Main. Demo keeps its stricter CSP.
  protected readonly projectPanelSupported = location.search === '' || location.search === '?welcome=1';
  protected readonly notice = signal('');
  private readonly legacyMode = signal<PanelMode>('hidden');
  private readonly legacyWidth = signal<number | undefined>(320);
  protected readonly panelMode = computed(() => this.welcome() ? 'hidden' : this.activeEntry()?.panel.mode ?? this.legacyMode());
  protected readonly panelWidth = computed(() => this.activeEntry()?.panel.width ?? this.legacyWidth());
  protected readonly panelDockMaxWidth = signal(640);
  protected readonly panelDockMinWidth = computed(() => Math.min(200, this.panelDockMaxWidth()));
  private readonly shellContent = viewChild.required<ElementRef<HTMLElement>>('shellContent');
  private readonly lastPanelMode = new Map<string, Exclude<PanelMode, 'hidden'>>();

  protected changePanelMode(mode: PanelMode): void {
    if (this.welcome() && mode === 'hidden') return;
    const id = this.activeEntry()?.layout.id;
    const previous = this.panelMode();
    if (previous !== 'hidden') this.lastPanelMode.set(id ?? '', previous);
    if (id) this.collection.update(id, entry => ({ ...entry, panel: { ...entry.panel, mode } }));
    else this.legacyMode.set(mode);
  }

  protected changePanelWidth(width: number | undefined): void {
    const id = this.activeEntry()?.layout.id;
    if (id) {
      if (width !== undefined) this.collection.update(id, entry => ({ ...entry, panel: { ...entry.panel, width } }));
    } else this.legacyWidth.set(width);
  }

  protected toggleProjects(): void {
    if (!this.projectPanelSupported) { this.unavailable('Projects'); return; }
    if (this.welcome()) this.welcome.set(false);
    this.changePanelMode(this.panelMode() === 'hidden' ? this.lastPanelMode.get(this.activeEntry()?.layout.id ?? '') ?? 'floating' : 'hidden');
  }
  private readonly spaces = viewChildren(SpatialWorkspace);
  private readonly switcher = viewChild(WorkspaceSwitcher);
  private readonly settingsDialog = viewChild(SettingsDialog);
  private readonly workspaceManager = viewChild(WorkspaceManager);
  private readonly assistantDocks = viewChildren<ElementRef<HTMLElement>>('assistantDock');
  private readonly shellHost = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly activeWorkspaceId = computed(() => this.collection.state()?.activeId);
  protected readonly workspace = computed(() => {
    const id = this.activeWorkspaceId();
    return id ? this.spaces().find(space => space.initialLayout()?.id === id) : this.spaces()[0];
  });
  protected readonly live = computed(() => new Map(this.spaces().flatMap(space => {
    const id = space.initialLayout()?.id;
    return id ? [[id, space.liveTerminalCount()] as const] : [];
  })));
  protected readonly agentEntries = computed(() => this.workspace()?.agentEntries() ?? []);
  protected readonly projectNames = computed(() => new Map(this.projects.projects().map(project => [project.id, project.name])));
  private readonly injector = inject(Injector);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const destroy = inject(DestroyRef);
    effect(() => {
      const project = this.activeProject();
      if (project) untracked(() => { void this.projectGit.forProject(project.id).inspect(); });
    });
    this.collection.collectBeforeClose(() => {
      for (const space of this.spaces()) {
        const snapshot = space.currentSnapshot();
        if (snapshot) this.collection.record(snapshot);
      }
    });
    destroy.onDestroy(() => clearTimeout(this.noticeTimer));
    afterRenderEffect(onCleanup => {
      const docks = this.assistantDocks();
      const activeId = this.activeWorkspaceId();
      const showing = !this.welcome();
      const measure = () => {
        let activeClearance: number | undefined;
        for (const { nativeElement: dock } of docks) {
          const slot = dock.parentElement;
          const clearance = Math.ceil(dock.getBoundingClientRect().height) + 32;
          slot?.style.setProperty('--shell-assistant-clearance', `${clearance}px`);
          if (showing && slot?.dataset.workspaceId === activeId) activeClearance = clearance;
        }
        if (activeClearance === undefined) this.shellHost.style.removeProperty('--shell-assistant-clearance');
        else this.shellHost.style.setProperty('--shell-assistant-clearance', `${activeClearance}px`);
      };
      const observer = new ResizeObserver(measure);
      for (const dock of docks) observer.observe(dock.nativeElement);
      measure();
      onCleanup(() => observer.disconnect());
    });
    afterNextRender(() => {
      if (!this.projectPanelSupported) return;
      const content = this.shellContent().nativeElement;
      const resize = () => this.panelDockMaxWidth.set(Math.max(0, Math.min(640, Math.floor(content.clientWidth / 2))));
      const observer = new ResizeObserver(resize);
      observer.observe(content); resize();
      destroy.onDestroy(() => observer.disconnect());
    });
    const desktop = window.desktop;
    if (!desktop) { this.status.set('Puente de escritorio no disponible.'); return; }
    void desktop.getVersion().then(
      version => this.status.set(`Aplicación de escritorio · v${version}`),
      () => this.status.set('No se pudo consultar la versión.'),
    );
  }

  protected openProjectTerminal(id: string, worktree?: string): void {
    const project = this.projects.projects().find(item => item.id === id);
    if (!project) return;
    this.welcome.set(false);
    this.workspace()?.openProjectTerminal(project.id, worktree ?? project.directory, worktree);
  }
  protected openActiveProjectTerminal(worktree: string): void {
    const id = this.activeProjectId();
    if (id) this.openProjectTerminal(id, worktree);
  }

  protected selectProject(id: string | null): void {
    const workspaceId = this.activeEntry()?.layout.id;
    if (workspaceId) this.collection.update(workspaceId, entry => ({ ...entry, projectId: id }));
    else void this.projects.select(id);
  }

  protected showWorkspaces(): void { this.switcher()?.show(); }
  protected manageWorkspaces(origin: HTMLElement): void { this.workspaceManager()?.open(origin); }
  protected createFromManager(): void { this.switcher()?.startCreation(); }

  private readonly preferences = inject(SettingsService);
  private rememberProject(id: string | undefined): void {
    if (!id || !this.preferences.writable() || this.preferences.busy()) return;
    const prefs = this.preferences.value();
    const current = prefs.workspace.recentProjects ?? [];
    if (current[0] === id) return;
    const recentProjects = [id, ...current.filter(item => item !== id)].slice(0, 10);
    void this.preferences.save({ ...prefs, workspace: { ...prefs.workspace, recentProjects } });
  }

  protected activateWorkspace(id: string): void {
    if (this.collection.activate(id)) {
      const entry = this.activeEntry();
      const directory = entry && workspaceDirectory(entry, this.projects.projects());
      this.rememberProject(this.projects.projects().find(item => item.directory === directory)?.id);
      this.welcome.set(false); this.focusWorkspace();
    }
  }

  protected readonly projectPanel = viewChild(ProjectsWorkspace);

  protected readonly choosingFolder = signal(false);
  protected readonly workspaceLabels = computed(() => {
    const labels = new Map<string, string>();
    const used = new Set<string>();
    const entries = this.collection.state()?.workspaces ?? [];
    const reserved = new Set(entries.map(entry => entry.layout.name));
    for (const entry of entries) {
      const base = entry.layout.name;
      let label = base;
      for (let index = 2; used.has(label) || (label !== base && reserved.has(label)); index++) {
        label = base + ' (' + index + ')';
      }
      used.add(label);
      labels.set(entry.layout.id, label);
    }
    return labels;
  });

  private folderName(project: Project): string {
    return project.directory.split(/[\\/]/).pop() || project.directory;
  }

  protected async createWorkspace(kind: 'folder' | 'blank' | {projectId: string}): Promise<void> {
    const state = this.collection.state();
    if (!state || !this.collection.canCreate() || this.choosingFolder()) return;
    let project: Project | undefined;
    if (typeof kind === 'object') {
      const state = this.projects.state();
      if (!state?.observations.some(item => item.id === kind.projectId && item.availability === 'available')) return;
      project = state.catalog.projects.find(item => item.id === kind.projectId);
      if (!project) return;
    } else if (kind === 'folder') {
      this.choosingFolder.set(true);
      try { project = await this.projects.chooseWorkspaceProject() ?? undefined; }
      finally { this.choosingFolder.set(false); }
      if (!project) {
        if (this.projects.error()) { this.switcher()?.feedback.set(this.projects.error()); }
        return;
      }
    }
    if (project && state.workspaces.some(entry => workspaceDirectory(entry, this.projects.projects()) === project?.directory)) {
      this.switcher()?.duplicate.set(project);
      return;
    }
    await this.finishCreation(project);
  }

  protected async finishCreation(project?: Project): Promise<void> {
    if (!this.collection.canCreate()) return;
    const name = this.switcher()?.newName().trim() || (project ? this.folderName(project).slice(0, 120) : 'Espacio en blanco');
    if (await this.collection.create(name, project)) {
      this.rememberProject(project?.id);
      this.welcome.set(false);
      this.switcher()?.close();
      this.focusWorkspace();
    } else {
      this.switcher()?.feedback.set((this.collection.status() || 'No se pudo crear el espacio de trabajo.') + (project ? ' El proyecto sigue registrado.' : ''));
    }
  }

  protected openSettings(): void { void this.settingsDialog()?.open(); }
  protected launchAgent(selection: AgentSelection): void { this.welcome.set(false); this.workspace()?.openAgent(selection); }
  protected focusAgent(id: string): void { this.workspace()?.focusAgent(id); }
  private focusWorkspace(): void { afterNextRender(() => this.workspace()?.restoreFocus(), { injector: this.injector }); }

  protected showWelcome(): void {
    if (!this.collection.state()) this.changePanelMode('hidden');
    this.welcome.set(true);
    afterNextRender(() => document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss welcome"]')?.focus({ preventScroll: true }), { injector: this.injector });
  }

  protected dismissWelcome(openTerminal = false): void {
    this.welcome.set(false);
    afterNextRender(() => {
      if (openTerminal) this.workspace()?.openTerminal();
      else this.workspace()?.focusViewport();
    }, { injector: this.injector });
  }

  protected unavailable(feature: string): void {
    this.showNotice(`${feature}: not available yet.`);
  }

  private showNotice(message: string): void {
    clearTimeout(this.noticeTimer);
    this.notice.set(message);
    this.noticeTimer = setTimeout(() => this.notice.set(''), 5000);
  }
}
