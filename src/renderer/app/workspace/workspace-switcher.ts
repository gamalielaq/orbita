import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { IconButton } from 'orbita-ui';
import type { Project } from '../../../shared/project-api';
import type { WorkspaceCollection } from '../../../shared/workspace-api';

@Component({
  selector: 'orbita-workspace-switcher', standalone: true, imports: [IconButton],
  templateUrl: './workspace-switcher.html',
  styleUrl: './workspace-switcher.scss',
})
export class WorkspaceSwitcher {
  readonly projects = input.required<readonly Project[]>();
  readonly countedProject = input<string | null>(null);
  readonly worktreeCount = input<number>();
  readonly removed = output<string>();
  protected readonly projectById = computed(() => new Map(this.projects().map(project => [project.id, project])));
  private readonly launcher = viewChild.required<ElementRef<HTMLDialogElement>>('launcher');
  private hoverTimer?: ReturnType<typeof setTimeout>;
  private preview = false;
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

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.cancelHover());
    afterNextRender(() => {
      const observer = new ResizeObserver(this.position);
      observer.observe(this.trigger().nativeElement);
      observer.observe(this.panel().nativeElement);
      observer.observe(this.launcher().nativeElement);
      window.addEventListener('resize', this.position);
      destroy.onDestroy(() => { observer.disconnect(); window.removeEventListener('resize', this.position); });
    });
  }

  protected resetPreview(): void { this.preview = false; }

  close(): void {
    const panel = this.panel().nativeElement;
    const launcher = this.launcher().nativeElement;
    const ownedFocus = panel.contains(document.activeElement) || launcher.open;
    if (launcher.open) launcher.close();
    if (panel.matches(':popover-open')) panel.hidePopover();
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

  protected hover(event: PointerEvent): void {
    this.cancelHover();
    if (event.pointerType !== 'mouse' || event.buttons || this.busy()) return;
    this.hoverTimer = setTimeout(() => {
      if (this.busy() || this.panel().nativeElement.matches(':popover-open')) return;
      this.show();
      this.preview = true;
    }, 160);
  }

  protected cancelHover(): void { clearTimeout(this.hoverTimer); }

  protected startCreation(): void {
    this.panel().nativeElement.hidePopover();
    const dialog = this.launcher().nativeElement;
    dialog.showModal();
    dialog.scrollTop = 0;
    this.position();
  }

  protected back(): void {
    this.launcher().nativeElement.close();
    this.show();
    this.panel().nativeElement.querySelector<HTMLButtonElement>('.workspace-new')?.focus();
  }

  protected toggle(): void {
    this.cancelHover();
    if (this.preview) { this.preview = false; return; }
    if (this.panel().nativeElement.matches(':popover-open')) this.close(); else this.show();
  }

  private readonly position = (): void => {
    const dialog = this.launcher().nativeElement;
    const panel = dialog.open ? dialog : this.panel().nativeElement;
    if (!dialog.open && !panel.matches(':popover-open')) return;
    const rect = this.trigger().nativeElement.getBoundingClientRect();
    const top = Math.max(8, rect.bottom + 4);
    panel.style.maxHeight = `${Math.min(560, Math.max(0, innerHeight - top - 8))}px`;
    panel.style.top = `${top}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.getBoundingClientRect().width - 8))}px`;
  };
}
