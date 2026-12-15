import { NgComponentOutlet } from '@angular/common';
import { Component, ElementRef, Injector, afterNextRender, inject, viewChild, viewChildren, type Type } from '@angular/core';
import { WorkspaceViewport } from './viewport/workspace-viewport';
import { DemoWindowContent } from './windows/demo-window-content';
import { SpatialWindowFrame } from './windows/spatial-window-frame';
import { SpatialWindowManager } from './windows/window-manager';

const contentTypes: ReadonlyMap<string, Type<unknown>> = new Map([['demo', DemoWindowContent]]);

@Component({
  selector: 'spatial-workspace',
  standalone: true,
  imports: [WorkspaceViewport, SpatialWindowFrame, NgComponentOutlet],
  template: `
    <workspace-viewport [worldBounds]="windows.windows()">
      <button #createButton workspace-action type="button" title="Nueva ventana" (click)="create()">+ Ventana</button>
      @for (window of windows.windows(); track window.id) {
        <spatial-window-frame [model]="window" [active]="windows.activeId() === window.id" [minSize]="windows.minSize"
          [begin]="beginGesture" (activated)="windows.select(window.id)" (closed)="close(window.id)"
          (geometryChange)="windows.setGeometry(window.id, $event)">
          <ng-container *ngComponentOutlet="contentType(window.kind)" />
        </spatial-window-frame>
      }
    </workspace-viewport>
  `,
})
export class SpatialWorkspace {
  protected readonly windows = new SpatialWindowManager({ width: 200, height: 145 }, { width: 340, height: 250 });
  private readonly viewport = viewChild.required(WorkspaceViewport);
  private readonly frames = viewChildren(SpatialWindowFrame);
  private readonly createButton = viewChild.required<ElementRef<HTMLButtonElement>>('createButton');
  private readonly injector = inject(Injector);
  private sequence = 0;

  protected readonly beginGesture = () => this.viewport().beginWorldInteraction();
  protected contentType(kind: string): Type<unknown> | null { return contentTypes.get(kind) ?? null; }

  protected create(): void {
    const window = this.windows.create('demo', `Ventana ${++this.sequence}`, this.viewport().visibleWorld());
    this.focusAfterRender(window.id);
  }

  protected close(id: string): void {
    const restoreFocus = this.frames().find(frame => frame.model().id === id)?.containsFocus();
    this.windows.close(id);
    if (restoreFocus) this.focusAfterRender(this.windows.activeId());
  }

  private focusAfterRender(id: string | null): void {
    afterNextRender(() => {
      if (this.windows.activeId() !== id) return;
      if (id) this.frames().find(frame => frame.model().id === id)?.focusFrame();
      else this.createButton().nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }
}
