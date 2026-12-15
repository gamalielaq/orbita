import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { TerminalSize } from '../../../../shared/terminal-api';
import { TerminalService } from './terminal.service';

@Component({
  selector: 'orbita-terminal-view',
  standalone: true,
  template: `<div class="terminal-view-surface" #surface></div><p class="terminal-view-status" role="status">{{ status() }}</p>`,
})
export class TerminalView {
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly service = inject(TerminalService);
  protected readonly status = signal('Iniciando terminal…');

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const api = this.service.api;
      if (!api) { this.status.set('El puente de terminal no está disponible.'); return; }
      const host = this.surface().nativeElement;
      const terminal = new Terminal({ scrollback: 2000, fontSize: 13, theme: { background: '#101216', foreground: '#edf0f5' } });
      const fit = new FitAddon();
      let id: string | undefined;
      let stop: (() => void) | undefined;
      let disposed = false;
      let pendingInput = '';
      let writing = false;
      let resizeFrame = 0;
      let resizing = false;
      let resizePending = false;
      let size: TerminalSize | undefined;
      const error = () => { if (!disposed) this.status.set('La terminal no pudo completar la operación.'); };

      terminal.loadAddon(fit);
      terminal.open(host);
      const fitSize = (): TerminalSize => {
        if (host.clientWidth > 0 && host.clientHeight > 0) {
          const proposed = fit.proposeDimensions();
          if (proposed) terminal.resize(Math.min(500, Math.max(2, proposed.cols)), Math.min(300, Math.max(1, proposed.rows)));
        }
        return { cols: terminal.cols, rows: terminal.rows };
      };
      const resize = async () => {
        if (!id || disposed) return;
        if (resizing) { resizePending = true; return; }
        resizing = true;
        try {
          const next = fitSize();
          if (next.cols !== size?.cols || next.rows !== size.rows) {
            const result = await api.resize(id, next);
            if (result.ok) size = next;
            else if (result.error.code !== 'NOT_RUNNING') error();
          }
        } catch { error(); }
        finally {
          resizing = false;
          if (resizePending) { resizePending = false; void resize(); }
        }
      };
      const observer = new ResizeObserver(() => {
        if (!resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; void resize(); });
      });
      observer.observe(host);
      const write = async () => {
        if (!id || writing) return;
        writing = true;
        try {
          while (pendingInput.length && id && !disposed) {
            let end = Math.min(pendingInput.length, 16 * 1024);
            if (end < pendingInput.length && /[\uD800-\uDBFF]/.test(pendingInput[end - 1])) end--;
            const data = pendingInput.slice(0, end);
            pendingInput = pendingInput.slice(end);
            const result = await api.write(id, data);
            if (!result.ok) { pendingInput = ''; if (result.error.code !== 'NOT_RUNNING') error(); break; }
          }
        } catch { error(); }
        finally { writing = false; }
      };
      const input = terminal.onData(data => {
        if (!id) return;
        if (pendingInput.length + data.length > 64 * 1024) { this.status.set('Entrada demasiado grande; divide el texto antes de pegar.'); return; }
        pendingInput += data;
        void write();
      });
      terminal.attachCustomKeyEventHandler(event => {
        if (event.type !== 'keydown' || !event.ctrlKey || event.altKey || event.metaKey) return true;
        const key = event.key.toLowerCase();
        if (key === 'c' && (event.shiftKey || terminal.hasSelection())) {
          event.preventDefault();
          if (terminal.hasSelection()) {
            const clipboard = navigator.clipboard;
            if (clipboard) void clipboard.writeText(terminal.getSelection()).catch(error);
            else error();
          }
          return false;
        }
        if (key === 'v' && event.shiftKey) {
          event.preventDefault();
          const clipboard = navigator.clipboard;
          if (clipboard) void clipboard.readText().then(text => { if (!disposed) terminal.paste(text); }).catch(error);
          else error();
          return false;
        }
        return true;
      });

      const start = async () => {
        size = fitSize();
        const result = await api.createSession(size);
        if (!result.ok) { if (!disposed) this.status.set(result.error.message); return; }
        const key = result.value.id;
        if (disposed) { await api.closeSession(key); return; }
        id = key;
        this.status.set(`En ejecución · ${result.value.profile}`);
        stop = this.service.watch(key, {
          data: event => terminal.write(event.data, () => {
            if (!disposed) void api.acknowledge(key, event.sequence).catch(error);
          }),
          error: event => this.status.set(event.error.message),
          exit: event => {
            this.status.set(event.exit.reason === 'overflow' ? 'Sesión cerrada: se superó el límite de salida.'
              : `Sesión finalizada${event.exit.exitCode === null ? '' : ` · código ${event.exit.exitCode}`}`);
            pendingInput = '';
            id = undefined;
            stop?.();
            void api.closeSession(key).catch(error);
          },
        });
        const attached = await api.attachOutput(key);
        if (!disposed && !attached.ok) { this.status.set(attached.error.message); await api.closeSession(key); }
        if (!disposed) { void resize(); terminal.focus(); }
      };
      destroy.onDestroy(() => {
        disposed = true;
        observer.disconnect();
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
        input.dispose(); stop?.(); terminal.dispose();
        if (id) void api.closeSession(id).catch(() => {});
      });
      void start().catch(error);
    });
  }
}
