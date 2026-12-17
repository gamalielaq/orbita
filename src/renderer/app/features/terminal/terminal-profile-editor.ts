import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { IconButton } from 'orbita-ui';
import type { CustomProfile, CustomProfileId, ProfileDirectory } from '../../../../shared/terminal-profiles';
import { TerminalProfilesService } from './terminal-profiles.service';

@Component({
  selector: 'orbita-terminal-profile-editor', standalone: true, imports: [IconButton],
  template: `
    <button type="button" class="terminal-profile-button" (click)="open()">Perfiles…</button>
    <dialog #panel class="terminal-profile-dialog orbita-chrome" aria-label="Perfiles de terminal">
      <header><strong>Perfiles de terminal</strong><button ouiIconButton label="Cerrar perfiles" (click)="panel.close()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>
      @if (profiles.message() || profiles.state()?.message || message()) { <p role="status">{{ message() || profiles.message() || profiles.state()?.message }}</p> }
      <ul>
        @for (item of profiles.state()?.catalog?.profiles ?? []; track item.id) {
          <li><span>{{ item.name }} @if (!profiles.state()?.available?.includes(item.id)) { · no disponible }</span>
            <button type="button" [disabled]="working()" (click)="edit(item)">Editar</button>
            <button type="button" [disabled]="working() || !profiles.state()?.writable" (click)="requestRemoval.set(item.id)">Quitar</button></li>
        } @empty { <li>No hay perfiles personalizados.</li> }
      </ul>
      @if (requestRemoval(); as id) {
        <p>¿Quitar este perfil? Las terminales activas seguirán abiertas; las referencias guardadas requerirán escoger otro perfil.</p>
        <button type="button" [disabled]="working()" (click)="remove(id)">Confirmar baja</button>
        <button type="button" (click)="requestRemoval.set(null)">Cancelar</button>
      }
      @if (profiles.state()?.writable) {
        <form (submit)="save($event, name.value, argumentsBox.value)">
          <button type="button" (click)="edit(null)">Nuevo perfil</button>
          <label>Nombre <input #name [value]="draftName()" (input)="draftName.set(name.value)" maxlength="120" required></label>
          <button type="button" class="profile-choose-executable" [disabled]="working()" (click)="choose()">Seleccionar ejecutable…</button>
          <span class="terminal-profile-path">{{ executable() || 'Ningún ejecutable seleccionado' }}</span>
          <label>Argumentos (uno por línea; no incluyas contraseñas o tokens)
            <textarea #argumentsBox rows="3" maxlength="32768" [value]="args()" (input)="args.set(argumentsBox.value)"></textarea>
          </label>
          <label>Directorio inicial
            <select #policy [value]="directory()" (change)="changePolicy(policy.value)">
              <option value="home">Personal</option><option value="selected">Elegido en el workspace</option>
              <option value="project">Proyecto o worktree</option><option value="fixed">Ruta fija</option>
            </select>
          </label>
          @if (directory() === 'fixed') {
            <button type="button" class="profile-choose-directory" [disabled]="working()" (click)="chooseDirectory()">Elegir ruta fija…</button>
            <span class="terminal-profile-path">{{ fixedPath() || 'Sin ruta fija' }}</span>
          }
          <button type="submit" [disabled]="working() || !executable()">Guardar perfil</button>
        </form>
      }
    </dialog>`,
})
export class TerminalProfileEditor {
  protected readonly profiles = inject(TerminalProfilesService);
  protected readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  protected readonly requestRemoval = signal<CustomProfileId | null>(null);
  protected readonly draftName = signal('');
  protected readonly executable = signal('');
  protected readonly args = signal('');
  protected readonly directory = signal<ProfileDirectory['kind']>('home');
  protected readonly fixedPath = signal('');
  protected readonly picking = signal(false);
  protected readonly message = signal('');
  private editing: CustomProfileId | null = null;
  private token: string | null = null;
  private revision = 0;

  protected working(): boolean { return this.picking() || this.profiles.busy(); }
  protected open(): void { this.panel().nativeElement.showModal(); void this.profiles.refresh(); }
  protected edit(profile: CustomProfile | null): void {
    this.editing = profile?.id ?? null;
    this.revision = this.profiles.state()?.catalog.revision ?? 0;
    this.token = null;
    this.draftName.set(profile?.name ?? '');
    this.executable.set(profile?.executable ?? '');
    this.args.set(profile?.args.join('\n') ?? '');
    this.directory.set(profile?.directory.kind ?? 'home');
    this.fixedPath.set(profile?.directory.kind === 'fixed' ? profile.directory.path : '');
    this.requestRemoval.set(null);
    this.message.set('');
  }
  protected changePolicy(value: string): void {
    if (value === 'home' || value === 'project' || value === 'selected' || value === 'fixed') this.directory.set(value);
  }
  protected async choose(): Promise<void> {
    if (!this.profiles.api || this.working()) return;
    this.picking.set(true); this.message.set('');
    try {
      const result = await this.profiles.api.chooseExecutable();
      if (result.ok && result.value) { this.token = result.value.token; this.executable.set(result.value.path); }
      else if (!result.ok) this.message.set(result.message);
      else if (this.token) {
        this.token = null;
        this.executable.set(this.profiles.state()?.catalog.profiles.find(item => item.id === this.editing)?.executable ?? '');
      }
    } catch { this.message.set('No se pudo abrir el selector de ejecutables.'); }
    finally { this.picking.set(false); }
  }
  protected async chooseDirectory(): Promise<void> {
    if (this.working()) return;
    this.picking.set(true); this.message.set('');
    try {
      const result = await window.desktop?.terminal.chooseDirectory();
      if (result?.ok && result.value) this.fixedPath.set(result.value);
      else if (result && !result.ok) this.message.set(result.error.message);
    } catch { this.message.set('No se pudo abrir el selector de directorio.'); }
    finally { this.picking.set(false); }
  }
  protected async save(event: Event, name: string, args: string): Promise<void> {
    event.preventDefault(); this.message.set('');
    const kind = this.directory();
    const directory: ProfileDirectory = kind === 'fixed' ? { kind, path: this.fixedPath() } : { kind };
    if (await this.profiles.save({ id: this.editing, revision: this.editing ? this.revision : this.profiles.state()?.catalog.revision ?? 0,
      name, selection: this.token, args: args.split(/\r?\n/).filter(value => value.length > 0), directory })) this.edit(null);
  }
  protected async remove(id: CustomProfileId): Promise<void> {
    const revision = this.profiles.state()?.catalog.revision;
    if (revision !== undefined && await this.profiles.remove(id, revision)) this.edit(null);
  }
}
