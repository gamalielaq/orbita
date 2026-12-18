import { Component, input, output } from '@angular/core';

const items = [
  { label: 'Workspaces', icon: 'workspaces' }, { label: 'Projects', icon: 'folder_open' },
  { label: 'Files', icon: 'description' }, { label: 'Git and worktrees', icon: 'account_tree' },
  { label: 'AI agents', icon: 'smart_toy' }, { label: 'Tasks', icon: 'checklist' },
  { label: 'Automations', icon: 'bolt' },
] as const;

@Component({
  selector: 'orbita-navigation-rail', standalone: true,
  host: { class: 'orbita-chrome' },
  template: `<nav aria-label="Workspace navigation" class="shell-activity w-rail shrink-0 flex flex-col items-center justify-between py-md border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest z-20">
    <div class="flex flex-col items-center gap-sm" [class.opacity-60]="welcome()">
      @for (item of visibleItems(); track item.icon) {
        <button type="button" [attr.aria-label]="item.label" [attr.aria-disabled]="enabled(item.icon) ? null : 'true'" [title]="enabled(item.icon) ? (item.icon === 'workspaces' ? 'Espacios de trabajo' : 'Projects') : 'Not available yet'" (click)="activate(item.label, item.icon)"
          [attr.aria-haspopup]="item.icon === 'workspaces' && workspacesEnabled() ? 'dialog' : null"
          [attr.aria-expanded]="!welcome() && projectsEnabled() && item.icon === 'folder_open' ? projectsOpen() : null" [attr.aria-controls]="item.icon === 'workspaces' && workspacesEnabled() ? 'workspace-switch-panel' : !welcome() && projectsEnabled() && item.icon === 'folder_open' ? 'orbita-project-panel' : null"
          [attr.aria-current]="!welcome() && item.icon === 'workspaces' ? 'page' : null"
          [class.rail-current]="!welcome() && item.icon === 'workspaces'"
          class="relative w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
          @if (!welcome() && item.icon === 'workspaces') { <span class="absolute -left-1.5 w-0.5 h-4 rounded-full bg-accent" aria-hidden="true"></span> }
          <span class="material-symbols-outlined text-headline-md" aria-hidden="true">{{ item.icon }}</span>
        </button>
      }
    </div>
    <div class="flex flex-col items-center gap-sm">
      @if (!welcome()) {
        <button type="button" aria-label="Reset viewport" title="Reset viewport" (click)="resetViewport.emit()" class="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
          <span class="material-symbols-outlined text-headline-md" aria-hidden="true">center_focus_strong</span>
        </button>
      }
      <button type="button" aria-label="Settings" [attr.aria-disabled]="settingsEnabled() ? null : 'true'" [title]="settingsEnabled() ? 'Configuración' : 'Not available yet'" (click)="settingsEnabled() ? settingsRequested.emit() : pending.emit('Settings')" class="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
        <span class="material-symbols-outlined text-headline-md" aria-hidden="true">tune</span>
      </button>
    </div>
  </nav>`,
})
export class NavigationRail {
  readonly welcome = input(false);
  readonly pending = output<string>();
  readonly projectsOpen = input(false);
  readonly projectsEnabled = input(true);
  readonly projectsRequested = output<void>();
  readonly workspacesEnabled = input(false);
  readonly workspacesRequested = output<void>();
  readonly settingsEnabled = input(false);
  readonly settingsRequested = output<void>();
  protected enabled(icon: string): boolean { return icon === 'workspaces' ? this.workspacesEnabled() : icon === 'folder_open' && !this.welcome() && this.projectsEnabled(); }
  protected activate(label: string, icon: string): void {
    if (icon === 'workspaces' && this.workspacesEnabled()) this.workspacesRequested.emit();
    else if (!this.welcome() && this.projectsEnabled() && icon === 'folder_open') this.projectsRequested.emit();
    else this.pending.emit(label);
  }
  readonly resetViewport = output<void>();
  protected visibleItems(): readonly { label: string; icon: string }[] {
    return this.welcome() ? items.filter(item => ['workspaces', 'folder_open', 'account_tree', 'smart_toy'].includes(item.icon)) : items;
  }
}
