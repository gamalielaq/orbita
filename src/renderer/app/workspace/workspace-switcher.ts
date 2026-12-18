import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { IconButton, PopoverDirective } from 'orbita-ui';
import type { Project } from '../../../shared/project-api';
import type { WorkspaceCollection } from '../../../shared/workspace-api';

@Component({
  selector: 'orbita-workspace-switcher', standalone: true, imports: [IconButton, PopoverDirective],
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
  readonly name = input.required<string>();
  readonly collection = input.required<WorkspaceCollection>();
  readonly busy = input(false);
  readonly writable = input(true);
  readonly live = input<ReadonlyMap<string, number>>(new Map());
  readonly activated = output<string>();
  readonly labels = input.required<ReadonlyMap<string, string>>();
  readonly folderEnabled = input.required<boolean>();
  readonly create = output<'folder' | 'blank'>();

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly popover = viewChild.required(PopoverDirective);

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(this.position);
      observer.observe(this.trigger().nativeElement);
      observer.observe(this.launcher().nativeElement);
      window.addEventListener('resize', this.position);
      destroy.onDestroy(() => { observer.disconnect(); window.removeEventListener('resize', this.position); });
    });
  }

  close(): void {
    this.popover().close();
    const launcher = this.launcher().nativeElement;
    if (launcher.open) {
      launcher.close();
      this.trigger().nativeElement.focus({ preventScroll: true });
    }
  }

  protected dismissFromKeyboard(event: Event): void {
    event.preventDefault(); event.stopPropagation();
    this.close();
  }

  show(): void {
    if (!this.busy()) this.popover().open();
  }

  protected startCreation(): void {
    this.popover().close();
    const dialog = this.launcher().nativeElement;
    dialog.showModal();
    dialog.scrollTop = 0;
    this.position();
  }

  protected back(): void {
    this.launcher().nativeElement.close();
    this.popover().open().element.querySelector<HTMLButtonElement>('.workspace-new')?.focus();
  }

  private readonly position = (): void => {
    const dialog = this.launcher().nativeElement;
    if (!dialog.open) return;
    const panel = dialog;
    const rect = this.trigger().nativeElement.getBoundingClientRect();
    const top = Math.max(8, rect.bottom + 4);
    panel.style.maxHeight = `${Math.min(560, Math.max(0, innerHeight - top - 8))}px`;
    panel.style.top = `${top}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.getBoundingClientRect().width - 8))}px`;
  };
}
