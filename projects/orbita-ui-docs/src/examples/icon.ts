import { Component, signal } from '@angular/core';
import { IconButton } from 'orbita-ui';

@Component({
  selector: 'demo-icon', imports: [IconButton],
  template: `
    <button ouiIconButton label="Favorito" [attr.aria-pressed]="saved()"
      (click)="saved.set(!saved())">{{ saved() ? '★' : '☆' }}</button>
    <button ouiIconButton label="Eliminar" disabled>×</button>
  `
})
export class IconExample {
  readonly saved = signal(false);
}
