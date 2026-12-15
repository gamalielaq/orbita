import { afterNextRender, Component, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { TerminalSize, TerminalState } from '../../../../shared/terminal-api';
import { TerminalService } from './terminal.service';

@Component({
  selector: 'orbita-terminal-view',
  standalone: true,
  template: `<div class="terminal-view-surface" #surface></div><p class="terminal-view-status" role="status" [title]="session()?.cwd ?? ''">{{ status() }}</p>`,
  host: { '[attr.data-session-id]': 'session()?.id ?? null', '(pointerdown)': 'focusOnChrome($event)' },
})
export class TerminalView {
  readonly windowId = input<string>();
  readonly cwd = input<string>();
  readonly canAutoFocus = input<(id: string) => boolean>();
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly service = inject(TerminalService);
  protected readonly status = signal('Iniciando terminal…');
  protected readonly session = signal<TerminalState | null>(null);
  private focusTerminal?: () => void;
  private terminalElement?: HTMLElement;

  focus(): boolean {
    if (!this.focusTerminal) return false;
    this.focusTerminal();
    return true;
  }

  protected focusOnChrome(event: PointerEvent): void {
    // xterm handles pointer input inside its own DOM, including selection and mouse reporting.
    if (event.button !== 0 || !(event.target instanceof Node) || this.terminalElement?.contains(event.target)) return;
    if (this.focus()) event.preventDefault();
  }

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const api = this.service.api;
      if (!api) { this.status.set('El puente de terminal no está disponible.'); return; }
      const host = this.surface().nativeElement;
      const initialFocus = host.ownerDocument.activeElement;
      const windowId = this.windowId();
      const frame = windowId ? host.closest('spatial-window-frame') : null;
      const terminal = new Terminal({ scrollback: 2000, fontSize: 13, theme: { background: '#101216', foreground: '#edf0f5' } });
      const fit = new FitAddon();
      let id: string | undefined;
      let stop: (() => void) | undefined;
      let disposed = false;
      let inputState: 'starting' | 'ready' | 'closed' = 'starting';
      let pendingInput = '';
      let writing = false;
      let resizeFrame = 0;
      let resizing = false;
      let resizePending = false;
      let size: TerminalSize | undefined;
      const error = () => { if (!disposed) this.status.set('La terminal no pudo completar la operación.'); };

      terminal.loadAddon(fit);
      terminal.open(host);
      this.terminalElement = terminal.element;
      this.focusTerminal = () => terminal.focus();
      const closeInput = () => { inputState = 'closed'; pendingInput = ''; };
      const fitSize = (): TerminalSize => {
        if (host.clientWidth > 0 && host.clientHeight > 0) {
          const proposed = fit.proposeDimensions();
          if (proposed && Number.isFinite(proposed.cols) && Number.isFinite(proposed.rows)) {
            const cols = Math.min(500, Math.max(2, proposed.cols));
            const rows = Math.min(300, Math.max(1, proposed.rows));
            if (cols !== terminal.cols || rows !== terminal.rows) terminal.resize(cols, rows);
          }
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
            if (result.ok) {
              size = next;
              this.session.update(current => current?.status === 'running' ? { ...current, ...next } : current);
            }
            else if (result.error.code !== 'NOT_RUNNING') error();
          }
        } catch { error(); }
        finally {
          resizing = false;
          if (resizePending) { resizePending = false; void resize(); }
        }
      };
      const scheduleResize = () => {
        if (!disposed && !resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; void resize(); });
      };
      const observer = new ResizeObserver(scheduleResize);
      observer.observe(host);
      void host.ownerDocument.fonts.ready.then(scheduleResize);
      const write = async () => {
        if (!id || writing || inputState !== 'ready') return;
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
        if (inputState === 'closed') return;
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
        const result = await api.createSession({ ...size, cwd: this.cwd() });
        if (!result.ok) { closeInput(); if (!disposed) this.status.set(result.error.message); return; }
        const key = result.value.id;
        if (disposed) { await api.closeSession(key); return; }
        id = key;
        this.session.set(result.value);
        stop = this.service.watch(key, {
          data: event => terminal.write(event.data, () => {
            if (!disposed) void api.acknowledge(key, event.sequence).catch(error);
          }),
          error: event => this.status.set(event.error.message),
          exit: event => {
            this.session.update(current => current ? { ...current, status: 'exited', exit: event.exit } : null);
            this.status.set(event.exit.reason === 'overflow' ? 'Sesión cerrada: se superó el límite de salida.'
              : `Sesión finalizada${event.exit.exitCode === null ? '' : ` · código ${event.exit.exitCode}`}`);
            closeInput();
            id = undefined;
            stop?.();
            void api.closeSession(key).catch(error);
          },
        });
        const attached = await api.attachOutput(key);
        if (disposed || !id) return;
        if (!attached.ok) {
          closeInput();
          stop?.(); id = undefined;
          this.status.set(attached.error.message);
          this.session.set(null);
          await api.closeSession(key);
          return;
        }
        inputState = 'ready';
        this.status.set(`En ejecución · ${result.value.profile}`);
        void write();
        scheduleResize();
        if (frame && windowId) {
          if (host.ownerDocument.activeElement === frame && this.canAutoFocus()?.(windowId)) this.focus();
        } else if (host.ownerDocument.activeElement === initialFocus) this.focus();
      };
      destroy.onDestroy(() => {
        disposed = true;
        closeInput();
        this.focusTerminal = undefined;
        this.terminalElement = undefined;
        observer.disconnect();
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
        input.dispose(); stop?.(); terminal.dispose();
        if (id) void api.closeSession(id).catch(() => {});
      });
      void start().catch(() => {
        closeInput(); stop?.();
        if (id) { const key = id; id = undefined; void api.closeSession(key).catch(() => {}); }
        error();
      });
    });
  }
}
