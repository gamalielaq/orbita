import { Component, DestroyRef, ElementRef, Injector, afterNextRender, effect, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import type { SavedTerminal, WorkspaceSnapshot } from '../../../shared/workspace-api';
import { TerminalService } from '../features/terminal/terminal.service';
import { TerminalView } from '../features/terminal/terminal-view';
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
  imports: [WorkspaceViewport, SpatialWindowFrame, TerminalView, DemoWindowContent],
  template: `
    <workspace-viewport [worldBounds]="windows.windows()" [outsideResize]="outsideResize" [attr.inert]="loading() || closing() ? '' : null">
      <div workspace-toolbar class="canvas-controls canvas-creation-toolbar orbita-chrome">
        <button #createButton type="button" [title]="demo ? 'Nueva ventana' : 'Nueva terminal'" (click)="create()"><span class="material-symbols-outlined text-body-sm text-accent" aria-hidden="true">terminal</span><span>{{ demo ? '+ Ventana' : 'Terminal' }}</span></button>
        @if (!demo) {
          @for (item of futureTools; track item.icon) {
            <button type="button" aria-disabled="true" title="Not available yet" (click)="unavailable.emit(item.label)"><span class="material-symbols-outlined text-body-sm" aria-hidden="true">{{ item.icon }}</span><span>{{ item.label }}</span></button>
          }
        }
      </div>
      <button workspace-action type="button" [hidden]="demo" [disabled]="choosing()" [attr.title]="directory() ?? 'Usar el directorio personal por defecto'" (click)="chooseDirectory()">Directorio…</button>
      @if (!demo) {
        <select workspace-action class="terminal-profile" aria-label="Shell de nuevas terminales" [value]="profile()" (change)="setProfile($event)">
          <option value="auto">Shell automática</option><option value="pwsh">PowerShell 7</option>
          <option value="powershell">Windows PowerShell</option><option value="cmd">CMD</option>
        </select>
      }
      <span workspace-action class="terminal-directory-error" [hidden]="!directoryError()" role="alert">{{ directoryError() }}</span>
      @for (window of windows.windows(); track window.id) {
        <spatial-window-frame [model]="window" [active]="windows.activeId() === window.id" [minSize]="windows.minSize"
          [attr.data-project-id]="projectAssociations().get(window.id) ?? null" [begin]="beginGesture" (activated)="windows.select(window.id)" (closed)="close(window.id)"
          (geometryChange)="windows.setGeometry(window.id, $event)" [presentation]="window.kind === 'terminal' ? terminalChrome(window.id) : undefined"
          (focusContent)="focusTerminal(window.id)">
          @if (window.kind === 'terminal') {
            @for (config of [configFor(window.id)]; track config) {
              <orbita-terminal-view [windowId]="window.id" [projectId]="projectTargets().get(window.id)" [cwd]="config.cwd ?? undefined" [profile]="config.profile" [canAutoFocus]="isActive"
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
  readonly unavailable = output<string>();
  readonly associationCleared = output<string>();
  readonly projectAssociations = input<ReadonlyMap<string, string>>(new Map());
  protected readonly projectTargets = signal<ReadonlyMap<string, string>>(new Map());
  workspaceId(): string { return this.workspace.id; }
  openProjectTerminal(projectId: string, directory: string): void { this.create(projectId, directory); }
  protected readonly futureTools = [{ icon: 'code', label: 'Editor' }, { icon: 'public', label: 'Browser' }, { icon: 'sticky_note_2', label: 'Note' }, { icon: 'smart_toy', label: 'Agent' }];
  workspaceName(): string { return this.workspace.name; }
  terminalCount(): number { return this.windows.windows().filter(window => window.kind === 'terminal').length; }
  openTerminal(): void { this.create(); }
  focusViewport(): void { this.viewport().focus(); }
  resetViewport(): void { this.viewport().resetViewport(); }
  protected readonly demo = location.search === '?workspace-demo=1';
  protected readonly windows = new SpatialWindowManager({ width: 200, height: 145 }, this.demo ? { width: 340, height: 250 } : { width: 800, height: 420 });
  protected readonly directory = signal<string | undefined>(undefined);
  protected readonly profile = signal<SavedTerminal['profile']>('auto');
  protected readonly choosing = signal(false);
  protected readonly directoryError = signal('');
  private readonly configurations = signal<ReadonlyMap<string, SavedTerminal>>(new Map());
  private readonly service = inject(TerminalService);
  private readonly persistence = inject(WorkspacePersistence);
  protected readonly loading = signal(!this.demo && this.persistence.available);
  protected readonly closing = this.persistence.closing;
  private readonly viewport = viewChild.required(WorkspaceViewport);
  private readonly frames = viewChildren(SpatialWindowFrame);
  private readonly terminals = viewChildren(TerminalView);
  private readonly createButton = viewChild.required<ElementRef<HTMLButtonElement>>('createButton');
  private readonly injector = inject(Injector);
  private sequence = 0;
  private workspace = { id: 'principal', name: 'Principal' };

  constructor() {
    if (!this.loading()) return;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const remove = this.persistence.watchClose(() => this.snapshot(true));
      destroy.onDestroy(() => { remove(); this.persistence.cancelPending(); });
      void this.persistence.load().then(result => {
        if (destroy.destroyed) return;
        const saved = 'snapshot' in result ? result.snapshot : null;
        if (saved) {
          this.workspace = { id: saved.id, name: saved.name };
          this.profile.set(saved.defaultTerminal.profile);
          this.directory.set(saved.defaultTerminal.cwd ?? undefined);
          this.configurations.set(new Map(saved.windows.map(window => [window.id, window.terminal])));
          this.windows.restore(saved.windows, saved.activeId);
          this.viewport().restoreCamera(saved.camera);
          for (const window of saved.windows) this.sequence = Math.max(this.sequence, Number(/^Terminal (\d{1,6})$/.exec(window.title)?.[1] ?? 0));
        }
        this.persistence.initialize(result, this.snapshot());
        this.loading.set(false);
        if (saved?.activeId) this.focusAfterRender(saved.activeId);
      });
    });
    effect(() => {
      if (this.loading()) return;
      this.viewport().camera(); this.windows.windows(); this.windows.activeId();
      this.configurations(); this.profile(); this.directory();
      this.persistence.schedule(() => this.snapshot());
    });
  }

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
    if (profile === 'auto' || profile === 'pwsh' || profile === 'powershell' || profile === 'cmd') this.profile.set(profile);
  }

  protected configFor(id: string): SavedTerminal { return this.configurations().get(id) ?? defaultTerminal; }

  protected setConfiguration(id: string, config: SavedTerminal): void {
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
  protected readonly isActive = (id: string) => this.windows.activeId() === id;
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

  protected create(projectId?: string, projectDirectory?: string): void {
    if (this.loading() || this.closing()) return;
    const window = this.windows.create(this.demo ? 'demo' : 'terminal', `${this.demo ? 'Ventana' : 'Terminal'} ${++this.sequence}`, this.viewport().visibleWorld());
    if (this.demo) this.focusAfterRender(window.id);
    else {
      this.setConfiguration(window.id, { cwd: projectId ? projectDirectory ?? null : this.directory() ?? null, profile: this.profile() });
      if (projectId) this.projectTargets.update(current => new Map(current).set(window.id, projectId));
    }
  }

  protected close(id: string): void {
    const restoreFocus = this.frames().find(frame => frame.model().id === id)?.containsFocus();
    this.windows.close(id);
    if (this.projectTargets().has(id) || this.projectAssociations().has(id)) this.associationCleared.emit(id);
    this.projectTargets.update(current => { const next = new Map(current); next.delete(id); return next; });
    this.configurations.update(current => { const next = new Map(current); next.delete(id); return next; });
    if (restoreFocus) this.focusAfterRender(this.windows.activeId());
  }

  private focusAfterRender(id: string | null): void {
    afterNextRender(() => {
      if (this.windows.activeId() !== id) return;
      if (id) {
        if (!this.terminals().find(view => view.windowId() === id)?.focus()) this.frames().find(frame => frame.model().id === id)?.focusFrame();
      }
      else this.createButton().nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }
}
