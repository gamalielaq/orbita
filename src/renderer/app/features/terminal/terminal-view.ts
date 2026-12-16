import { afterNextRender, Component, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { TerminalSize, TerminalState } from '../../../../shared/terminal-api';
import type { SavedTerminal } from '../../../../shared/workspace-api';
import { TerminalService } from './terminal.service';
import { DirectoryPicker } from './directory-picker';
import type { DirectoryListing } from '../../../../shared/directory-api';
import type { TerminalResult } from '../../../../shared/terminal-api';

@Component({
    selector: 'orbita-terminal-view',
    standalone: true,
    imports: [DirectoryPicker],
    template: `<div class="terminal-view-surface">
      <div class="terminal-emulator" #surface></div>
      @if (directoryPrompt(); as prompt) {
        @if (directoryPosition(); as position) {
          <orbita-directory-picker [cwd]="prompt.cwd" [offset]="position.top" [rowHeight]="position.row" [surfaceHeight]="position.height"
            [list]="listDirectories" [change]="changeDirectory" (closed)="focus()" />
        }
      }
    </div>
    <div><p class="terminal-view-status" role="status" [title]="session()?.cwd ?? cwd() ?? ''">{{ status() }}</p>
    @if (failed() && windowId()) {
      <div class="terminal-repair">
        <select class="terminal-profile" aria-label="Shell de esta terminal" [value]="repairProfile()" (change)="changeProfile($event)">
          <option value="auto">Automática</option><option value="pwsh">PowerShell 7</option>
          <option value="powershell">Windows PowerShell</option><option value="cmd">CMD</option>
        </select>
        <button type="button" [disabled]="selecting()" [title]="repairCwd() ?? 'Directorio personal'" (click)="chooseRepairDirectory()">Directorio…</button>
        <button type="button" (click)="repairCwd.set(null)">Personal</button>
        <button type="button" [disabled]="selecting()" (click)="configurationChange.emit({ profile: repairProfile(), cwd: repairCwd() })">Reintentar</button>
      </div>
    }</div>`,
    host: { '[attr.data-session-id]': 'session()?.id ?? null', '(pointerdown)': 'focusOnChrome($event)' },
})
export class TerminalView {
    readonly windowId = input<string>();
    readonly cwd = input<string>();
    readonly profile = input<SavedTerminal['profile']>('auto');
    readonly configurationChange = output<SavedTerminal>();
    readonly canAutoFocus = input<(id: string) => boolean>();
    private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
    private readonly service = inject(TerminalService);
    protected readonly status = signal('Iniciando terminal…');
    protected readonly session = signal<TerminalState | null>(null);
    protected readonly failed = signal(false);
    protected readonly selecting = signal(false);
    protected readonly repairProfile = signal<SavedTerminal['profile']>('auto');
    protected readonly repairCwd = signal<string | null>(null);
    private focusTerminal?: () => void;
    private terminalElement?: HTMLElement;
    protected readonly directoryPrompt = signal<{ cwd: string; epoch: string } | null>(null);
    protected readonly directoryPosition = signal<{ top: number; row: number; height: number } | null>(null);
    private navigate?: (path: string, epoch: string) => Promise<TerminalResult<void>>;
    protected readonly listDirectories = (path: string | null, search: string): Promise<TerminalResult<DirectoryListing>> => {
        const id = this.session()?.id;
        const api = this.service.api;
        return id && api ? api.listDirectories(id, path, search) : Promise.resolve(this.navigationUnavailable());
    };
    protected readonly changeDirectory = (path: string): Promise<TerminalResult<void>> => {
        const prompt = this.directoryPrompt();
        return prompt && this.navigate ? this.navigate(path, prompt.epoch) : Promise.resolve(this.navigationUnavailable());
    };
    private navigationUnavailable(): { ok: false; error: { code: 'PROMPT_NOT_READY'; message: string } } {
        return { ok: false, error: { code: 'PROMPT_NOT_READY', message: 'Vuelve a un prompt libre de PowerShell.' } };
    }

    focus(): boolean {
        if (!this.focusTerminal) return false;
        this.focusTerminal();
        return true;
    }

    protected focusOnChrome(event: PointerEvent): void {
        // xterm handles pointer input inside its own DOM, including selection and mouse reporting.
        if (event.button !== 0 || !(event.target instanceof Node) || this.terminalElement?.contains(event.target) ||
            (event.target instanceof Element && event.target.closest('.terminal-repair, orbita-directory-picker'))) return;
        if (this.focus()) event.preventDefault();
    }

    protected changeProfile(event: Event): void {
        const value = (event.target as HTMLSelectElement).value;
        if (value === 'auto' || value === 'pwsh' || value === 'powershell' || value === 'cmd') this.repairProfile.set(value);
    }

    protected async chooseRepairDirectory(): Promise<void> {
        this.selecting.set(true);
        try {
            const result = await this.service.api?.chooseDirectory();
            if (result?.ok && result.value !== null) this.repairCwd.set(result.value);
            else if (result && !result.ok) this.status.set(result.error.message);
        } catch { this.status.set('No se pudo abrir el selector de directorio.'); }
        finally { this.selecting.set(false); }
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
            const readTheme = () => {
                const styles = getComputedStyle(host);
                return { background: styles.getPropertyValue('--orbita-surface-container-low').trim(), foreground: styles.getPropertyValue('--orbita-on-surface').trim() };
            };
            const terminal = new Terminal({ scrollback: 2000, fontFamily: 'Geist Mono, monospace', fontSize: 12, lineHeight: 1.5, theme: readTheme() });
            const themeObserver = new MutationObserver(() => { terminal.options.theme = readTheme(); });
            themeObserver.observe(host.ownerDocument.documentElement, { attributes: true, attributeFilter: ['class'] });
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
            let integration = false;
            let promptMarker: ReturnType<Terminal['registerMarker']> | undefined;
            let promptLine = -1;
            let positionFrame = 0;
            const positionPrompt = () => {
                if (!this.directoryPrompt() || positionFrame || disposed) return;
                positionFrame = requestAnimationFrame(() => {
                    positionFrame = 0;
                    const buffer = terminal.buffer.active;
                    const row = (terminal.element?.offsetHeight ?? 0) / terminal.rows;
                    const line = (promptMarker && !promptMarker.isDisposed ? promptMarker.line : promptLine) - buffer.viewportY;
                    const height = host.clientHeight;
                    const next = buffer.type === 'normal' && line >= 0 && line < terminal.rows && row > 0 && height > 0
                        ? { top: line * row, row, height } : null;
                    this.directoryPosition.update(previous => previous?.top === next?.top && previous?.row === next?.row && previous?.height === next?.height ? previous : next);
                });
            };
            const clearPrompt = () => { promptMarker?.dispose(); promptMarker = undefined; promptLine = -1; this.directoryPrompt.set(null); this.directoryPosition.set(null); };
            const promptHandler = terminal.parser.registerOscHandler(9781, payload => {
                if (!integration) return false;
                const match = /^([0-9a-f]{32});([A-Za-z0-9+/=]{1,16384})$/.exec(payload);
                if (!match || terminal.buffer.active.type !== 'normal') { clearPrompt(); return true; }
                try {
                    const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
                    const cwd = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
                    if (!/^[A-Za-z]:\\[^\u0000-\u001f]*$/.test(cwd)) { clearPrompt(); return true; }
                    promptMarker?.dispose();
                    const buffer = terminal.buffer.active;
                    const cursor = buffer.baseY + buffer.cursorY;
                    promptLine = Math.max(0, cursor - 1);
                    promptMarker = terminal.registerMarker(promptLine - cursor);
                    this.directoryPrompt.set({ cwd, epoch: match[1] });
                    positionPrompt();
                } catch { clearPrompt(); }
                return true;
            });
            const promptListeners = [terminal.onWriteParsed(positionPrompt), terminal.onScroll(positionPrompt), terminal.onResize(positionPrompt), terminal.buffer.onBufferChange(positionPrompt)];
            this.navigate = (path, epoch) => id && inputState === 'ready' && !pendingInput && !writing
                ? api.changeDirectory(id, path, epoch) : Promise.resolve(this.navigationUnavailable());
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
                positionPrompt();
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
                if (/[\r\n]/.test(data)) clearPrompt();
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
                const profile = this.profile();
                this.repairProfile.set(profile);
                this.repairCwd.set(this.cwd() ?? null);
                // Use the packaged font's final metrics for the initial PTY grid.
                await host.ownerDocument.fonts.load('400 12px "Geist Mono"');
                await host.ownerDocument.fonts.ready;
                if (disposed) return;
                size = fitSize();
                const result = await api.createSession({ ...size, cwd: this.cwd(), profile: profile === 'auto' ? undefined : profile, directoryNavigation: !!windowId });
                if (!result.ok) { closeInput(); if (!disposed) { this.status.set(result.error.message); this.failed.set(true); } return; }
                const key = result.value.id;
                if (disposed) { await api.closeSession(key); return; }
                id = key;
                integration = !!result.value.directoryNavigation;
                this.session.set(result.value);
                stop = this.service.watch(key, {
                    data: event => terminal.write(event.data, () => {
                        if (!disposed) void api.acknowledge(key, event.sequence).catch(error);
                    }),
                    error: event => this.status.set(event.error.message),
                    exit: event => {
                        clearPrompt();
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
                    this.failed.set(true);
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
                this.navigate = undefined;
                clearPrompt();
                if (positionFrame) cancelAnimationFrame(positionFrame);
                promptHandler.dispose();
                for (const listener of promptListeners) listener.dispose();
                observer.disconnect();
                themeObserver.disconnect();
                if (resizeFrame) cancelAnimationFrame(resizeFrame);
                input.dispose(); stop?.(); terminal.dispose();
                if (id) void api.closeSession(id).catch(() => { });
            });
            void start().catch(() => {
                closeInput(); stop?.();
                if (id) { const key = id; id = undefined; void api.closeSession(key).catch(() => { }); }
                if (!disposed) this.failed.set(true);
                error();
            });
        });
    }
}
