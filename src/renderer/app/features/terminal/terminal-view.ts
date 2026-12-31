import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { TerminalSize, TerminalState } from '../../../../shared/terminal-api';
import type { SavedTerminal } from '../../../../shared/workspace-api';
import { TerminalService } from './terminal.service';
import { DirectoryPicker } from './directory-picker';
import type { DirectoryListing } from '../../../../shared/directory-api';
import type { TerminalResult } from '../../../../shared/terminal-api';
import { bindTerminalClipboard } from './terminal-clipboard';
import { BUILTIN_PROFILES, isBuiltinProfile, isCustomProfile } from '../../../../shared/terminal-profiles';
import { TerminalProfilesService } from './terminal-profiles.service';
import { AGENTS, type AgentId } from '../../../../shared/agent-api';
import { SettingsService } from '../settings/settings.service';
import { TerminalSplit } from './terminal-split';
import { TerminalGitContexts } from './terminal-git.service';

const TERMINAL_FONT = 'Geist Mono, monospace';
const TERMINAL_FONT_SIZE = 12;
const TERMINAL_LINE_HEIGHT = 18;

function calibrateTerminalLineHeight(terminal: Terminal, host: HTMLElement): void {
    const scale = host.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    // Re-measure after the local font loads, using xterm's own metrics at a ratio of 1.
    terminal.options.fontFamily = '"Geist Mono", monospace';
    const measured = Math.round((terminal.element?.offsetHeight ?? 0) * scale / terminal.rows);
    const target = TERMINAL_LINE_HEIGHT * (terminal.options.fontSize ?? TERMINAL_FONT_SIZE) / TERMINAL_FONT_SIZE;
    terminal.options.lineHeight = measured ? (Math.round(target * scale) + 0.01) / measured : 1.125;
}

@Component({
    selector: 'orbita-terminal-view',
    standalone: true,
    imports: [DirectoryPicker],
    template: `<div class="terminal-view-surface" #splitArea>
      <div class="terminal-input-region" [attr.id]="windowId() ? windowId() + '-terminal-input' : null">
        <div class="terminal-live-viewport">
          <div class="terminal-emulator" #surface (contextmenu)="openClipboardMenu($event)"></div>
        </div>
        @if (directoryCwd(); as directory) {
          @if (directoryPosition(); as position) {
            <orbita-directory-picker [cwd]="directory" [offset]="position.top" [rowHeight]="position.row" [surfaceHeight]="position.height"
              [list]="listDirectories" [change]="changeDirectory" [recent]="recentDirectories()" (closed)="focus()" />
          }
        }
      </div>
      <div class="terminal-output-viewport" aria-label="Salida de la terminal">
        <div class="terminal-output-emulator" #historySurface (contextmenu)="openClipboardMenu($event, true)"></div>
      </div>
      <div class="terminal-splitter" #splitter role="separator" aria-orientation="horizontal" aria-label="Altura del área de escritura"
        [attr.aria-controls]="windowId() ? windowId() + '-terminal-input' : null" tabindex="-1" title="Arrastra para ajustar salida y escritura; ↑/↓ para ajustar con teclado"></div>
      <div class="terminal-clipboard-menu" #clipboardMenu popover="auto" role="group" aria-label="Portapapeles de la terminal">
        <button type="button" [disabled]="!canCopy()" (click)="useClipboard('copy')"><span class="material-symbols-outlined" aria-hidden="true">content_copy</span>Copiar<kbd>Ctrl+Shift+C</kbd></button>
        <button type="button" [disabled]="session()?.status !== 'running'" (click)="useClipboard('paste')" autofocus><span class="material-symbols-outlined" aria-hidden="true">content_paste</span>Pegar<kbd>Ctrl+V</kbd></button>
      </div>
      <p class="terminal-clipboard-notice" role="status" [hidden]="!clipboardNotice()">{{ clipboardNotice() }}</p>
    </div>
    <div><p class="terminal-view-status" [class.in-header]="windowId() && !failed() && session()?.status !== 'exited'" role="status" [title]="session()?.cwd ?? cwd() ?? ''">{{ status() }}</p>
     @if (waitingForStart()) { <button type="button" class="terminal-profile-button" (click)="startRestored()">{{ agent() ? 'Iniciar agente CLI' : 'Iniciar perfil personalizado' }}</button> }
     @if (failed() && windowId()) {
      <div class="terminal-repair">
        <select class="terminal-profile" aria-label="Shell de esta terminal" [value]="repairProfile()" (change)="changeProfile($event)">
           <option value="auto">Automática</option>
           @for (item of builtins; track item.id) { <option [value]="item.id">{{ item.name }}</option> }
           @for (item of profiles.state()?.catalog?.profiles ?? []; track item.id) { <option [value]="item.id">{{ item.name }}</option> }
           @if (unknownRepairProfile()) { <option [value]="repairProfile()" disabled>Perfil eliminado o no disponible</option> }
        </select>
        <button type="button" [disabled]="selecting()" [title]="repairCwd() ?? 'Directorio personal'" (click)="chooseRepairDirectory()">Directorio…</button>
        <button type="button" (click)="repairCwd.set(null)">Personal</button>
         <button type="button" [disabled]="selecting() || unknownRepairProfile()" (click)="retry()">Reintentar</button>
      </div>
    }</div>`,
    host: { '[attr.data-session-id]': 'session()?.id ?? null', '(pointerdown)': 'focusOnChrome($event)' },
})
export class TerminalView {
    readonly windowId = input<string>();
    readonly splitFrom = input<string>();
  readonly projectId = input<string>();
  readonly worktree = input<string>();
  readonly workspaceId = input<string>();
  readonly visible = input(true);
    readonly cwd = input<string>();
    readonly forceDirectory = input(false);
    readonly profile = input<SavedTerminal['profile']>('auto');
    readonly agent = input<AgentId>();
    readonly requireStart = input(false);
    protected readonly waitingForStart = signal(false);
    protected readonly profiles = inject(TerminalProfilesService);
    protected readonly builtins = (['pwsh', 'powershell', 'cmd', 'gitbash'] as const).map(id => ({ id, name: BUILTIN_PROFILES[id] }));
    private explicitStart?: () => void;
    protected startRestored(): void { this.explicitStart?.(); }
    protected retry(): void {
      const agent = this.agent();
      this.configurationChange.emit({ profile: this.repairProfile(), cwd: this.repairCwd(), ...(agent ? { agent } : {}) });
    }
    protected unknownRepairProfile(): boolean {
      return isCustomProfile(this.repairProfile()) && !this.profiles.state()?.catalog.profiles.some(item => item.id === this.repairProfile());
    }
    readonly configurationChange = output<SavedTerminal>();
    readonly canAutoFocus = input<(id: string) => boolean>();
    private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
    private readonly splitArea = viewChild.required<ElementRef<HTMLElement>>('splitArea');
    private readonly splitter = viewChild.required<ElementRef<HTMLElement>>('splitter');
    private readonly historySurface = viewChild.required<ElementRef<HTMLElement>>('historySurface');
    private split?: TerminalSplit;
    private historyElement?: HTMLElement;
    private copyHistory = false;
    private selectedText: () => string = () => '';
    private readonly clipboardMenu = viewChild.required<ElementRef<HTMLElement>>('clipboardMenu');
    protected readonly canCopy = signal(false);
    protected readonly clipboardNotice = signal('');
    private clipboardActions?: ReturnType<typeof bindTerminalClipboard>;
    private noticeTimer?: ReturnType<typeof setTimeout>;
    private readonly service = inject(TerminalService);
    protected readonly status = signal('Iniciando terminal…');
    protected readonly session = signal<TerminalState | null>(null);
    protected readonly failed = signal(false);
    protected readonly selecting = signal(false);
    protected readonly repairProfile = signal<SavedTerminal['profile']>('auto');
    protected readonly repairCwd = signal<string | null>(null);
    private focusTerminal?: () => void;
    private refreshGrid?: () => void;
    private applyTypography?: (fontSize: number, scrollback: number) => void;
    private readonly settings = inject(SettingsService);
    private readonly gitContexts = inject(TerminalGitContexts);
    private terminalElement?: HTMLElement;
    protected readonly recentDirectories = signal<readonly string[]>([]);
    readonly headerState = computed(() => {
        const shell = this.session()?.profile;
        const running = this.session()?.status === 'running' && this.status().startsWith('En ejecución');
        const status = running ? 'En ejecución' : this.failed() ? 'Error' : this.session()?.status === 'exited' ? 'Finalizada' : this.session() ? 'En curso' : 'Iniciando';
        const agent = this.agent();
        return { icon: agent ? 'smart_toy' : 'terminal', label: this.session()?.profileName ?? (agent ? AGENTS[agent] : isBuiltinProfile(shell) ? BUILTIN_PROFILES[shell] : undefined), status, running };
    });
    readonly agentState = computed(() => {
        const agent = this.agent();
        if (!agent) return null;
        const header = this.headerState();
        return { agent, running: header.running, status: this.waitingForStart() ? 'Pendiente de inicio' : header.status,
            cwd: this.session()?.cwd ?? this.cwd() ?? null, projectId: this.projectId() ?? null };
    });
    protected readonly directoryPrompt = signal<{ cwd: string; epoch: string } | null>(null);
    protected readonly directoryCwd = signal<string | null>(null);
    protected readonly directoryPosition = signal<{ top: number; row: number; height: number } | null>(null);
    private navigate?: (path: string, epoch: string) => Promise<TerminalResult<void>>;
    protected readonly listDirectories = (path: string | null, search: string): Promise<TerminalResult<DirectoryListing>> => {
        const id = this.session()?.id;
        const api = this.service.api;
        return id && api ? api.listDirectories(id, path, search) : Promise.resolve(this.navigationUnavailable());
    };
    protected readonly changeDirectory = async (path: string): Promise<TerminalResult<void>> => {
        const prompt = this.directoryPrompt();
        const result = prompt && this.navigate ? await this.navigate(path, prompt.epoch) : this.navigationUnavailable();
        if (result.ok) this.recentDirectories.update(paths => [path, ...paths.filter(entry => entry.toLowerCase() !== path.toLowerCase())].slice(0, 8));
        return result;
    };
    private navigationUnavailable(): { ok: false; error: { code: 'PROMPT_NOT_READY'; message: string } } {
        return { ok: false, error: { code: 'PROMPT_NOT_READY', message: 'Vuelve a un prompt libre de PowerShell.' } };
    }

    focus(): boolean {
        if (!this.visible() || !this.focusTerminal) return false;
        this.focusTerminal();
        return true;
    }
    currentSession(): TerminalState | null { return this.session(); }

    protected focusOnChrome(event: PointerEvent): void {
        // xterm handles pointer input inside its own DOM, including selection and mouse reporting.
        if (event.button !== 0 || !(event.target instanceof Node) || this.terminalElement?.contains(event.target) || this.historyElement?.contains(event.target) ||
            (event.target instanceof Element && event.target.closest('.terminal-splitter, .terminal-repair, .terminal-clipboard-menu, orbita-directory-picker'))) return;
        if (this.focus()) event.preventDefault();
    }

    protected openClipboardMenu(event: MouseEvent, history = false): void {
        if (!this.clipboardActions || !(history ? this.historyElement : this.terminalElement)?.contains(event.target as Node)) return;
        event.preventDefault();
        this.copyHistory = history;
        this.canCopy.set(!!this.selectedText());
        this.focus();
        const menu = this.clipboardMenu().nativeElement;
        menu.showPopover();
        const bounds = menu.getBoundingClientRect();
        const anchor = event.detail === 0 && event.clientX === 0 && event.clientY === 0
            ? this.surface().nativeElement.getBoundingClientRect() : { left: event.clientX, top: event.clientY };
        menu.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - bounds.width - 8))}px`;
        menu.style.top = `${Math.max(8, Math.min(anchor.top, innerHeight - bounds.height - 8))}px`;
    }

    protected useClipboard(action: 'copy' | 'paste'): void {
        this.clipboardMenu().nativeElement.hidePopover();
        this.focus();
        void this.clipboardActions?.[action]();
    }

    private showClipboardNotice(message: string): void {
        clearTimeout(this.noticeTimer);
        this.clipboardNotice.set(message);
        if (message) this.noticeTimer = setTimeout(() => this.clipboardNotice.set(''), 5000);
    }

    protected changeProfile(event: Event): void {
        const value = (event.target as HTMLSelectElement).value;
        if (value === 'auto' || isBuiltinProfile(value) || isCustomProfile(value)) this.repairProfile.set(value);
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
        effect(() => { if (this.visible()) this.refreshGrid?.(); else this.split?.cancel(); });
        effect(() => {
            const preferences = this.settings.value().terminal;
            if (this.visible()) this.applyTypography?.(preferences.fontSize, preferences.scrollback);
        });
        afterNextRender(() => {
            const api = this.service.api;
            const clipboard = window.desktop?.clipboard;
            if (!api || !clipboard) { this.status.set('El puente de terminal no está disponible.'); return; }
            const host = this.surface().nativeElement;
            const viewEvents = new AbortController();
            const area = this.splitArea().nativeElement;
            const historyHost = this.historySurface().nativeElement;
            const initialFocus = host.ownerDocument.activeElement;
            const windowId = this.windowId();
            const frame = windowId ? host.closest('spatial-window-frame') : null;
            const readTheme = () => {
                const styles = getComputedStyle(host);
                const background = styles.getPropertyValue('--orbita-surface-container-low').trim();
                return { background, foreground: styles.getPropertyValue('--orbita-on-surface').trim(),
                    cursor: styles.getPropertyValue('--orbita-accent').trim(), cursorAccent: background,
                    yellow: styles.getPropertyValue('--orbita-terminal-yellow').trim(), brightYellow: styles.getPropertyValue('--orbita-terminal-yellow').trim(),
                    scrollbarSliderBackground: styles.getPropertyValue('--orbita-outline-variant').trim(),
                    scrollbarSliderHoverBackground: styles.getPropertyValue('--orbita-outline').trim(),
                    scrollbarSliderActiveBackground: styles.getPropertyValue('--orbita-accent').trim() };
            };
            const preferences = this.settings.value().terminal;
            const terminal = new Terminal({ scrollback: preferences.scrollback, fontFamily: TERMINAL_FONT, fontSize: preferences.fontSize,
                fontWeight: 400, letterSpacing: 0, lineHeight: 1, cursorStyle: 'block', theme: readTheme() });
            let history: Terminal | undefined;
            const themeObserver = new MutationObserver(() => { terminal.options.theme = readTheme(); if (history) history.options.theme = readTheme(); });
            themeObserver.observe(host.ownerDocument.documentElement, { attributes: true, attributeFilter: ['class'] });
            const fit = new FitAddon();
            let id: string | undefined;
            let stop: (() => void) | undefined;
            let disposed = false;
            const stopCwd = api.onCwd(event => {
                if (disposed || event.id !== id) return;
                this.session.update(current => current?.id === event.id && !current.agent
                    ? { ...current, cwd: event.cwd, cwdTracking: 'observed' } : current);
            });
            let inputState: 'starting' | 'ready' | 'closed' = 'starting';
            let pendingInput = '';
            let writing = false;
            let resizeFrame = 0;
            let resizing = false;
            let resizePending = false;
            let outputPending = 0;
            let resizeAfterOutput = false;
            let size: TerminalSize | undefined;
            const error = () => { if (!disposed) this.status.set('La terminal no pudo completar la operación.'); };

            terminal.loadAddon(fit);
            terminal.open(host);
            let integration = false;
            let promptMarker: ReturnType<Terminal['registerMarker']> | undefined;
            let promptLine = -1;
            let positionFrame = 0;
            const positionPrompt = () => {
                if (positionFrame || disposed) return;
                positionFrame = requestAnimationFrame(() => {
                    positionFrame = 0;
                    const buffer = terminal.buffer.active;
                    const row = (terminal.element?.offsetHeight ?? 0) / terminal.rows;
                    const absoluteLine = promptMarker && !promptMarker.isDisposed ? promptMarker.line : promptLine;
                    const line = absoluteLine - buffer.viewportY;
                    const height = area.clientHeight;
                    const editing = !!this.directoryPrompt() && buffer.type === 'normal' && absoluteLine >= 0;
                    this.split?.setPrompt(editing ? absoluteLine : null);
                    const next = (editing || this.split && this.directoryCwd()) && row > 0 && height > 0
                        ? { top: this.split ? 0 : line * row, row, height } : null;
                    this.directoryPosition.update(previous => previous?.top === next?.top && previous?.row === next?.row && previous?.height === next?.height ? previous : next);
                });
            };
            const clearPrompt = () => { promptMarker?.dispose(); promptMarker = undefined; promptLine = -1; this.directoryPrompt.set(null); if (!this.split) this.directoryPosition.set(null); this.split?.setPrompt(null); };
            const promptHandler = terminal.parser.registerOscHandler(9781, payload => {
                if (!integration) return false;
                const match = /^([0-9a-f]{32});([A-Za-z0-9+/=]{1,16384})$/.exec(payload);
                if (!match || terminal.buffer.active.type !== 'normal') { this.directoryCwd.set(null); clearPrompt(); return true; }
                try {
                    const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
                    const cwd = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
                    if (!/^[A-Za-z]:\\[^\u0000-\u001f]*$/.test(cwd)) { this.directoryCwd.set(null); clearPrompt(); return true; }
                    this.clipboardActions?.resetApplication();
                    promptMarker?.dispose();
                    const buffer = terminal.buffer.active;
                    const cursor = buffer.baseY + buffer.cursorY;
                    promptLine = Math.max(0, cursor - 1);
                    promptMarker = terminal.registerMarker(promptLine - cursor);
                    this.directoryPrompt.set({ cwd, epoch: match[1] });
                    this.directoryCwd.set(cwd);
                    positionPrompt();
                } catch { this.directoryCwd.set(null); clearPrompt(); }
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
                        if (history && (cols !== history.cols || rows !== history.rows)) history.resize(cols, rows);
                    }
                }
                return { cols: terminal.cols, rows: terminal.rows };
            };
            const resize = async () => {
                if (!id || disposed || !this.visible()) return;
                // Both native screens must parse each batch at the same dimensions.
                if (outputPending) { resizeAfterOutput = true; return; }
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
                this.split?.refresh();
                if (!disposed && !resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; void resize(); });
                positionPrompt();
            };
            const observer = new ResizeObserver(scheduleResize);
            this.refreshGrid = scheduleResize;
            this.applyTypography = (fontSize, scrollback) => {
                if (terminal.options.scrollback !== scrollback) terminal.options.scrollback = scrollback;
                if (history && history.options.scrollback !== scrollback) history.options.scrollback = scrollback;
                if (terminal.options.fontSize === fontSize) return;
                terminal.options.lineHeight = 1;
                terminal.options.fontSize = fontSize;
                calibrateTerminalLineHeight(terminal, host);
                if (history) { history.options.lineHeight = terminal.options.lineHeight; history.options.fontSize = fontSize; }
                scheduleResize();
            };
            observer.observe(host);
            observer.observe(area);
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
            const acceptInput = (data: string) => {
                if (inputState === 'closed' || this.waitingForStart()) return;
                if (/[\r\n]/.test(data)) clearPrompt();
                if (pendingInput.length + data.length > 64 * 1024) { this.status.set('Entrada demasiado grande; divide el texto antes de pegar.'); return; }
                pendingInput += data;
                void write();
            };
            const selection = terminal.onSelectionChange(() => {
                if (terminal.hasSelection()) { this.copyHistory = false; history?.clearSelection(); }
                this.canCopy.set(terminal.hasSelection() || !!history?.hasSelection());
            });
            const clearHistorySelection = () => {
                history?.clearSelection();
                this.copyHistory = false;
                this.canCopy.set(terminal.hasSelection());
            };
            // Clear the output selection for USER input, not device/focus protocol replies.
            const inputSelection = terminal.onKey(clearHistorySelection);
            host.addEventListener('input', clearHistorySelection, { signal: viewEvents.signal });
            this.selectedText = () => this.copyHistory ? history?.getSelection() ?? '' : terminal.getSelection();
            this.clipboardActions = bindTerminalClipboard(terminal, host, clipboard,
                () => !disposed && inputState === 'ready', message => this.showClipboardNotice(message), async text => {
                    const prompt = this.directoryPrompt();
                    if (!integration || !prompt || !id || pendingInput || writing) {
                        return 'El programa activo no permite pegar saltos de línea o tabulaciones de forma segura.';
                    }
                    const result = await api.insertPowerShellPaste(id, text, prompt.epoch);
                    return result.ok ? undefined : result.error.message;
                }, acceptInput, () => this.selectedText(), clearHistorySelection);

            const start = async () => {
                const profile = this.profile();
                this.repairProfile.set(profile);
                this.repairCwd.set(this.cwd() ?? null);
                // Use the packaged font's final metrics for the initial PTY grid.
                await host.ownerDocument.fonts.load('400 12px "Geist Mono"');
                await host.ownerDocument.fonts.ready;
                if (disposed) return;
                calibrateTerminalLineHeight(terminal, host);
                size = fitSize();
                const splitFrom = this.splitFrom();
                const result = await api.createSession(splitFrom !== undefined
                    ? { ...size, splitFrom, directoryNavigation: !!windowId, windowId, workspaceId: this.workspaceId() }
                    : { ...size, cwd: this.projectId() ? undefined : this.cwd(), projectId: this.projectId(), worktree: this.worktree(), profile: profile === 'auto' ? undefined : profile, directoryNavigation: !!windowId, windowId, workspaceId: this.workspaceId(), agent: this.agent(), resumeDirectory: (this.requireStart() && this.cwd() && (this.agent() || isCustomProfile(profile))) || (this.forceDirectory() && this.cwd() && isCustomProfile(profile)) ? true : undefined });
                if (!result.ok) { closeInput(); if (!disposed) { this.status.set(result.error.message); this.failed.set(true); } return; }
                const key = result.value.id;
                if (disposed) { await api.closeSession(key); return; }
                id = key;
                integration = !!result.value.directoryNavigation;
                if (integration) {
                    history = new Terminal({ ...terminal.options, cols: terminal.cols, rows: terminal.rows, disableStdin: true, cursorInactiveStyle: 'none' });
                    history.open(historyHost);
                    history.textarea!.tabIndex = -1;
                    this.historyElement = history.element;
                    // Output is read-only: in particular it MUST NOT answer PTY device queries.
                    // There is exactly one native keyboard/paste/protocol response route.
                    this.split = new TerminalSplit(area, this.splitter().nativeElement, terminal, history, scheduleResize);
                    this.split.enable();
                    history.onWriteParsed(positionPrompt);
                    history.onSelectionChange(() => {
                        if (history!.hasSelection()) { this.copyHistory = true; terminal.clearSelection(); }
                        this.canCopy.set(history!.hasSelection() || terminal.hasSelection());
                    });
                    historyHost.addEventListener('pointerup', () => { this.focus(); });
                }
                this.session.set(result.value);
                if (integration) { this.directoryCwd.set(result.value.cwd); positionPrompt(); }
                this.gitContexts.register(key, this.workspaceId() ?? 'principal', this.windowId(), result.value.cwd);
                stop = this.service.watch(key, {
                    data: event => {
                        outputPending++;
                        let remaining = history ? 2 : 1;
                        const parsed = () => {
                            if (--remaining) return;
                            outputPending--;
                            if (!disposed) {
                                void api.acknowledge(key, event.sequence).catch(error);
                                if (!outputPending && resizeAfterOutput) { resizeAfterOutput = false; scheduleResize(); }
                            }
                        };
                        terminal.write(event.data, parsed);
                        history?.write(event.data, parsed);
                    },
                    error: event => this.status.set(event.error.message),
                    exit: event => {
                        this.gitContexts.remove(key);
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
                    this.gitContexts.remove(key);
                    stop?.(); id = undefined;
                    this.status.set(attached.error.message);
                    this.failed.set(true);
                    this.session.set(null);
                    await api.closeSession(key);
                    return;
                }
                const current = await api.getState(key).catch(() => null);
                if (disposed || !id) return;
                // A cwd event may arrive before the create reply, or while state is
                // in flight. Fill the initial signal without overwriting a newer event.
                if (current?.ok) this.session.update(state => state?.id === key && state.cwdTracking !== 'observed' ? current.value : state);
                this.gitContexts.initialize(key, current?.ok ? current.value.cwd : undefined);
                inputState = 'ready';
                 this.status.set(`En ejecución · ${result.value.profileName ?? result.value.profile}`);
                void write();
                scheduleResize();
                if (frame && windowId) {
                    if (host.ownerDocument.activeElement === frame && this.canAutoFocus()?.(windowId)) this.focus();
                } else if (host.ownerDocument.activeElement === initialFocus) this.focus();
            };
            destroy.onDestroy(() => {
                if (id) this.gitContexts.remove(id);
                disposed = true;
                closeInput();
                this.focusTerminal = undefined;
                this.explicitStart = undefined;
                this.refreshGrid = undefined;
                this.applyTypography = undefined;
                this.terminalElement = undefined;
                this.split?.dispose(); this.split = undefined;
                this.historyElement = undefined;
                this.selectedText = () => '';
                clearTimeout(this.noticeTimer);
                viewEvents.abort();
                inputSelection.dispose();
                selection.dispose();
                this.clipboardActions?.dispose();
                this.clipboardActions = undefined;
                this.navigate = undefined;
                clearPrompt();
                if (positionFrame) cancelAnimationFrame(positionFrame);
                promptHandler.dispose();
                for (const listener of promptListeners) listener.dispose();
                observer.disconnect();
                themeObserver.disconnect();
                if (resizeFrame) cancelAnimationFrame(resizeFrame);
                stopCwd(); stop?.(); terminal.dispose(); history?.dispose();
                if (id) void api.closeSession(id).catch(() => { });
            });
            const launch = () => { void start().catch(() => {
                closeInput(); stop?.();
                if (id) { const key = id; id = undefined; this.gitContexts.remove(key); void api.closeSession(key).catch(() => { }); }
                if (!disposed) this.failed.set(true);
                error();
            }); };
            if (this.requireStart()) {
                this.waitingForStart.set(true);
                this.status.set(this.agent() ? 'Agente CLI listo para iniciar' : 'Perfil personalizado listo para iniciar');
                this.explicitStart = () => {
                    this.explicitStart = undefined;
                    this.waitingForStart.set(false);
                    this.status.set('Iniciando terminal…');
                    this.focus();
                    launch();
                };
            } else launch();
        });
    }
}
