import {
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ChatService, type Command } from './chat.service';
import { IconButton, PopoverDirective, PopoverService, type PopoverRef } from 'orbita-ui';
import type { AssistantAgent, AssistantModel, AssistantSelection } from './assistant-composer.types';

/** Workspace-scoped view. The chat service owns drafts and executions. */
@Component({
  selector: 'orbita-assistant-composer',
  imports: [IconButton, PopoverDirective],
  templateUrl: './assistant-composer.html',
  styleUrl: './assistant-composer.scss',
})
export class AssistantComposer {
  readonly space = input.required<string>();
  readonly hasRoot = input(false);
  private readonly service = inject(ChatService);
  private readonly activeAgent = signal<'codex' | 'opencode'>('codex');
  protected readonly chat = computed(() => this.service.for(this.space(), this.activeAgent()));
  protected readonly agents = computed<AssistantAgent[]>(() => {
    this.agentRevision();
    const c = this.chat();
    return c.agents().filter((agent) => agent.status !== 'missing').map((agent) => {
      const other = this.service.peek(this.space(), agent.id);
      const s = other?.state();
      const supported = agent.id === 'codex' || agent.id === 'opencode';
      const models = supported && s?.connected ? s.models : [];
      const status = agent.status === 'no-adapter' ? 'Sin adaptador de chat'
        : agent.status === 'incompatible' ? 'Versión incompatible'
        : supported && s?.connected && models.length ? agent.id === 'opencode' ? 'Catálogo disponible · cuenta sin verificar' : 'Disponible'
        : supported && (s?.error || other?.error()) ? s?.error || other?.error()
        : 'Instalado · comprobación pendiente';
      return {
        id: agent.id,
        name: agent.name,
        models,
        availability: status,
        modelsState: models.length ? 'ready' : agent.status === 'installed' && supported && other?.waiting() ? 'loading' : 'error',
        modelsMessage: models.length ? `${s?.account ?? ''} · ${agent.version || s?.version}`
          : supported && other?.waiting() ? `Consultando modelos de ${agent.name}…` : status,
      };
    });
  });
  protected readonly running = computed(() =>
    this.chat().runningLocal().has(this.chat().focus()) || !!this.chat().state()?.running.includes(this.chat().focus()));
  protected call(command: Command) {
    void this.service.call(this.chat(), command);
  }
  protected connect(kind: 'connect' | 'choose' | 'disconnect' | 'refresh') {
    this.call({ kind });
    this.chat().open.set(true);
    this.closeSelector();
  }
  protected switchThread(id: string) {
    const c = this.chat();
    c.focus.set(id);
    c.error.set('');
    if (id && !c.state()?.running.includes(id)) this.call({ kind: 'read', id });
  }
  protected markdown(text: string) {
    return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|^#{1,4} [^\n]+)/gm).map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
        return { kind: 'strong', text: part.slice(2, -2) };
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
        return { kind: 'code', text: part.slice(1, -1) };
      if (/^#{1,4} /.test(part)) return { kind: 'heading', text: part.replace(/^#+ /, '') };
      return { kind: 'text', text: part };
    });
  }
  protected parts(text: string) {
    return text.split('```').map((part, i) => (i % 2 ? part.replace(/^[a-zA-Z0-9_+.-]*\r?\n/, '') : part));
  }
  protected copy(text: string) {
    void (window.desktop?.clipboard ?? navigator.clipboard).writeText(text).catch(() => this.chat().error.set('No se pudo copiar.'));
  }
  readonly selection = model<AssistantSelection | null>(null);
  protected readonly value = computed(() => this.chat().composing());
  readonly disabled = input(false);
  readonly active = input(true);
  readonly attachmentsEnabled = input(false);
  readonly dictationEnabled = input(false);
  readonly attachmentRequested = output<void>();
  readonly dictationRequested = output<void>();
  protected readonly selectorId = `assistant-selector-${crypto.randomUUID()}`;
  protected readonly query = signal('');
  private readonly agentRevision = signal(0);
  protected readonly previewId = signal<string | null>(null);
  protected readonly selectorHeight = signal(280);
  protected readonly blocked = computed(() => this.disabled() || !this.active());
  protected readonly selectedAgent = computed(() =>
    this.agents().find((agent) => agent.id === this.selection()?.agentId),
  );
  protected readonly selectedModel = computed(() =>
    this.selectedAgent()?.models.find((entry) => entry.id === this.selection()?.modelId),
  );
  protected readonly matchingAgents = computed(() => {
    const term = this.query().trim().toLocaleLowerCase('es');
    return this.agents().filter(
      (agent) =>
        agent.name.toLocaleLowerCase('es').includes(term) ||
        agent.models.some((entry) => this.matchesModel(entry, term)),
    );
  });
  protected readonly preview = computed(
    () => this.matchingAgents().find((agent) => agent.id === this.previewId()) ?? this.matchingAgents()[0],
  );
  protected readonly matchingModels = computed(() => {
    const agent = this.preview();
    const term = this.query().trim().toLocaleLowerCase('es');
    if (!agent) return [];
    return agent.name.toLocaleLowerCase('es').includes(term)
      ? agent.models
      : agent.models.filter((entry) => this.matchesModel(entry, term));
  });
  protected readonly canSubmit = computed(
    () =>
      !this.blocked() &&
      !this.running() &&
      !this.chat().waiting() &&
      !this.chat().pending &&
      !!this.value().trim() &&
      this.value().length <= 8000 &&
      !!this.selectedAgent() &&
      !!this.selectedModel() &&
      this.selectedAgent()?.id === this.chat().agent,
  );
  protected readonly expanded = computed(() => !!this.currentPopover());
  private readonly currentPopover = signal<PopoverRef | null>(null);
  private readonly popovers = inject(PopoverService);
  private readonly surface = viewChild.required<ElementRef<HTMLFormElement>>('composer');
  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('writing');
  private readonly selectorTemplate = viewChild.required<TemplateRef<unknown>>('modelSelector');

  constructor() {
    effect(() => {
      const s = this.chat().state();
      const current = untracked(() => this.selection());
      const m = s?.models.find((item) => s.selected ? item.id === s.selected
        : current?.agentId === s.agent ? item.id === current.modelId : item.isDefault);
      const next = m && s ? { agentId: s.agent, modelId: m.id } : null;
      if (current?.agentId !== next?.agentId || current?.modelId !== next?.modelId) this.selection.set(next);
    });
    effect(() => {
      if (this.blocked()) this.closeSelector();
    });
    inject(DestroyRef).onDestroy(() => this.closeSelector());
  }

  protected toggleSelector(): void {
    if (this.expanded()) this.closeSelector();
    else this.openSelector();
  }
  protected openSelector(event?: Event): void {
    event?.preventDefault();
    if (this.blocked() || this.expanded()) return;
    const chat = this.chat();
    void this.service.detect(chat).then(() => {
      if (this.expanded() && this.preview()) this.prepare(this.preview()!.id);
    });
    this.query.set('');
    this.previewId.set(this.selectedAgent()?.id ?? this.agents()[0]?.id ?? null);
    const available = Math.max(0, this.surface().nativeElement.getBoundingClientRect().top - 20);
    this.selectorHeight.set(Math.min(280, available));
    const ref = this.popovers.open(this.surface().nativeElement, this.selectorTemplate(), {
      position: 'top-center',
      gap: 12,
      width: 560,
      maxWidth: 'calc(100vw - 16px)',
      maxHeight: this.selectorHeight(),
      autoFocus: true,
    });
    this.currentPopover.set(ref);
    ref.closed.subscribe(() => {
      if (this.currentPopover() === ref) this.currentPopover.set(null);
    });
  }

  protected browse(agent: AssistantAgent): void {
    if (this.blocked()) return;
    this.previewId.set(agent.id);
  }
  protected activate(agent: AssistantAgent): void {
    this.browse(agent);
    this.prepare(agent.id);
  }
  protected refreshAgent(agent: AssistantAgent): void {
    this.prepare(agent.id, true);
  }
  private prepare(agent: string, force = false): void {
    if (agent === 'codex') void this.service.prepareCodex(this.service.for(this.space(), 'codex'), force);
    if (agent === 'opencode') void this.service.prepareOpenCode(this.service.for(this.space(), 'opencode'), force);
    this.agentRevision.update(value => value + 1);
  }
  protected choose(agent: AssistantAgent, entry: AssistantModel): void {
    if (this.blocked()) return;
    if (agent.id !== 'codex' && agent.id !== 'opencode') return;
    this.activeAgent.set(agent.id);
    this.call({ kind: 'select', model: entry.id });
    this.selection.set({ agentId: agent.id, modelId: entry.id });
    this.closeSelector();
    this.textarea().nativeElement.focus({ preventScroll: true });
  }
  protected navigateAgents(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(
      this.currentPopover()?.element.querySelectorAll<HTMLButtonElement>('.assistant-agent') ?? [],
    );
    const index = buttons.findIndex((button) => button === event.currentTarget);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }
  protected submit(event?: Event): void {
    event?.preventDefault();
    const selection = this.selection();
    if (!this.canSubmit() || !selection) return;
    this.closeSelector();
    const c = this.chat();
    c.open.set(true);
    c.pending = this.value();
    c.pendingId = '';
    this.call({
      kind: 'send',
      text: c.pending,
      model: selection.modelId,
      id: c.focus() || undefined,
      tools: c.agent === 'codex' && this.hasRoot() && c.tools(),
    });
    c.tools.set(false);
  }
  protected writingKey(event: KeyboardEvent): void {
    if (!event.isComposing && !event.altKey && event.key === 'Enter' && (event.ctrlKey || event.metaKey))
      this.submit(event);
  }
  private matchesModel(entry: AssistantModel, term: string): boolean {
    return `${entry.name} ${entry.description}`.toLocaleLowerCase('es').includes(term);
  }
  private closeSelector(): void {
    this.currentPopover()?.close();
  }
}
