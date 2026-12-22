import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { ASSISTANT_CATALOG_MESSAGES, parseCodexModelsResult } from '../../../../shared/assistant-api';
import type { AssistantModel } from './assistant-composer.types';

@Injectable({ providedIn: 'root' })
export class CodexModelCatalogService {
  readonly models = signal<readonly AssistantModel[]>([]);
  readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly message = signal('Explora Codex para consultar sus modelos.');
  private readonly api = window.desktop?.assistant;
  private destroyed = false;

  constructor() { inject(DestroyRef).onDestroy(() => { this.destroyed = true; }); }

  async load(refresh = false): Promise<void> {
    if (this.destroyed || this.state() === 'loading' || (!refresh && this.state() !== 'idle')) return;
    if (!this.api) { this.state.set('error'); this.message.set('El catálogo de Codex requiere el puente de escritorio.'); return; }
    this.state.set('loading');
    this.message.set('Consultando modelos de Codex…');
    this.models.set([]);
    try {
      const value: unknown = await this.api.listCodexModels();
      if (this.destroyed) return;
      const result = parseCodexModelsResult(value);
      if (!result?.ok) {
        this.state.set('error'); this.message.set(result && !result.ok ? result.message : ASSISTANT_CATALOG_MESSAGES.FAILED);
        return;
      }
      this.models.set(result.models.map(model => ({ id: model.id, name: model.name, description: model.description })));
      this.state.set('ready');
      this.message.set(result.models.length ? 'Catálogo real de Codex · envío todavía simulado.' : 'Codex no devolvió modelos disponibles.');
    } catch {
      if (!this.destroyed) { this.state.set('error'); this.message.set(ASSISTANT_CATALOG_MESSAGES.FAILED); }
    }
  }
}
