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
              <span class="workspace-choice-heading"><span>{{ labels().get(entry.layout.id) ?? entry.layout.name }}</span>@if (entry.layout.id === collection().activeId) { <span class="workspace-active-marker"><span class="material-symbols-outlined" aria-hidden="true">check</span>Activo</span> }</span>
              @let sessions = live().get(entry.layout.id) ?? 0;
              @let terminals = entry.layout.windows.length;
              <small>{{ sessions }} {{ sessions === 1 ? 'sesión activa' : 'sesiones activas' }} · {{ terminals }} {{ terminals === 1 ? 'terminal' : 'terminales' }}</small>
            </button>
          </li>
        }
      </ul>
      @if (writable()) {
        <footer>
          <button class="workspace-new" type="button" [disabled]="busy() || collection().workspaces.length >= 16" [attr.aria-expanded]="creating()" (click)="creating.set(!creating())">
            <span class="material-symbols-outlined" aria-hidden="true">add</span>Nuevo espacio de trabajo
          </button>
          @if (creating()) {
            <button class="workspace-folder" type="button" [disabled]="busy() || !folderEnabled()" (click)="create.emit('folder')"><span class="material-symbols-outlined" aria-hidden="true">folder_open</span>Abrir carpeta</button>
            @if (!folderEnabled()) { <small>Revisa el estado de Proyectos o termina la selección pendiente.</small> }
            <button class="workspace-blank" type="button" [disabled]="busy()" (click)="create.emit('blank')"><span class="material-symbols-outlined" aria-hidden="true">space_dashboard</span>Espacio en blanco</button>
          }
          @if (collection().workspaces.length >= 16) { <small>Límite de 16 espacios alcanzado.</small> }
        </footer>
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
  readonly labels = input.required<ReadonlyMap<string, string>>();
  readonly folderEnabled = input.required<boolean>();
  readonly create = output<'folder' | 'blank'>();
  protected readonly open = signal(false);
  protected readonly creating = signal(false);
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
    if (event.newState === 'closed') this.creating.set(false);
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
}
