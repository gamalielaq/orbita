import { Injectable, signal } from '@angular/core';
import type { WorkspaceLoad, WorkspaceSnapshot } from '../../../shared/workspace-api';

@Injectable({ providedIn: 'root' })
export class WorkspacePersistence {
  private readonly indicator = signal('');
  readonly status = this.indicator.asReadonly();
  private readonly bridge = window.desktop?.workspace;
  private timer?: ReturnType<typeof setTimeout>;
  private queued?: string;
  private baseline?: string;
  private writable = false;
  private readonly closeRequested = signal(false);
  readonly closing = this.closeRequested.asReadonly();
  private didSubmit = false;

  get available(): boolean { return !!this.bridge; }

  async load(): Promise<WorkspaceLoad> {
    try { return await this.bridge!.loadWorkspace(); }
    catch { return { status: 'blocked', snapshot: null, message: 'No se pudo cargar el workspace.' }; }
  }

  initialize(result: WorkspaceLoad, snapshot: WorkspaceSnapshot): void {
    if (this.closing()) return;
    this.writable = result.status === 'empty' || result.status === 'loaded';
    this.queued = this.baseline = JSON.stringify(snapshot);
    if ('message' in result) this.indicator.set(result.message);
    else if (result.status === 'loaded') this.indicator.set('Guardado');
  }

  schedule(read: () => WorkspaceSnapshot): void {
    if (!this.bridge || !this.writable || this.closing()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const snapshot = read();
      const fingerprint = JSON.stringify(snapshot);
      if (fingerprint === this.queued) return;
      this.queued = fingerprint;
      this.didSubmit = true;
      this.indicator.set('Guardando…');
      void this.bridge!.saveWorkspace(snapshot).then(result => {
        if (this.queued !== fingerprint || this.closing()) return;
        if (!result.ok) this.queued = undefined;
        this.indicator.set(result.ok ? 'Guardado' : `Error al guardar: ${result.message}`);
      }, () => {
        if (this.queued !== fingerprint || this.closing()) return;
        this.queued = undefined;
        this.indicator.set('Error al guardar');
      });
    }, 350);
  }

  watchClose(snapshot: () => WorkspaceSnapshot): () => void {
    return this.bridge!.onBeforeClose(() => {
      if (this.closing()) return;
      this.closeRequested.set(true);
      clearTimeout(this.timer);
      const current = this.writable ? snapshot() : null;
      // A previously dispatched save can still be pending even if the user reverted to baseline.
      const final = current && (this.didSubmit || JSON.stringify(current) !== this.baseline) ? current : null;
      if (final) this.indicator.set('Guardando…');
      void this.bridge!.finishClose(final).then(result => {
        if (final) this.indicator.set(result.ok ? 'Guardado' : `Error al guardar: ${result.message}`);
      }, () => this.indicator.set('Error al guardar'));
    });
  }

  cancelPending(): void { clearTimeout(this.timer); }
}
