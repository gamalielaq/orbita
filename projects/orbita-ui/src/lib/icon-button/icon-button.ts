import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';

/** A native button with an accessible name and a themeable icon-sized hit target. */
@Component({
  selector: 'button[ouiIconButton]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<ng-content />',
  styleUrl: './icon-button.css',
  host: {
    '[attr.type]': 'type()',
    '[attr.aria-label]': 'label()',
    '[disabled]': 'disabled()',
  },
})
export class IconButton {
  readonly label = input.required<string>();
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly disabled = input(false, { transform: booleanAttribute });
}
