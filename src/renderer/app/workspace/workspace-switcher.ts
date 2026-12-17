import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { IconButton } from 'orbita-ui';
import type { WorkspaceCollection } from '../../../shared/workspace-api';

@Component({
  selector: 'orbita-workspace-switcher', standalone: true, imports: [IconButton],
  template: `
    <button #trigger type="button" class="workspace-switch-trigger" aria-label="Cambiar workspace" aria-haspopup="dialog" [attr.aria-expanded]="open()" (click)="toggle()">
      <span>{{ name() }}</span><span class="material-symbols-outlined" aria-hidden="true">unfold_more</span>
    </button>
    <section #panel popover="auto" class="workspace-switch-panel orbita-chrome" role="dialog" aria-label="Workspaces" (toggle)="open.set(panel.matches(':popover-open'))">
      <header><strong>Workspaces</strong><button ouiIconButton label="Cerrar selector de workspaces" (click)="panel.hidePopover()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>
      <ul>
        @for (entry of collection().workspaces; track entry.layout.id) {
          <li>
            <button type="button" class="workspace-choice" [attr.aria-current]="entry.layout.id === collection().activeId ? 'true' : null" [disabled]="busy()" (click)="panel.hidePopover(); activated.emit(entry.layout.id)">
              <span>{{ entry.layout.name }}</span><small>{{ live().get(entry.layout.id) ?? 0 }} activas · {{ entry.layout.windows.length }} terminales</small>
            </button>
            <button ouiIconButton [label]="'Renombrar ' + entry.layout.name" [disabled]="!writable() || busy()" (click)="edit(entry.layout.id, entry.layout.name)"><span class="material-symbols-outlined" aria-hidden="true">edit</span></button>
            <button ouiIconButton [label]="'Quitar ' + entry.layout.name" [disabled]="!writable() || busy() || collection().workspaces.length < 2" (click)="removed.emit(entry.layout.id)"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
          </li>
        }
      </ul>
      @if (writable()) {
        <form (submit)="submit($event, workspaceName.value)">
          <label for="workspace-name-input">{{ editing() ? 'Renombrar workspace' : 'Nuevo workspace' }}</label>
          <div><input #workspaceName id="workspace-name-input" type="text" maxlength="120" required [value]="draft()" (input)="draft.set(workspaceName.value)">
          <button type="submit" [disabled]="busy() || !draft().trim()">{{ editing() ? 'Guardar' : 'Crear' }}</button></div>
          @if (editing()) { <button type="button" (click)="edit(null, '')">Cancelar edición</button> }
        </form>
      }
    </section>`,
})
export class WorkspaceSwitcher {
  readonly name = input.required<string>();
  readonly collection = input.required<WorkspaceCollection>();
  readonly busy = input(false);
  readonly writable = input(true);
  readonly live = input<ReadonlyMap<string, number>>(new Map());
  readonly activated = output<string>();
  readonly removed = output<string>();
  readonly saved = output<{ id: string | null; name: string }>();
  protected readonly open = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  close(): void { this.panel().nativeElement.hidePopover(); }

  protected toggle(): void {
    const panel = this.panel().nativeElement;
    if (panel.matches(':popover-open')) { panel.hidePopover(); return; }
    const rect = this.trigger().nativeElement.getBoundingClientRect();
    panel.style.top = `${rect.bottom + 6}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 328))}px`;
    panel.showPopover({ source: this.trigger().nativeElement });
  }

  protected edit(id: string | null, name: string): void {
    this.editing.set(id); this.draft.set(name);
    if (id) this.host.nativeElement.querySelector('input')?.focus();
  }

  protected submit(event: Event, name: string): void {
    event.preventDefault();
    if (!name.trim() || this.busy()) return;
    this.saved.emit({ id: this.editing(), name });
    this.edit(null, '');
  }
}
