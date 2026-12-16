import { Component, DestroyRef, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import type { DesktopApi } from '../../../../shared/desktop-api';
import { SpatialWorkspace } from '../../workspace/spatial-workspace';
import { WorkspacePersistence } from '../../workspace/workspace-persistence';
import { Welcome } from '../../features/welcome/welcome';
import { ShellHeader } from '../shell-header/shell-header';
import { NavigationRail } from '../navigation-rail/navigation-rail';

declare global { interface Window { readonly desktop?: DesktopApi; } }

@Component({
  selector: 'application-shell', standalone: true,
  imports: [SpatialWorkspace, Welcome, ShellHeader, NavigationRail],
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  protected readonly status = signal('Consultando la versión…');
  protected readonly persistence = inject(WorkspacePersistence).status;
  protected readonly welcome = signal(location.search === '?welcome=1');
  protected readonly notice = signal('');
  protected readonly workspace = viewChild(SpatialWorkspace);
  private readonly injector = inject(Injector);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.noticeTimer));
    const desktop = window.desktop;
    if (!desktop) { this.status.set('Puente de escritorio no disponible.'); return; }
    void desktop.getVersion().then(
      version => this.status.set(`Aplicación de escritorio · v${version}`),
      () => this.status.set('No se pudo consultar la versión.'),
    );
  }

  protected showWelcome(): void {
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
