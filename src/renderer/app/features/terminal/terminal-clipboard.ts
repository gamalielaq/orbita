import type { Terminal } from '@xterm/xterm';
import type { DesktopApi } from '../../../../shared/desktop-api';
import { hasUnsafePasteControls, MAX_CLIPBOARD_TEXT, normalizePasteNewlines } from '../../../../shared/clipboard-text';

// ConPTY turns a bare CR into unmodified Enter for Win32 console clients.
// Codex for Windows reads key records rather than the bracketed VT stream.
const WINDOWS_SHIFT_ENTER = '\x1b[13;28;13;1;16;1_\x1b[13;28;13;0;16;1_';

export function bindTerminalClipboard(terminal: Terminal, host: HTMLElement, clipboard: DesktopApi['clipboard'],
    ready: () => boolean, notice: (message: string) => void, insertPowerShellPaste: (text: string) => Promise<string | undefined>,
    acceptInput: (data: string) => void, selection: () => string = () => terminal.getSelection(), inputStarted: () => void = () => {}) {
    const textarea = terminal.textarea!;
    const abort = new AbortController();
    const options = { signal: abort.signal };
    let reading = false;
    let revision = 0;
    let codexState: 'inactive' | 'ready' | 'clear' = 'inactive';
    let codexPaste = false;
    const codexActivity = terminal.parser.registerOscHandler(7501, payload => {
        if (payload === 'state=clear') {
            if (codexState === 'ready') codexState = 'clear';
        } else if (/^state=(idle|working|waiting):app=codex(?:$|:)/.test(payload)) codexState = 'ready';
        return false;
    });
    const invalidate = () => { revision++; };
    const focused = () => host.ownerDocument.activeElement === textarea && host.ownerDocument.hasFocus();

    const deliver = async (text: string | null) => {
        if (!ready() || !focused() || text === '') return;
        if (text === null || text.length + 12 > MAX_CLIPBOARD_TEXT) {
            notice('Texto demasiado grande; divídelo antes de pegar.');
            return;
        }
        // Control bytes (including ESC/C1) could end the bracket or act as keystrokes.
        if (hasUnsafePasteControls(text)) {
            notice('No se pegó: el texto contiene caracteres de control.');
            return;
        }
        const multiline = /[\r\n\t]/.test(text);
        inputStarted();
        if (multiline && !terminal.modes.bracketedPasteMode) {
            const before = revision;
            const result = await insertPowerShellPaste(text);
            if (before === revision && !abort.signal.aborted) notice(result ?? '');
            return;
        }
        if (multiline && codexState !== 'ready') {
            // The provisional Codex composer can be on screen before it emits
            // its first activity marker. Do not deliver a multiline draft there.
            const buffer = terminal.buffer.active;
            let folderAccess = false;
            let trustOption = false;
            let starting = false;
            for (let row = 0; row < terminal.rows; row++) {
                const line = buffer.getLine(buffer.baseY + row)?.translateToString(true) ?? '';
                starting ||= /^\s*>_ OpenAI Codex \(v\d+\./.test(line);
                folderAccess ||= line.trim() === 'Folder access';
                trustOption ||= line.trim().startsWith('› 1. Trust and continue');
            }
            if (codexState === 'clear' || starting || (folderAccess && trustOption)) {
                notice('Espera a que Codex termine de abrir el editor antes de pegar varias líneas.');
                return;
            }
        }
        if (multiline && codexState === 'ready' && text.includes('\t')) {
            notice('En Codex para Windows, sustituye las tabulaciones por espacios antes de pegar.');
            return;
        }
        const adaptCodex = multiline && codexState === 'ready';
        if (adaptCodex && normalizePasteNewlines(text).replaceAll('\n', WINDOWS_SHIFT_ENTER).length + 12 > MAX_CLIPBOARD_TEXT) {
            notice('Texto demasiado grande; divídelo antes de pegar.');
            return;
        }
        notice('');
        codexPaste = adaptCodex;
        try { terminal.paste(text); }
        finally { codexPaste = false; }
    };
    const paste = async () => {
        if (!ready() || !focused() || reading) return;
        const before = revision;
        reading = true;
        try {
            const text = await clipboard.readText();
            if (before === revision && !abort.signal.aborted) await deliver(text);
        } catch {
            if (before === revision && !abort.signal.aborted) notice('No se pudo leer el portapapeles.');
        } finally { reading = false; }
    };
    const copy = async () => {
        const text = selection();
        if (!text) return;
        try { await clipboard.writeText(text); }
        catch { if (!abort.signal.aborted) notice('No se pudo copiar la selección.'); }
    };

    textarea.addEventListener('blur', invalidate, options);
    host.ownerDocument.defaultView?.addEventListener('blur', invalidate, options);
    const input = terminal.onData(data => {
        invalidate();
        // Keep the delimiters generated by xterm, but express the pasted line
        // breaks as the Codex editor's explicit newline key on native Windows.
        acceptInput(codexPaste ? data.replaceAll('\r', WINDOWS_SHIFT_ENTER) : data);
    });
    // Native menu paste can arrive as a DOM event without a keydown. Capture it
    // before xterm's native listeners so it shares the same safety checks.
    host.addEventListener('paste', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.isTrusted) void paste();
    }, { ...options, capture: true });
    terminal.attachCustomKeyEventHandler(event => {
        if (event.type !== 'keydown' || event.altKey || event.metaKey || event.isComposing) return true;
        const key = event.key.toLowerCase();
        if ((key === 'v' && event.ctrlKey) || (key === 'insert' && event.shiftKey && !event.ctrlKey)) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) void paste();
            return false;
        }
        if (key === 'c' && event.ctrlKey && (event.shiftKey || !!selection())) {
            event.preventDefault();
            if (!event.repeat) void copy();
            return false;
        }
        return true;
    });

    return { copy, paste, resetApplication: () => { codexState = 'inactive'; invalidate(); },
        dispose: () => { abort.abort(); input.dispose(); codexActivity.dispose(); } };
}
