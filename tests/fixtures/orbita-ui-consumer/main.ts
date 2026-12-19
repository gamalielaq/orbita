import { Component, OnDestroy, output, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ContextualPanel, IconButton, ModalPanelDirective, PanelHeader, type PanelMode } from 'orbita-ui';

@Component({ selector: 'draft-fixture', template: `<label>Draft <input id="draft" [value]="draft()" (input)="edit($event)"></label>
  <button id="increment" (click)="count.set(count()+1)">Increment</button><output id="count">{{count()}}</output>` })
class DraftFixture implements OnDestroy {
  readonly draft = signal('');
  readonly count = signal(0);
  readonly disposed = output<void>();
  edit(event: Event): void { this.draft.set((event.target as HTMLInputElement).value); }
  ngOnDestroy(): void { this.disposed.emit(); }
}
@Component({
  selector: 'consumer-root', imports: [ContextualPanel, IconButton, ModalPanelDirective, PanelHeader, DraftFixture],
  template: `<main #bounds id="bounds">
    <button id="open" (click)="mode.set('floating')">Open inspector</button>
    <button id="outside">Outside</button>
    <button id="dock" (click)="mode.set('docked')">Dock externally</button>
    <button id="float" (click)="mode.set('floating')">Float externally</button>
    <div id="theme-container" class="clip" [class.docked]="mode() === 'docked'">
      <oui-contextual-panel id="inspector" label="Inspector" [(mode)]="mode" [(width)]="width" [boundary]="bounds">
        <draft-fixture (disposed)="destroyed.set(destroyed()+1)" />
        <button ouiPanelActions ouiIconButton label="Custom action">+</button>
        <span ouiPanelFooter>Projected footer</span>
      </oui-contextual-panel>
    </div>
    <output id="destroyed">{{destroyed()}}</output>
    <button id="open-modal" #modalTrigger (click)="modal.open(modalTrigger)">Open modal</button>
    <dialog ouiModalPanel #modal="ouiModalPanel" aria-labelledby="modal-title" aria-describedby="modal-subtitle">
      <header ouiPanelHeader heading="New workspace" subtitle="Choose a method" headingId="modal-title" subtitleId="modal-subtitle"
        [closeTemplate]="modalClose" (closeRequested)="modal.close()">
        <span ouiPanelIcon aria-hidden="true">+</span>
        <button ouiPanelActions id="modal-action">Extra</button>
      </header>
      <input id="modal-draft" aria-label="Modal draft" autofocus>
      <footer><button (click)="modal.close()">Done</button></footer>
    </dialog>
    <ng-template #modalClose let-close="close"><button id="modal-close" (click)="close()">Close modal</button></ng-template>
  </main>`,
  styles: `:host { display:block; font-family:system-ui; } #bounds { position:relative; width:900px; max-width:95vw; height:640px; }
    .clip { width:60px; height:40px; overflow:hidden; transform:translateZ(0); }
    .clip.docked { width:640px; max-width:95vw; height:540px; }
    button { margin:4px; } input { width:130px; }`,
})
class Consumer {
  readonly mode = signal<PanelMode>('hidden');
  readonly width = signal<number | undefined>(undefined);
  readonly destroyed = signal(0);
}
void bootstrapApplication(Consumer).catch((error: unknown) => console.error(error));
