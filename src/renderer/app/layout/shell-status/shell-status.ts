import { Component, input } from '@angular/core';

@Component({
  selector: 'orbita-shell-status', standalone: true,
  template: `<span class="shell-status inline-flex items-center gap-xs font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums" [title]="message() || version()" aria-label="Application status">
    <span class="shell-status-dot" aria-hidden="true"></span>
    <span>{{ message() || 'Espacio local' }}</span><span class="shell-status-count">{{ count() }} {{ count() === 1 ? 'terminal' : 'terminales' }}</span>
  </span>`,
})
export class ShellStatus {
  readonly version = input('');
  readonly message = input('');
  readonly count = input(0);
}
