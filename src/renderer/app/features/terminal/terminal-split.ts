import type { IDisposable, Terminal } from '@xterm/xterm';

const HANDLE = 7;
const MIN_OUTPUT = 36;
const MIN_INPUT = 42;
const BREADCRUMBS = 24;

/** Two clipped native screens, one PTY. Never move individual xterm rows or emulate an editor. */
export class TerminalSplit {
    private enabled = false;
    private preferredInput: number | undefined;
    private promptLine: number | null = null;
    private cancelDrag?: () => void;
    private readonly events = new AbortController();
    private readonly subscriptions: IDisposable[] = [];

    constructor(private readonly area: HTMLElement, private readonly handle: HTMLElement,
        private readonly native: Terminal, private readonly history: Terminal, private readonly changed: () => void) {
        const options = { signal: this.events.signal };
        handle.addEventListener('pointerdown', event => this.start(event), options);
        handle.addEventListener('keydown', event => this.key(event), options);
        // Only the output screen scrolls history; the native editor stays at the live prompt.
        this.subscriptions.push(native.onScroll(() => {
            if (this.enabled && native.buffer.active.type === 'normal' && native.buffer.active.viewportY !== native.buffer.active.baseY) native.scrollToBottom();
            this.refresh();
        }), history.onScroll(() => this.refresh()));
        let wheelLines = 0;
        area.querySelector('.terminal-output-viewport')?.addEventListener('wheel', event => {
            if (!(event instanceof WheelEvent)) return;
            event.preventDefault(); event.stopPropagation();
            const row = (native.element?.offsetHeight ?? 0) / native.rows || 18;
            wheelLines += event.deltaY * (event.deltaMode === 1 ? 1 : event.deltaMode === 2 ? this.bounds().output / row : 1 / row);
            const lines = Math.trunc(wheelLines);
            if (lines) { history.scrollLines(lines); wheelLines -= lines; }
        }, { ...options, capture: true, passive: false });
    }

    enable(): void {
        this.enabled = true;
        this.area.classList.add('has-terminal-split');
        this.handle.tabIndex = 0;
        this.refresh();
    }

    setPrompt(line: number | null): void { this.promptLine = line; this.refresh(); }

    private bounds(): { height: number; minimum: number; maximum: number; input: number; output: number } {
        const height = this.area.clientHeight;
        const available = Math.max(0, height - HANDLE);
        // Existing small/restored frames keep their exterior geometry. Compress minima only if unavoidable.
        const row = (this.native.element?.offsetHeight ?? 0) / this.native.rows || 18;
        const minOutput = Math.max(MIN_OUTPUT, row * 2);
        const minInput = Math.max(MIN_INPUT, BREADCRUMBS + row);
        const factor = Math.min(1, available / (minOutput + minInput));
        const minimum = minInput * factor;
        const maximum = Math.max(minimum, available - minOutput * factor);
        const input = Math.max(minimum, Math.min(maximum, this.preferredInput ?? available * 0.65));
        return { height, minimum, maximum, input, output: available - input };
    }

    refresh(): void {
        if (!this.enabled) return;
        const { height, minimum, maximum, input, output } = this.bounds();
        const row = (this.native.element?.offsetHeight ?? 0) / this.native.rows;
        const buffer = this.native.buffer.active;
        const split = buffer.type === 'normal' && row > 0;
        const inputTop = output + HANDLE;
        const breadcrumbs = Math.min(BREADCRUMBS, Math.max(0, input - row));
        const editorHeight = Math.max(1, input - breadcrumbs);
        // The normal grid spans both panes, including while a command is being accepted.
        // Changing it on Enter races PSReadLine/ConPTY's final redraw and corrupts wrapped lines.
        // Alternate-screen programs get the upper viewport via the existing fit/resize path.
        this.pixels('--terminal-input-top', inputTop);
        this.pixels('--terminal-input-height', input);
        this.pixels('--terminal-grid-height', Math.max(1, buffer.type === 'alternate' ? output : height - HANDLE - BREADCRUMBS));
        this.pixels('--terminal-live-top', split ? breadcrumbs : -inputTop);
        this.pixels('--terminal-live-height', split ? editorHeight : output);
        this.area.classList.toggle('has-split-buffer', split);
        this.area.classList.toggle('is-editing-prompt', split && this.promptLine !== null);
        this.handle.setAttribute('aria-valuemin', String(Math.round(minimum)));
        this.handle.setAttribute('aria-valuemax', String(Math.round(maximum)));
        this.handle.setAttribute('aria-valuenow', String(Math.round(input)));
        this.handle.setAttribute('aria-valuetext', `${Math.round(input)} píxeles de escritura; ${Math.round(output)} de salida`);
        if (split) {
            const cursor = buffer.baseY + buffer.cursorY;
            const visibleRows = Math.max(1, Math.floor(editorHeight / row));
            // Enter invalidates the directory epoch even when PSReadLine continues editing.
            // Without a marker, keep the current logical line below and completed lines above.
            let first = cursor;
            while (first > buffer.baseY && buffer.getLine(first)?.isWrapped) first--;
            if (this.promptLine !== null) first = Math.min(cursor, this.promptLine + 1);
            const start = Math.max(first, cursor - visibleRows + 1);
            this.pixels('--terminal-native-offset', -(start - buffer.viewportY) * row);
            // The history screen receives the same bytes and the SAME grid dimensions. Its
            // scroll position is independent; crop before the current prompt, not its text.
            const history = this.history.buffer.active;
            const boundary = this.promptLine === null ? first : Math.min(this.promptLine, first);
            const end = Math.min(this.history.rows, Math.max(0, boundary - history.viewportY));
            this.pixels('--terminal-output-offset', output - end * row);
        } else this.pixels('--terminal-native-offset', Math.min(0, output - (this.native.element?.offsetHeight ?? 0)));
    }

    private pixels(name: string, value: number): void {
        const text = `${value}px`;
        if (this.area.style.getPropertyValue(name) !== text) this.area.style.setProperty(name, text);
    }

    private setInput(value: number): void {
        const { minimum, maximum } = this.bounds();
        this.preferredInput = Math.max(minimum, Math.min(maximum, value));
        this.refresh();
        this.changed();
    }

    private key(event: KeyboardEvent): void {
        if (event.key === 'Escape' && this.cancelDrag) {
            event.preventDefault(); event.stopPropagation(); this.cancelDrag(); return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const { minimum, maximum, input } = this.bounds();
        const step = event.shiftKey ? 32 : 8;
        let next: number;
        if (event.key === 'ArrowUp') next = input + step;
        else if (event.key === 'ArrowDown') next = input - step;
        else if (event.key === 'Home') next = minimum;
        else if (event.key === 'End') next = maximum;
        else return;
        event.preventDefault(); event.stopPropagation(); this.setInput(next);
    }

    private start(event: PointerEvent): void {
        if (!this.enabled || event.button !== 0 || !event.isPrimary || this.cancelDrag) return;
        const original = this.preferredInput;
        const input = this.bounds().input;
        const scale = this.area.getBoundingClientRect().height / this.area.clientHeight;
        if (!(scale > 0)) return;
        try { this.handle.setPointerCapture(event.pointerId); } catch { return; }
        event.preventDefault(); event.stopPropagation(); this.handle.focus({ preventScroll: true });
        this.area.classList.add('is-splitting');
        const abort = new AbortController();
        const options = { signal: abort.signal };
        const finish = (commit: boolean) => {
            abort.abort(); this.cancelDrag = undefined; this.area.classList.remove('is-splitting');
            if (this.handle.hasPointerCapture(event.pointerId)) this.handle.releasePointerCapture(event.pointerId);
            if (!commit) { this.preferredInput = original; this.refresh(); this.changed(); }
        };
        this.cancelDrag = () => finish(false);
        const update = (next: PointerEvent) => this.setInput(input - (next.clientY - event.clientY) / scale);
        this.handle.addEventListener('pointermove', next => {
            if (next.pointerId !== event.pointerId) return;
            if (!(next.buttons & 1)) { finish(true); return; }
            update(next);
        }, options);
        this.handle.addEventListener('pointerup', next => {
            if (next.pointerId === event.pointerId) { update(next); finish(true); }
        }, options);
        const cancel = (next: PointerEvent) => { if (next.pointerId === event.pointerId) finish(false); };
        this.handle.addEventListener('pointercancel', cancel, options);
        this.handle.addEventListener('lostpointercapture', cancel, options);
        this.handle.addEventListener('blur', () => finish(false), options);
        this.area.ownerDocument.defaultView?.addEventListener('blur', () => finish(false), options);
        // Keep the screen/world conversion stable for the entire captured gesture.
        this.area.ownerDocument.addEventListener('wheel', next => next.preventDefault(), { ...options, capture: true, passive: false });
    }

    cancel(): void { this.cancelDrag?.(); }
    dispose(): void { this.cancel(); this.events.abort(); for (const item of this.subscriptions) item.dispose(); }
}
