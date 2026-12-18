import { afterNextRender, Component, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { IconButton } from 'orbita-ui';
import type { WorkspaceCollection } from '../../../shared/workspace-api';

@Component({
  selector: 'orbita-workspace-switcher', standalone: true, imports: [IconButton],
  template: `
    <button #trigger type="button" class="workspace-switch-trigger" [attr.aria-label]="'Espacio de trabajo: ' + name() + '. Cambiar espacio de trabajo'" aria-haspopup="dialog" aria-controls="workspace-switch-panel" [attr.aria-expanded]="open()" [disabled]="busy()" [title]="name()" (click)="toggle()">
      <span class="material-symbols-outlined workspace-trigger-icon" aria-hidden="true">workspaces</span>
      <span class="workspace-trigger-name">{{ name() }}</span><span class="material-symbols-outlined" aria-hidden="true">unfold_more</span>
    </button>
    <section #panel id="workspace-switch-panel" popover="auto" class="workspace-switch-panel orbita-chrome" role="dialog" aria-labelledby="workspace-switch-title" (beforetoggle)="onBeforeToggle($event)" (keydown.escape)="dismissFromKeyboard($event)" (toggle)="open.set(panel.matches(':popover-open'))">
      <header><h2 id="workspace-switch-title">Espacios de trabajo</h2><button ouiIconButton label="Cerrar selector de espacios de trabajo" (click)="close()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>
      <ul aria-label="Espacios de trabajo existentes">
        @for (entry of collection().workspaces; track entry.layout.id) {
          <li [class.workspace-is-active]="entry.layout.id === collection().activeId">
            <button type="button" class="workspace-choice" [attr.aria-current]="entry.layout.id === collection().activeId ? 'true' : null" [disabled]="busy()" (click)="close(); activated.emit(entry.layout.id)">
              <span class="workspace-choice-heading"><span>{{ entry.layout.name }}</span>@if (entry.layout.id === collection().activeId) { <span class="workspace-active-marker"><span class="material-symbols-outlined" aria-hidden="true">check</span>Activo</span> }</span>
              <small>{{ live().get(entry.layout.id) ?? 0 }} sesiones activas · {{ entry.layout.windows.length }} terminales</small>
            </button>
            <div class="workspace-row-actions">
              <button ouiIconButton [label]="'Renombrar ' + entry.layout.name" title="Renombrar espacio de trabajo" [disabled]="!writable() || busy()" (click)="edit(entry.layout.id, entry.layout.name)"><span class="material-symbols-outlined" aria-hidden="true">edit</span></button>
              <button ouiIconButton [label]="'Quitar ' + entry.layout.name" title="Eliminar espacio de trabajo" [disabled]="!writable() || busy() || collection().workspaces.length < 2" (click)="removed.emit(entry.layout.id)"><span class="material-symbols-outlined" aria-hidden="true">delete_outline</span></button>
            </div>
          </li>
        }
      </ul>
      @if (writable()) {
        <form (submit)="submit($event, workspaceName.value)">
          <label for="workspace-name-input"><span class="material-symbols-outlined" aria-hidden="true">{{ editing() ? 'edit' : 'add' }}</span>{{ editing() ? 'Renombrar espacio de trabajo' : 'Nuevo espacio de trabajo' }}</label>
          <div><input #workspaceName id="workspace-name-input" type="text" maxlength="120" required placeholder="Nombre del espacio" autocomplete="off" [value]="draft()" (input)="draft.set(workspaceName.value)">
          <button type="submit" [disabled]="busy() || !draft().trim()">{{ editing() ? 'Guardar' : 'Crear' }}</button></div>
          @if (editing()) { <button type="button" class="workspace-cancel-edit" (click)="edit(null, '')">Cancelar edición</button> }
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

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(this.position);
      observer.observe(this.trigger().nativeElement);
      observer.observe(this.panel().nativeElement);
      window.addEventListener('resize', this.position);
      destroy.onDestroy(() => { observer.disconnect(); window.removeEventListener('resize', this.position); });
    });
  }

  protected onBeforeToggle(event: ToggleEvent): void {
    if (event.newState === 'closed') this.edit(null, '');
  }

  close(): void {
    const panel = this.panel().nativeElement;
    const ownedFocus = panel.contains(document.activeElement);
    panel.hidePopover();
    if (ownedFocus) this.trigger().nativeElement.focus({ preventScroll: true });
  }

  protected dismissFromKeyboard(event: Event): void {
    event.preventDefault(); event.stopPropagation();
    this.close();
  }

  show(): void {
    if (this.busy()) return;
    const panel = this.panel().nativeElement;
    if (!panel.matches(':popover-open')) panel.showPopover({ source: this.trigger().nativeElement });
    this.position();
  }

  protected toggle(): void {
    if (this.panel().nativeElement.matches(':popover-open')) this.close(); else this.show();
  }

  private readonly position = (): void => {
    const panel = this.panel().nativeElement;
    if (!panel.matches(':popover-open')) return;
    const rect = this.trigger().nativeElement.getBoundingClientRect();
    const top = Math.max(8, rect.bottom + 6);
    panel.style.maxHeight = `${Math.max(0, innerHeight - top - 8)}px`;
    panel.style.top = `${top}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.getBoundingClientRect().width - 8))}px`;
  };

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
