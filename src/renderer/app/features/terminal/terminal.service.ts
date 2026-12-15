import { Injectable } from '@angular/core';
import type { TerminalApi, TerminalData, TerminalErrorEvent, TerminalExitEvent } from '../../../../shared/terminal-api';

type Observer = { data(event: TerminalData): void; exit(event: TerminalExitEvent): void; error(event: TerminalErrorEvent): void };

@Injectable({ providedIn: 'root' })
export class TerminalService {
    private readonly observers = new Map<string, Observer>();
    private unsubscribe: (() => void)[] = [];

    get api(): TerminalApi | undefined { return window.desktop?.terminal; }

    watch(id: string, observer: Observer): () => void {
        const api = this.api;
        if (!api || this.observers.has(id)) throw new Error('La sesión no admite otra vista de salida.');
        if (!this.observers.size) this.unsubscribe = [
            api.onData(event => this.observers.get(event.id)?.data(event)),
            api.onExit(event => this.observers.get(event.id)?.exit(event)),
            api.onError(event => this.observers.get(event.id)?.error(event)),
        ];
        this.observers.set(id, observer);
        return () => {
            if (this.observers.get(id) !== observer) return;
            this.observers.delete(id);
            if (!this.observers.size) for (const remove of this.unsubscribe.splice(0)) remove();
        };
    }
}
