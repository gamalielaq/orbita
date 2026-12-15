import { Component } from '@angular/core';
import { ApplicationShell } from './layout/application-shell/application-shell';
import { TerminalLab } from './features/terminal/terminal-lab';

@Component({
  selector: 'workspace-root',
  standalone: true,
  imports: [ApplicationShell, TerminalLab],
  templateUrl: './app.html',
})
export class App { protected readonly terminalLab = location.search === '?terminal-lab=1'; }
