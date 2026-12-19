import { Component, ElementRef, computed, input, output, viewChild } from '@angular/core';
import { PopoverDirective } from 'orbita-ui';
import { AGENTS, type AgentId } from '../../../../shared/agent-api';
import type { ProfileId } from '../../../../shared/terminal-profiles';
import { AgentLaunchDialog, type AgentSelection } from './agent-launch-dialog';

export interface AgentPanelEntry {
  readonly windowId: string;
  readonly agent: AgentId;
  readonly title: string;
  readonly status: string;
  readonly running: boolean;
  readonly cwd: string | null;
  readonly projectId: string | null;
  readonly selected: boolean;
}

@Component({
  selector: 'orbita-agent-panel',
  imports: [PopoverDirective, AgentLaunchDialog],
  templateUrl: './agent-panel.html',
  styleUrl: './agent-panel.scss',
})
export class AgentPanel {
  readonly entries = input<readonly AgentPanelEntry[]>([]);
  readonly workspaceName = input('Espacio actual');
  readonly projectNames = input<ReadonlyMap<string, string>>(new Map());
  readonly disabled = input(false);
  readonly defaultProfile = input<ProfileId | 'auto'>('auto');
  readonly defaultProject = input<string>();
  readonly focused = output<string>();
  readonly launched = output<AgentSelection>();
  protected readonly names = AGENTS;
  protected readonly runningCount = computed(() => this.entries().filter(entry => entry.running).length);
  private readonly popover = viewChild.required(PopoverDirective);
  private readonly launcher = viewChild.required(AgentLaunchDialog);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  protected context(entry: AgentPanelEntry): string {
    return this.projectNames().get(entry.projectId ?? '') ?? entry.cwd ?? this.workspaceName();
  }

  protected focus(entry: AgentPanelEntry): void {
    if (this.disabled()) return;
    this.popover().close();
    this.focused.emit(entry.windowId);
  }

  protected create(): void {
    if (this.disabled() || !this.launcher().canOpen()) return;
    this.popover().close();
    void this.launcher().open(this.trigger().nativeElement);
  }
}
