import { Component, input, output } from '@angular/core';
import { IconButton } from 'orbita-ui';

@Component({
  selector: 'orbita-shell-header', standalone: true,
  imports: [IconButton], templateUrl: './shell-header.html',
  host: { class: 'orbita-chrome' },
})
export class ShellHeader {
  readonly welcome = input(false);
  readonly workspaceName = input('Principal');
  readonly workspaceSwitcher = input(false);
  readonly workspaceReady = input(false);
  readonly settingsEnabled = input(false);
  readonly terminalRequested = output<void>();
  readonly settingsRequested = output<void>();
  readonly windowCount = input(0);
  readonly version = input('');
  readonly persistence = input('');
  readonly dismissWelcome = output<void>();
  readonly showWelcome = output<void>();
  readonly pending = output<string>();
}
