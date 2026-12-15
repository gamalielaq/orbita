import { Component, signal } from '@angular/core';
import { TerminalView } from './terminal-view';

@Component({
    selector: 'orbita-terminal-lab',
    standalone: true,
    imports: [TerminalView],
    template: `
    <main class="terminal-lab">
      <header><h1>Órbita · Laboratorio de terminal</h1>
        <button type="button" (click)="open.set(!open())">{{ open() ? 'Cerrar terminal' : 'Abrir terminal' }}</button>
      </header>
      @if (open()) { <orbita-terminal-view /> }
    </main>
  `,
})
export class TerminalLab { protected readonly open = signal(false); }
