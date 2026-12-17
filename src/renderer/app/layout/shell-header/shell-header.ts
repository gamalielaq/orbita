import { Component, input, output } from '@angular/core';
import { ShellStatus } from '../shell-status/shell-status';

@Component({
  selector: 'orbita-shell-header', standalone: true,
  imports: [ShellStatus], templateUrl: './shell-header.html',
  host: { class: 'orbita-chrome' },
})
export class ShellHeader {
  readonly welcome = input(false);
  readonly workspaceName = input('Principal');
  readonly workspaceSwitcher = input(false);
  readonly activeProjectName = input('Projects');
  readonly projectsEnabled = input(false);
  readonly projectsRequested = output<void>();
  readonly windowCount = input(0);
  readonly version = input('');
  readonly persistence = input('');
  readonly dismissWelcome = output<void>();
  readonly showWelcome = output<void>();
  readonly pending = output<string>();
}
