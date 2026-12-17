import { Injectable, signal } from '@angular/core';
import type { CustomProfileId, ProfileEdit, ProfileResult, ProfileState } from '../../../../shared/terminal-profiles';

@Injectable({ providedIn: 'root' })
export class TerminalProfilesService {
  readonly state = signal<ProfileState | null>(null);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly api = window.desktop?.terminal.profiles;

  async refresh(): Promise<void> { await this.change(api => api.list()); }
  async save(edit: ProfileEdit): Promise<boolean> { return this.change(api => api.save(edit)); }
  async remove(id: CustomProfileId, revision: number): Promise<boolean> { return this.change(api => api.remove(id, revision)); }

  private async change(operation: (api: NonNullable<typeof this.api>) => Promise<ProfileResult<ProfileState>>): Promise<boolean> {
    if (!this.api || this.busy()) return false;
    this.busy.set(true); this.message.set('');
    try {
      const result = await operation(this.api);
      if (result.ok) { this.state.set(result.value); return true; }
      this.message.set(result.message);
    } catch { this.message.set('El catálogo de perfiles no está disponible.'); }
    finally { this.busy.set(false); }
    return false;
  }
}
