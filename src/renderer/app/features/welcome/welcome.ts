import { Component, output } from '@angular/core';

@Component({
  selector: 'orbita-welcome',
  standalone: true,
  templateUrl: './welcome.html',
  host: { class: 'orbita-welcome orbita-canvas-grid', 'aria-label': 'Welcome to Órbita' },
})
export class Welcome {
  readonly dismissed = output<void>();
  readonly openTerminal = output<void>();
  readonly pending = output<string>();
}
