import { Component, DestroyRef, ElementRef, TemplateRef, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import {ChatService,type Command} from './chat.service';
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
  readonly space=input.required<string>();
  readonly hasRoot=input(false);
  private readonly service=inject(ChatService);
  protected readonly chat=computed(()=>this.service.for(this.space()));
  protected readonly agents=computed<AssistantAgent[]>(()=>{
    const c=this.chat(), s=c.state();
    return s?.connected?[{id:'codex',name:'Codex',models:s.models,modelsState:c.waiting()?'loading':s.models.length?'ready':'error',
      modelsMessage:c.waiting()?'Consultando…':c.error()|| (s.models.length?s.account+' · '+s.version:'Conexión sin verificar. Actualiza el catálogo.')}]:[];
  });
  protected readonly running=computed(()=>this.chat().state()?.running.includes(this.chat().focus()));
  protected call(command:Command){void this.service.call(this.chat(),command);}
  protected connect(kind:'connect'|'choose'|'disconnect'|'refresh'){
    this.call({kind});
    this.chat().open.set(true);
    this.closeSelector();
  }
  protected switchThread(id:string){
    const c=this.chat(); c.focus.set(id); c.error.set('');
    if(id&&!c.state()?.running.includes(id))this.call({kind:'read',id});
  }
  protected parts(text:string){return text.split('`'+'`'+'`');}
  protected copy(text:string){void navigator.clipboard.writeText(text).catch(()=>this.chat().error.set('No se pudo copiar.'));}
  readonly selection = model<AssistantSelection | null>(null);
  protected readonly value=computed(()=>this.chat().composing());
  readonly disabled = input(false);
  readonly active = input(true);
  readonly attachmentsEnabled = input(false);
  readonly dictationEnabled = input(false);
  readonly submitted = output<AssistantSubmission>();
  readonly agentRequested = output<AssistantAgentRequest>();
  readonly modelsRequested = output<string>();
  readonly modelsRefreshRequested = output<string>();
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
  protected readonly canSubmit = computed(() => !this.blocked() && !this.running()&&!this.chat().waiting()&&!this.chat().pending&&!!this.value().trim()&&this.value().length<=8000 && !!this.selectedAgent() && !!this.selectedModel());
  protected readonly expanded = computed(() => !!this.currentPopover());
  private readonly currentPopover = signal<PopoverRef | null>(null);
  private readonly popovers = inject(PopoverService);
  private readonly surface = viewChild.required<ElementRef<HTMLFormElement>>('composer');
  private readonly textarea = viewChild.required<ElementRef<HTMLTextAreaElement>>('writing');
  private readonly selectorTemplate = viewChild.required<TemplateRef<unknown>>('modelSelector');

  constructor() {
    effect(()=>{
      const s=this.chat().state();
      const m=s?.models.find(item=>s.selected?item.id===s.selected:item.isDefault);
      this.selection.set(m?{agentId:'codex',modelId:m.id}:null);
    });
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
    const preview = this.preview();
    if (preview) this.modelsRequested.emit(preview.id);
  }

  protected browse(agent: AssistantAgent): void {
    if (this.blocked()) return;
    this.previewId.set(agent.id);
    this.modelsRequested.emit(agent.id);
  }
  protected choose(agent: AssistantAgent, entry: AssistantModel): void {
    if (this.blocked()) return;
    this.call({kind:'select',model:entry.id});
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
  protected submit(event?: Event): void {
    event?.preventDefault();
    const selection = this.selection();
    if (!this.canSubmit() || !selection) return;
    this.closeSelector();
    const c=this.chat();
    c.open.set(true); c.pending=this.value();
    this.call({kind:'send',text:c.pending,model:selection.modelId,id:c.focus()||undefined,tools:this.hasRoot()&&c.tools()});
  }
  protected writingKey(event: KeyboardEvent): void {
    if (!event.isComposing && !event.altKey && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) this.submit(event);
  }
  private matchesModel(entry: AssistantModel, term: string): boolean {
    return `${entry.name} ${entry.description}`.toLocaleLowerCase('es').includes(term);
  }
  private closeSelector(): void { this.currentPopover()?.close(); }
}
