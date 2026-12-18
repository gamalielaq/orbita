import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild, viewChildren } from '@angular/core';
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
import { SettingsDialog } from '../../features/settings/settings-dialog';
import { ProjectGit } from '../../features/projects/project-git';
import { ShellStatus } from '../shell-status/shell-status';
import { AgentLaunchDialog, type AgentSelection } from '../../features/terminal/agent-launch-dialog';

declare global { interface Window { readonly desktop?: DesktopApi; } }

@Component({
  selector: 'application-shell', standalone: true,
  imports: [SpatialWorkspace, WorkspaceSwitcher, Welcome, ShellHeader, NavigationRail, ContextualPanel, IconButton, ProjectsWorkspace, ProjectGit, SettingsDialog, ShellStatus, AgentLaunchDialog],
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
  protected readonly workspace = computed(() => {
    const id = this.collection.state()?.activeId;
    return id ? this.spaces().find(space => space.initialLayout()?.id === id) : this.spaces()[0];
  });
  protected readonly live = computed(() => new Map(this.spaces().flatMap(space => {
    const id = space.initialLayout()?.id;
    return id ? [[id, space.liveTerminalCount()] as const] : [];
  })));
  private readonly injector = inject(Injector);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const destroy = inject(DestroyRef);
    this.collection.collectBeforeClose(() => {
      for (const space of this.spaces()) {
        const snapshot = space.currentSnapshot();
        if (snapshot) this.collection.record(snapshot);
      }
    });
    destroy.onDestroy(() => clearTimeout(this.noticeTimer));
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

  protected selectProject(id: string | null): void {
    const workspaceId = this.activeEntry()?.layout.id;
    if (workspaceId) this.collection.update(workspaceId, entry => ({ ...entry, projectId: id }));
    else void this.projects.select(id);
  }

  protected showWorkspaces(): void { this.switcher()?.show(); }

  protected activateWorkspace(id: string): void {
    if (this.collection.activate(id)) { this.welcome.set(false); this.focusWorkspace(); }
  }

  protected readonly projectPanel = viewChild(ProjectsWorkspace);

  protected async removeWorkspace(id: string): Promise<void> {
    if (await this.collection.remove(id)) {
      this.switcher()?.close();
      this.focusWorkspace();
    }
  }

  protected readonly choosingFolder = signal(false);
  protected readonly workspaceLabels = computed(() => {
    const labels = new Map<string, string>();
    const used = new Set<string>();
    for (const entry of this.collection.state()?.workspaces ?? []) {
      const project = this.projectForWorkspace(entry.projectId);
      const base = project ? this.folderName(project) : entry.layout.name;
      let label = base;
      for (let index = 2; used.has(label); index++) label = base + ' (' + index + ')';
      used.add(label);
      labels.set(entry.layout.id, label);
    }
    return labels;
  });

  private folderName(project: Project): string {
    return project.directory.split(/[\\/]/).pop() || project.directory;
  }

  protected async createWorkspace(kind: 'folder' | 'blank'): Promise<void> {
    const state = this.collection.state();
    if (!state || state.workspaces.length >= 16 || this.collection.busy() || this.choosingFolder() || this.collection.closing() || !this.collection.writable()) return;
    let project: Project | undefined;
    if (kind === 'folder') {
      this.choosingFolder.set(true);
      try { project = await this.projects.chooseWorkspaceProject() ?? undefined; }
      finally { this.choosingFolder.set(false); }
      if (!project) {
        if (this.projects.error()) { this.switcher()?.close(); this.notice.set(this.projects.error()); }
        return;
      }
    }
    const name = project ? this.folderName(project).slice(0, 120) : 'Espacio en blanco';
    if (await this.collection.create(name, project)) {
      this.welcome.set(false);
      this.switcher()?.close();
      this.focusWorkspace();
    } else {
      this.switcher()?.close();
      this.notice.set(this.collection.status() || 'No se pudo crear el espacio de trabajo.');
    }
  }

  protected openSettings(): void { void this.settingsDialog()?.open(); }
  protected launchAgent(selection: AgentSelection): void { this.welcome.set(false); this.workspace()?.openAgent(selection); }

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
    clearTimeout(this.noticeTimer);
    this.notice.set(`${feature}: not available yet.`);
    this.noticeTimer = setTimeout(() => this.notice.set(''), 5000);
  }
}
