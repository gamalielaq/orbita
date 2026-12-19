import { Component, DestroyRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { IconButton, ModalPanelDirective } from 'orbita-ui';
import { AGENTS, isAgentId, type AgentCatalog, type AgentId, type AgentResult } from '../../../../shared/agent-api';
import type { GitWorktree } from '../../../../shared/git-api';
import { BUILTIN_PROFILES, isBuiltinProfile, isCustomProfile, type ProfileId } from '../../../../shared/terminal-profiles';
import { ProjectService } from '../projects/project.service';
import { TerminalProfilesService } from './terminal-profiles.service';

export interface AgentSelection { agent: AgentId; profile: ProfileId | 'auto'; projectId?: string; worktree?: string }

@Component({ selector: 'orbita-agent-launch-dialog', standalone: true, imports: [IconButton, ModalPanelDirective], template: `
  @if (showTrigger()) {
    <button type="button" [disabled]="disabled() || busy()" [class.shell-context-trigger]="compact()" [title]="manage() ? 'Configurar agentes CLI' : 'Lanzar agente CLI'" aria-haspopup="dialog" (click)="open()"><span class="material-symbols-outlined" aria-hidden="true">smart_toy</span><span>{{ manage() ? 'Configurar agentes…' : compact() ? 'Agentes CLI' : 'Agente CLI' }}</span>@if (compact()) { <span class="material-symbols-outlined selector-chevron" aria-hidden="true">expand_more</span> }</button>
  }
  <dialog ouiModalPanel #dialog="ouiModalPanel" class="terminal-profile-dialog orbita-chrome" [closeOnOutsideClick]="false" [attr.aria-label]="manage() ? 'Configurar agentes CLI' : 'Lanzar agente CLI'" (closed)="closed()">
    <header><strong>{{ manage() ? 'Configurar agentes CLI' : 'Lanzar agente CLI' }}</strong><button ouiIconButton label="Cerrar lanzador" (click)="dialog.close()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>
    @if (message()) { <p role="status">{{message()}}</p> }
    <form (submit)="submit($event)">
      <label>Agente<select #choice [value]="agent()" (change)="changeAgent(choice.value)">
        @for (entry of names; track entry.id) { <option [value]="entry.id" [selected]="agent() === entry.id">{{entry.name}}</option> }
      </select></label>
      <p role="status">{{ busy() ? 'Comprobando…' : selected()?.available ? 'Disponible · ' + (selected()?.mode === 'npm' ? 'paquete npm' : 'ejecutable') : 'No disponible. Instala el agente por separado o selecciona su ejecutable.' }}</p>
      @if (selected()?.configured; as path) { <span class="terminal-profile-path">{{path}}</span> }
      <div><button type="button" [disabled]="busy() || !catalog()?.writable" (click)="configure(false)">Elegir ejecutable…</button>
      @if (selected()?.configured) { <button type="button" [disabled]="busy() || !catalog()?.writable" (click)="configure(true)">Usar PATH</button> }
      <button type="button" [disabled]="busy()" (click)="refresh()">Actualizar</button></div>
      <label>Perfil de terminal<select #shell [value]="profile()" (change)="changeProfile(shell.value)">
        <option value="auto" [selected]="profile() === 'auto'">Shell automática</option>
        @for (entry of profileOptions(); track entry.id) { <option [value]="entry.id" [selected]="profile() === entry.id">{{entry.name}}</option> }
        @if (!profileAvailable()) { <option [value]="profile()" selected disabled>Perfil no disponible</option> }
      </select></label>
      @if (!manage()) { <label>Proyecto<select #project [value]="projectId() ?? ''" (change)="selectProject(project.value || null)">
        <option value="" [selected]="!projectId()">Directorio del perfil/workspace</option>
        @for (entry of projects.projects(); track entry.id) { <option [value]="entry.id" [selected]="projectId() === entry.id">{{entry.name}}</option> }
      </select></label>
      @if (projectId()) { <label>Worktree<select #tree (change)="worktree.set(tree.value || undefined)">
        <option value="" [selected]="!worktree()">Directorio raíz del proyecto</option>
        @for (entry of worktrees(); track entry.directory) { <option [value]="entry.directory">{{entry.branch ?? 'HEAD separado'}} · {{entry.directory}}</option> }
      </select></label> }
      }
      <button type="submit" [disabled]="disabled() || busy() || (manage() ? !catalog()?.writable : !selected()?.available) || !profileAvailable()">{{ manage() ? 'Guardar preferencia' : 'Abrir terminal dedicada' }}</button>
    </form>
  </dialog>` })
export class AgentLaunchDialog {
  readonly manage = input(false);
  readonly compact = input(false);
  readonly showTrigger = input(true);
  readonly disabled = input(false);
  readonly defaultProfile = input<ProfileId | 'auto'>('auto');
  readonly defaultProject = input<string>();
  readonly launched = output<AgentSelection>();
  protected readonly projects = inject(ProjectService);
  private readonly profiles = inject(TerminalProfilesService);
  private readonly api = window.desktop?.terminal.agents;
  private readonly modal = viewChild.required(ModalPanelDirective);
  private readonly destroy = inject(DestroyRef);
  protected readonly catalog = signal<AgentCatalog | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly agent = signal<AgentId>('opencode');
  protected readonly profile = signal<ProfileId | 'auto'>('auto');
  protected readonly projectId = signal<string | null>(null);
  protected readonly worktree = signal<string | undefined>(undefined);
  protected readonly worktrees = signal<readonly GitWorktree[]>([]);
  protected readonly names = (Object.keys(AGENTS) as AgentId[]).map(id => ({ id, name: AGENTS[id] }));
  protected readonly selected = computed(() => this.catalog()?.agents.find(item => item.id === this.agent()));
  protected readonly profileOptions = computed(() => (this.profiles.state()?.available ?? []).map(id => ({ id, name: isBuiltinProfile(id) ? BUILTIN_PROFILES[id] : this.profiles.state()?.catalog.profiles.find(item => item.id === id)?.name ?? id })));
  protected readonly profileAvailable = computed(() => this.profile() === 'auto' || this.profileOptions().some(item => item.id === this.profile()));
  private revision = 0;
  private generation = 0;

  canOpen(): boolean { return !this.disabled() && !this.busy() && !this.modal().isOpen(); }

  async open(returnFocus?: HTMLElement): Promise<void> {
    if (!this.canOpen()) return;
    this.generation++;
    this.modal().open(returnFocus);
    this.profile.set(this.defaultProfile());
    this.selectProject(this.defaultProject() ?? null);
    if (!this.profiles.state()) void this.profiles.refresh();
    await this.load(() => this.api!.list(), true);
  }
  protected closed(): void { this.generation++; this.revision++; }
  protected refresh(): void { void this.load(() => this.api!.list()); }
  protected configure(reset: boolean): void { void this.load(() => reset ? this.api!.reset(this.agent()) : this.api!.choose(this.agent())); }
  private async load(request: () => Promise<AgentResult<AgentCatalog>>, initial = false) {
    if (!this.api) { this.message.set('El lanzador está disponible en la aplicación de escritorio.'); return; }
    if (this.busy()) return;
    const generation = this.generation;
    this.busy.set(true); this.message.set('');
    try {
      const result = await request();
      if (generation !== this.generation || this.destroy.destroyed) return;
      if (!result.ok) { this.message.set(result.message); return; }
      this.catalog.set(result.value);
      if (initial) { this.agent.set(result.value.preferredAgent); this.profile.set(result.value.preferredProfile ?? this.defaultProfile()); }
    } catch { if (generation === this.generation && !this.destroy.destroyed) this.message.set('No se pudo consultar el lanzador.'); }
    finally { this.busy.set(false); }
  }
  protected changeAgent(value: string): void { if (isAgentId(value)) this.agent.set(value); }
  protected changeProfile(value: string): void { if (value === 'auto' || isBuiltinProfile(value) || isCustomProfile(value)) this.profile.set(value); }
  protected selectProject(id: string | null): void {
    const revision = ++this.revision;
    this.projectId.set(id); this.worktree.set(undefined); this.worktrees.set([]);
    if (id) void window.desktop?.projects.git.inspect(id).then(result => {
      if (!this.destroy.destroyed && revision === this.revision && result.ok) this.worktrees.set(result.value.worktrees.filter(tree => !tree.prunable && !tree.bare));
    }).catch(() => {});
  }
  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.disabled() || this.busy() || !this.profileAvailable()) return;
    if (this.manage()) {
      if (!this.api || !this.catalog()?.writable) return;
      this.busy.set(true);
      try {
        const result = await this.api.remember(this.agent(), this.profile());
        this.message.set(result.ok ? 'Preferencia guardada.' : result.message);
      } catch { this.message.set('No se pudo guardar la preferencia.'); }
      finally { this.busy.set(false); }
      return;
    }
    if (!this.selected()?.available) return;
    const selection = { agent: this.agent(), profile: this.profile(), projectId: this.projectId() ?? undefined, worktree: this.worktree() };
    this.modal().close();
    this.launched.emit(selection);
    if (this.catalog()?.writable) void this.api?.remember(selection.agent, selection.profile).catch(() => {});
  }
}
