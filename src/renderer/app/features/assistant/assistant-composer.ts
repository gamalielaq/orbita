import { Component, DestroyRef, ElementRef, TemplateRef, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import { IconButton, PopoverDirective, PopoverService, type PopoverRef } from 'orbita-ui';
import type { AssistantAgent, AssistantAgentRequest, AssistantModel, AssistantSelection, AssistantSubmission } from './assistant-composer.types';

/** UI only: the consumer supplies the catalog and handles every integration intent. */
@Component({
  selector: 'orbita-assistant-composer',
  imports: [IconButton, PopoverDirective],
  templateUrl: './assistant-composer.html',
  styleUrl: './assistant-composer.scss',
})
export class AssistantComposer {
  readonly agents = input<readonly AssistantAgent[]>([]);
  readonly selection = model<AssistantSelection | null>(null);
  readonly value = model('');
  readonly disabled = input(false);
  readonly active = input(true);
  readonly attachmentsEnabled = input(false);
  readonly dictationEnabled = input(false);
  readonly submitted = output<AssistantSubmission>();
  readonly agentRequested = output<AssistantAgentRequest>();
  readonly attachmentRequested = output<void>();
  readonly dictationRequested = output<void>();
  protected readonly selectorId = `assistant-selector-${crypto.randomUUID()}`;
  protected readonly query = signal('');
  protected readonly previewId = signal<string | null>(null);
  protected readonly agentName = signal('');
  protected readonly modelName = signal('');
  protected readonly selectorHeight = signal(280);
  protected readonly blocked = computed(() => this.disabled() || !this.active());
  protected readonly selectedAgent = computed(() => this.agents().find(agent => agent.id === this.selection()?.agentId));
  protected readonly selectedModel = computed(() => this.selectedAgent()?.models.find(entry => entry.id === this.selection()?.modelId));
  protected readonly matchingAgents = computed(() => {
    const term = this.query().trim().toLocaleLowerCase('es');
    return this.agents().filter(agent => agent.name.toLocaleLowerCase('es').includes(term) || agent.models.some(entry => this.matchesModel(entry, term)));
  });
  protected readonly preview = computed(() => this.matchingAgents().find(agent => agent.id === this.previewId()) ?? this.matchingAgents()[0]);
  protected readonly matchingModels = computed(() => {
    const agent = this.preview(); const term = this.query().trim().toLocaleLowerCase('es');
    if (!agent) return [];
    return agent.name.toLocaleLowerCase('es').includes(term) ? agent.models : agent.models.filter(entry => this.matchesModel(entry, term));
  });
  protected readonly canSubmit = computed(() => !this.blocked() && !!this.value().trim() && !!this.selectedAgent() && !!this.selectedModel());
  protected readonly addError = computed(() => {
    const name = this.agentName().trim(); const model = this.modelName().trim();
    if (!name || !model) return 'Escribe el nombre del agente y de su modelo.';
    if (name.length > 80 || model.length > 120 || /[\u0000-\u001f]/.test(name + model)) return 'Usa nombres válidos de hasta 80 y 120 caracteres.';
    if (this.agents().some(agent => agent.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) return 'Ya existe un agente con ese nombre.';
    return '';
  });
  protected readonly expanded = computed(() => !!this.currentPopover());
  private readonly currentPopover = signal<PopoverRef | null>(null);
  private readonly popovers = inject(PopoverService);
  private readonly surface = viewChild.required<ElementRef<HTMLFormElement>>('composer');
  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('writing');
  private readonly selectorTemplate = viewChild.required<TemplateRef<unknown>>('modelSelector');

  constructor() {
    effect(() => { if (this.blocked()) this.closeSelector(); });
    inject(DestroyRef).onDestroy(() => this.closeSelector());
  }

  protected toggleSelector(): void { if (this.expanded()) this.closeSelector(); else this.openSelector(); }
  protected openSelector(event?: Event): void {
    event?.preventDefault();
    if (this.blocked() || this.expanded()) return;
    this.query.set('');
    this.previewId.set(this.selectedAgent()?.id ?? this.agents()[0]?.id ?? null);
    const available = Math.max(0, this.surface().nativeElement.getBoundingClientRect().top - 20);
    this.selectorHeight.set(Math.min(280, available));
    const ref = this.popovers.open(this.surface().nativeElement, this.selectorTemplate(), {
      position: 'top-center', gap: 12, width: 560, maxWidth: 'calc(100vw - 16px)',
      maxHeight: this.selectorHeight(), autoFocus: true,
    });
    this.currentPopover.set(ref);
    ref.closed.subscribe(() => { if (this.currentPopover() === ref) this.currentPopover.set(null); });
  }

  protected browse(agent: AssistantAgent): void { if (!this.blocked()) this.previewId.set(agent.id); }
  protected choose(agent: AssistantAgent, entry: AssistantModel): void {
    if (this.blocked()) return;
    this.selection.set({ agentId: agent.id, modelId: entry.id });
    this.closeSelector();
    this.textarea().nativeElement.focus({ preventScroll: true });
  }
  protected navigateAgents(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(this.currentPopover()?.element.querySelectorAll<HTMLButtonElement>('.assistant-agent') ?? []);
    const index = buttons.findIndex(button => button === event.currentTarget);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }
  protected addAgent(event: Event, ref: PopoverRef): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.blocked() || this.addError()) return;
    this.agentRequested.emit({ name: this.agentName().trim(), modelName: this.modelName().trim() });
    this.agentName.set(''); this.modelName.set(''); this.query.set('');
    ref.close();
  }
  protected submit(event?: Event): void {
    event?.preventDefault();
    const selection = this.selection();
    if (!this.canSubmit() || !selection) return;
    this.closeSelector();
    this.submitted.emit({ text: this.value(), selection: { ...selection } });
  }
  protected writingKey(event: KeyboardEvent): void {
    if (!event.isComposing && !event.altKey && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) this.submit(event);
  }
  private matchesModel(entry: AssistantModel, term: string): boolean {
    return `${entry.name} ${entry.description}`.toLocaleLowerCase('es').includes(term);
  }
  private closeSelector(): void { this.currentPopover()?.close(); }
}
