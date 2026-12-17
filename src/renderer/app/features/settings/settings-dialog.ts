import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { IconButton } from 'orbita-ui';
import { DEFAULT_SETTINGS, SETTINGS_LIMITS, type Settings, type SettingsSection } from '../../../../shared/settings-api';
import type { WorkspaceCollection } from '../../../../shared/workspace-api';
import { BUILTIN_PROFILES, isBuiltinProfile, isCustomProfile } from '../../../../shared/terminal-profiles';
import { AgentLaunchDialog } from '../terminal/agent-launch-dialog';
import { TerminalProfileEditor } from '../terminal/terminal-profile-editor';
import { TerminalProfilesService } from '../terminal/terminal-profiles.service';
import { SettingsService } from './settings.service';

@Component({ selector: 'orbita-settings', standalone: true, imports: [IconButton, TerminalProfileEditor, AgentLaunchDialog], template: `
  <dialog #panel class="settings-dialog orbita-chrome" aria-labelledby="settings-title">
    <header><h1 id="settings-title">Configuración</h1><button ouiIconButton label="Cerrar configuración" (click)="panel.close()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>
    <nav aria-label="Secciones de configuración">
      @for (item of sections; track item.id) { <button type="button" [attr.aria-current]="section() === item.id ? 'true' : null" (click)="selectSection(item.id)">{{item.label}}</button> }
    </nav>
    @if (settings.message()) { <p class="settings-message" role="status">{{settings.message()}}</p> }
    <main>
      @switch (section()) {
        @case ('appearance') {
          <h2>Apariencia</h2><p>El tema se aplica también a los paneles y terminales.</p>
          <form (submit)="save($event)">
            <label>Tema<select #theme [value]="draft().appearance.theme" (change)="setTheme(theme.value)">
              <option value="dark">Oscuro</option><option value="light">Claro</option><option value="system">Sistema</option>
            </select></label>
            <div class="settings-preview" [attr.data-theme]="draft().appearance.theme">Vista previa del tema</div>
            <button type="submit" [disabled]="blocked()">Aplicar apariencia</button>
          </form>
        }
        @case ('workspace') {
          <h2>Workspace</h2>
          <form (submit)="save($event)">
            <label class="settings-check"><input type="checkbox" #grid [checked]="draft().workspace.grid" (change)="changeWorkspace({grid:grid.checked})"> Mostrar cuadrícula</label>
            <label>Ancho del panel en espacios nuevos (px)<input #width type="number" required [min]="limits.panelWidth[0]" [max]="limits.panelWidth[1]" [value]="draft().workspace.panelWidth" (input)="changeWorkspace({panelWidth:width.valueAsNumber})"></label>
            <label>Workspace de inicio (al volver a abrir)<select #startup [value]="draft().workspace.startupId ?? ''" (change)="changeWorkspace({startupId:startup.value || null})">
              <option value="" [selected]="!draft().workspace.startupId">Último espacio activo</option>
              @for (entry of collection()?.workspaces ?? []; track entry.layout.id) { <option [value]="entry.layout.id" [selected]="entry.layout.id === draft().workspace.startupId">{{entry.layout.name}}</option> }
              @if (unknownWorkspace()) { <option [value]="draft().workspace.startupId" selected disabled>Workspace no disponible</option> }
            </select></label>
            <button type="submit" [disabled]="blocked()">Aplicar workspace</button>
          </form>
        }
        @case ('terminal') {
          <h2>Terminal</h2>
          <form (submit)="save($event)">
            <label>Tamaño de texto (px)<input #size type="number" required [min]="limits.fontSize[0]" [max]="limits.fontSize[1]" [value]="draft().terminal.fontSize" (input)="changeTerminal({fontSize:size.valueAsNumber})"></label>
            <label>Historial de líneas<input #scroll type="number" required [min]="limits.scrollback[0]" [max]="limits.scrollback[1]" [value]="draft().terminal.scrollback" (input)="changeTerminal({scrollback:scroll.valueAsNumber})"></label>
            <label>Perfil de terminal en espacios nuevos<select #profile [value]="draft().terminal.defaultProfile" (change)="setProfile(profile.value)">
              <option value="auto" [selected]="draft().terminal.defaultProfile === 'auto'">Shell automática</option>
              @for (entry of choices(); track entry.id) { <option [value]="entry.id" [selected]="entry.id === draft().terminal.defaultProfile">{{entry.name}}</option> }
              @if (unknownProfile()) { <option [value]="draft().terminal.defaultProfile" selected disabled>Perfil no disponible</option> }
            </select></label>
            <button type="submit" [disabled]="blocked()">Aplicar terminal</button>
          </form>
          <orbita-terminal-profile-editor />
          <p><kbd>Ctrl+V</kbd>, <kbd>Ctrl+Shift+V</kbd> o <kbd>Shift+Insert</kbd> para pegar. <kbd>Ctrl+Shift+C</kbd> para copiar la selección.</p>
        }
        @case ('agents') { <h2>Agentes CLI</h2><p>Disponibilidad, rutas ejecutables y perfil preferido del lanzador.</p><orbita-agent-launch-dialog [manage]="true" /> }
        @case ('about') { <h2>Acerca de Órbita</h2><p>{{version()}}</p><p>{{platform}}</p><p>Documentación del proyecto: <code>docs/README.md</code>.</p><p>Preferencias y diagnósticos de ejecución locales. Esta pantalla no muestra rutas de usuario ni credenciales.</p> }
      }
      @if (editable(); as key) {
        <footer>
          @if (confirmReset() === key) {
            <p>¿Restablecer las preferencias de esta sección?</p>
            <button type="button" [disabled]="blocked()" (click)="reset(key)">Confirmar restablecimiento</button>
            <button type="button" (click)="confirmReset.set(null)">Cancelar</button>
          } @else { <button type="button" [disabled]="blocked()" (click)="confirmReset.set(key)">Restablecer sección</button> }
        </footer>
      }
    </main>
  </dialog>` })
export class SettingsDialog {
  readonly collection = input<WorkspaceCollection | null>();
  readonly version = input('');
  protected readonly platform = navigator.userAgent.includes('Windows') ? 'Windows · Aplicación de escritorio' : 'Aplicación de escritorio';
  protected readonly settings = inject(SettingsService);
  private readonly profiles = inject(TerminalProfilesService);
  private readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  protected readonly limits = SETTINGS_LIMITS;
  protected readonly sections = [{ id: 'appearance', label: 'Apariencia' }, { id: 'workspace', label: 'Workspace' }, { id: 'terminal', label: 'Terminal' }, { id: 'agents', label: 'Agentes' }, { id: 'about', label: 'Acerca de' }] as const;
  protected readonly section = signal<SettingsSection | 'agents' | 'about'>('appearance');
  protected readonly editable = computed(() => { const section = this.section(); return section === 'agents' || section === 'about' ? null : section; });
  protected readonly blocked = computed(() => this.settings.busy() || !this.settings.writable());
  protected readonly draft = signal(DEFAULT_SETTINGS);
  protected readonly confirmReset = signal<SettingsSection | null>(null);
  protected readonly choices = computed(() => (this.profiles.state()?.available ?? []).map(id => ({ id, name: isBuiltinProfile(id) ? BUILTIN_PROFILES[id] : this.profiles.state()?.catalog.profiles.find(item => item.id === id)?.name ?? id })));
  protected readonly unknownWorkspace = computed(() => !!this.draft().workspace.startupId && !this.collection()?.workspaces.some(entry => entry.layout.id === this.draft().workspace.startupId));
  protected readonly unknownProfile = computed(() => this.draft().terminal.defaultProfile !== 'auto' && !this.choices().some(entry => entry.id === this.draft().terminal.defaultProfile));

  async open(): Promise<void> {
    this.draft.set(this.settings.value());
    this.confirmReset.set(null);
    this.panel().nativeElement.showModal();
    await this.settings.ready();
    this.draft.set(this.settings.value());
  }
  protected selectSection(value: SettingsSection | 'agents' | 'about'): void {
    this.section.set(value); this.confirmReset.set(null);
    if (value === 'terminal' || value === 'agents') void this.profiles.refresh();
  }
  protected setTheme(theme: string): void {
    if (theme === 'dark' || theme === 'light' || theme === 'system') this.draft.update(value => ({ ...value, appearance: { theme } }));
  }
  protected changeWorkspace(patch: Partial<Settings['workspace']>): void { this.draft.update(value => ({ ...value, workspace: { ...value.workspace, ...patch } })); }
  protected changeTerminal(patch: Partial<Settings['terminal']>): void { this.draft.update(value => ({ ...value, terminal: { ...value.terminal, ...patch } })); }
  protected setProfile(profile: string): void { if (profile === 'auto' || isBuiltinProfile(profile) || isCustomProfile(profile)) this.changeTerminal({ defaultProfile: profile }); }
  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const key = this.editable();
    if (key && await this.settings.save({ ...this.settings.value(), [key]: this.draft()[key] })) this.confirmReset.set(null);
  }
  protected async reset(key: SettingsSection): Promise<void> {
    if (await this.settings.save({ ...this.settings.value(), [key]: DEFAULT_SETTINGS[key] })) {
      this.draft.update(value => ({ ...value, [key]: DEFAULT_SETTINGS[key] }));
      this.confirmReset.set(null);
    }
  }
}
