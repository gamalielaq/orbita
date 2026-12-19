import { ChangeDetectionStrategy, Component, TemplateRef, booleanAttribute, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { IconButton } from '../icon-button/icon-button';

export interface PanelCloseContext {
  readonly close: () => void;
}

/** Optional presentation only. Wire closeRequested to the owning panel's close method. */
@Component({
  selector: 'header[ouiPanelHeader]',
  imports: [NgTemplateOutlet, IconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-content select="[ouiPanelIcon]" />
    <div class="oui-heading">
      <h2 [id]="headingId()">{{ heading() }}</h2>
      @if (subtitle()) { <p [id]="subtitleId()">{{ subtitle() }}</p> }
    </div>
    <div class="oui-heading-actions">
      <ng-content select="[ouiPanelActions]" />
      @if (showClose()) {
        @if (closeTemplate(); as template) {
          <ng-container *ngTemplateOutlet="template; context: { close: requestClose }" />
        } @else {
          <button ouiIconButton [label]="closeLabel()" (click)="requestClose()">
            <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        }
      }
    </div>
  `,
  styleUrl: './panel-header.css',
})
export class PanelHeader {
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  readonly headingId = input<string>();
  readonly subtitleId = input<string>();
  readonly showClose = input(true, { transform: booleanAttribute });
  readonly closeLabel = input('Close panel');
  readonly closeTemplate = input<TemplateRef<PanelCloseContext> | null>(null);
  readonly closeRequested = output<void>();
  protected readonly requestClose = () => this.closeRequested.emit();
}
