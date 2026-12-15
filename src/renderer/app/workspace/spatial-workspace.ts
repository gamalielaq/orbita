import { Component, ElementRef, Injector, afterNextRender, inject, signal, viewChild, viewChildren } from '@angular/core';
import { TerminalService } from '../features/terminal/terminal.service';
import { TerminalView } from '../features/terminal/terminal-view';
import { WorkspaceViewport } from './viewport/workspace-viewport';
import { DemoWindowContent } from './windows/demo-window-content';
import { SpatialWindowFrame } from './windows/spatial-window-frame';
import { SpatialWindowManager } from './windows/window-manager';

@Component({
  selector: 'spatial-workspace',
  standalone: true,
  imports: [WorkspaceViewport, SpatialWindowFrame, TerminalView, DemoWindowContent],
  template: `
    <workspace-viewport [worldBounds]="windows.windows()">
      <button #createButton workspace-action type="button" [title]="demo ? 'Nueva ventana' : 'Nueva terminal'" (click)="create()">{{ demo ? '+ Ventana' : '+ Terminal' }}</button>
      <button workspace-action type="button" [hidden]="demo" [disabled]="choosing()" [attr.title]="directory() ?? 'Usar el directorio personal por defecto'" (click)="chooseDirectory()">Directorio…</button>
      <span workspace-action class="terminal-directory-error" [hidden]="!directoryError()" role="alert">{{ directoryError() }}</span>
      @for (window of windows.windows(); track window.id) {
        <spatial-window-frame [model]="window" [active]="windows.activeId() === window.id" [minSize]="windows.minSize"
          [begin]="beginGesture" (activated)="windows.select(window.id)" (closed)="close(window.id)"
          (geometryChange)="windows.setGeometry(window.id, $event)">
          @if (window.kind === 'terminal') {
            <orbita-terminal-view [windowId]="window.id" [cwd]="directories.get(window.id)" [canAutoFocus]="isActive" />
          } @else {
            <workspace-demo-window-content />
          }
        </spatial-window-frame>
      }
    </workspace-viewport>
  `,
})
export class SpatialWorkspace {
  protected readonly demo = location.search === '?workspace-demo=1';
  protected readonly windows = new SpatialWindowManager({ width: 200, height: 145 }, this.demo ? { width: 340, height: 250 } : { width: 560, height: 340 });
  protected readonly directory = signal<string | undefined>(undefined);
  protected readonly choosing = signal(false);
  protected readonly directoryError = signal('');
  protected readonly directories = new Map<string, string>();
  private readonly service = inject(TerminalService);
  private readonly viewport = viewChild.required(WorkspaceViewport);
  private readonly frames = viewChildren(SpatialWindowFrame);
  private readonly terminals = viewChildren(TerminalView);
  private readonly createButton = viewChild.required<ElementRef<HTMLButtonElement>>('createButton');
  private readonly injector = inject(Injector);
  private sequence = 0;

  protected readonly beginGesture = () => this.viewport().beginWorldInteraction();
  protected readonly isActive = (id: string) => this.windows.activeId() === id;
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

  protected create(): void {
    const window = this.windows.create(this.demo ? 'demo' : 'terminal', `${this.demo ? 'Ventana' : 'Terminal'} ${++this.sequence}`, this.viewport().visibleWorld());
    const directory = this.directory();
    if (directory) this.directories.set(window.id, directory);
    this.focusAfterRender(window.id);
  }

  protected close(id: string): void {
    const restoreFocus = this.frames().find(frame => frame.model().id === id)?.containsFocus();
    this.windows.close(id);
    this.directories.delete(id);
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
