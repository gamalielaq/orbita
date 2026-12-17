import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { DEFAULT_SETTINGS, type Settings } from '../../../../shared/settings-api';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly value = signal(DEFAULT_SETTINGS);
  readonly writable = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  private readonly api = window.desktop?.settings;
  private loading?: Promise<void>;

  constructor() {
    const destroy = inject(DestroyRef);
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    const prefersDark = signal(scheme.matches);
    const changed = (event: MediaQueryListEvent) => prefersDark.set(event.matches);
    scheme.addEventListener('change', changed);
    destroy.onDestroy(() => scheme.removeEventListener('change', changed));
    effect(() => {
      const mode = this.value().appearance.theme;
      document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && prefersDark()));
      document.documentElement.dataset.grid = this.value().workspace.grid ? 'visible' : 'hidden';
    });
  }

  ready(): Promise<void> {
    return this.loading ??= this.read();
  }

  private async read(): Promise<void> {
    if (!this.api) return;
    try {
      const result = await this.api.read();
      if (result.ok) { this.value.set(result.value.settings); this.writable.set(result.value.writable); this.message.set(result.value.message); }
      else this.message.set(result.message);
    } catch { this.message.set('Preferencias no disponibles.'); }
  }

  async save(value: Settings): Promise<boolean> {
    if (!this.api || !this.writable() || this.busy()) return false;
    this.busy.set(true);
    this.message.set('');
    try {
      const result = await this.api.save(value);
      if (result.ok) { this.value.set(result.value.settings); this.message.set('Preferencias guardadas.'); return true; }
      this.message.set(result.message);
    } catch { this.message.set('No se pudieron guardar las preferencias.'); }
    finally { this.busy.set(false); }
    return false;
  }
}
