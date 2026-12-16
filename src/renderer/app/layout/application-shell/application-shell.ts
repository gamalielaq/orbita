import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { ContextualPanel, IconButton, type PanelMode } from 'orbita-ui';
import type { DesktopApi } from '../../../../shared/desktop-api';
import { SpatialWorkspace } from '../../workspace/spatial-workspace';
import { WorkspacePersistence } from '../../workspace/workspace-persistence';
import { ProjectService } from '../../features/projects/project.service';
import { ProjectsWorkspace } from '../../features/projects/projects-workspace';
import { Welcome } from '../../features/welcome/welcome';
import { ShellHeader } from '../shell-header/shell-header';
import { NavigationRail } from '../navigation-rail/navigation-rail';

declare global { interface Window { readonly desktop?: DesktopApi; } }

@Component({
  selector: 'application-shell', standalone: true,
  imports: [SpatialWorkspace, Welcome, ShellHeader, NavigationRail, ContextualPanel, IconButton, ProjectsWorkspace],
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  protected readonly projects = inject(ProjectService);
  protected readonly projectAssociations = computed(() => this.projects.associations(this.workspace()?.workspaceId() ?? 'principal'));
  protected readonly activeProjectName = computed(() => this.projects.projects().find(project => project.id === this.projects.activeId())?.name ?? 'Projects');
  protected readonly status = signal('Consultando la versión…');
  protected readonly persistence = inject(WorkspacePersistence).status;
  protected readonly welcome = signal(location.search === '?welcome=1');
  // Presentation gate only; authorization remains in Main. Demo keeps its stricter CSP.
  protected readonly projectPanelSupported = location.search === '' || location.search === '?welcome=1';
  protected readonly notice = signal('');
  protected readonly panelMode = signal<PanelMode>('hidden');
  protected readonly panelWidth = signal<number | undefined>(320);
  protected readonly panelDockMaxWidth = signal(640);
  protected readonly panelDockMinWidth = computed(() => Math.min(200, this.panelDockMaxWidth()));
  private readonly shellContent = viewChild.required<ElementRef<HTMLElement>>('shellContent');
  private lastPanelMode: Exclude<PanelMode, 'hidden'> = 'floating';

  protected changePanelMode(mode: PanelMode): void {
    const previous = this.panelMode();
    if (previous !== 'hidden') this.lastPanelMode = previous;
    this.panelMode.set(mode);
  }

  protected toggleProjects(): void {
    if (!this.projectPanelSupported) { this.unavailable('Projects'); return; }
    this.changePanelMode(this.panelMode() === 'hidden' ? this.lastPanelMode : 'hidden');
  }
  protected readonly workspace = viewChild(SpatialWorkspace);
  private readonly injector = inject(Injector);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const destroy = inject(DestroyRef);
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

  protected openProjectTerminal(id: string): void {
    const project = this.projects.projects().find(item => item.id === id);
    if (!project) return;
    this.welcome.set(false);
    this.workspace()?.openProjectTerminal(project.id, project.directory);
  }

  protected showWelcome(): void {
    this.changePanelMode('hidden');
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
