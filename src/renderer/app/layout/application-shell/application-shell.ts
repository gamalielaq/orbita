import { Component, inject, signal } from '@angular/core';
import type { DesktopApi } from '../../../../shared/desktop-api';
import { SpatialWorkspace } from '../../workspace/spatial-workspace';
import { WorkspacePersistence } from '../../workspace/workspace-persistence';

declare global {
  interface Window {
    readonly desktop?: DesktopApi;
  }
}

@Component({
  selector: 'application-shell',
  standalone: true,
  imports: [SpatialWorkspace],
  templateUrl: './application-shell.html',
})
export class ApplicationShell {
  protected readonly status = signal('Consultando la versión…');
  protected readonly persistence = inject(WorkspacePersistence).status;

  constructor() {
    const desktop = window.desktop;
    if (!desktop) {
      this.status.set('Puente de escritorio no disponible.');
      return;
    }
    void desktop.getVersion().then(
      (version) => this.status.set(`Aplicación de escritorio · v${version}`),
      () => this.status.set('No se pudo consultar la versión.'),
    );
  }
}
