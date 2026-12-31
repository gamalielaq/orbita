import { randomUUID } from 'node:crypto';
import type { IDisposable, IPty } from 'node-pty';
import { GIT_BASH_PROMPT_COMMAND, resolveTerminalDirectory, resolveWindowsShell, TerminalFault } from './windows-shell.cjs';
import { CwdTracker } from './cwd-tracker.cjs';
import { PowerShellDirectory } from './powershell-directory.cjs';
import type { CreateTerminal, TerminalData, TerminalErrorEvent, TerminalExit, TerminalExitEvent, TerminalSize, TerminalState } from '../../shared/terminal-api.js';
import { isCustomProfile, type ProfileId } from '../../shared/terminal-profiles.js';

export interface TerminalLaunch { readonly profile: ProfileId; readonly name?: string; readonly cwd: string; readonly executable: string; readonly args: string[] }

const BATCH = 16 * 1024;
const HIGH = 128 * 1024;
const LOW = 64 * 1024;
const MAX_PENDING = 512 * 1024;
export const MAX_TERMINAL_SESSIONS = 16;

export interface TerminalSink {
    data(event: TerminalData): void;
    exit(event: TerminalExitEvent): void;
    error(event: TerminalErrorEvent): void;
}

interface Session {
    state: TerminalState;
    readonly cwdTracker: CwdTracker;
    pty?: IPty;
    directory?: PowerShellDirectory;
    subscriptions: IDisposable[];
    pending: string;
    paused: boolean;
    sequence: number;
    waiting?: number;
    sink?: TerminalSink;
    flush?: NodeJS.Immediate;
    overflow?: boolean;
    reported?: boolean;
}

export class TerminalSessionManager {
    constructor(private readonly cwdChanged: (id: string, cwd: string) => void = () => {}) {}
    private readonly sessions = new Map<string, Session>();
    private readonly retiring = new Set<Promise<void>>();
    get size(): number { return this.sessions.size; }

    async create(request: CreateTerminal, stillOwned: () => boolean, launch?: TerminalLaunch): Promise<TerminalState> {
        if (!stillOwned()) throw new TerminalFault('NOT_AUTHORIZED', 'El documento solicitante ya no está activo.');
        if (!launch && isCustomProfile(request.profile)) throw new TerminalFault('SHELL_UNAVAILABLE', 'El perfil personalizado no está disponible.');
        const shell: TerminalLaunch = launch ?? await resolveWindowsShell(isCustomProfile(request.profile) ? undefined : request.profile, request.cwd);
        if (!stillOwned()) throw new TerminalFault('NOT_AUTHORIZED', 'El documento solicitante ya no está activo.');
        if (this.sessions.size >= MAX_TERMINAL_SESSIONS) throw new TerminalFault('LIMIT', 'Se alcanzó el límite de 16 sesiones simultáneas.');
        const directory = !request.agent && request.directoryNavigation && (shell.profile === 'powershell' || shell.profile === 'pwsh') ? await PowerShellDirectory.create().catch(() => undefined) : undefined;
        let cwd: string;
        try {
            if (!stillOwned()) throw new TerminalFault('NOT_AUTHORIZED', 'El documento solicitante ya no está activo.');
            // Resolved launches (custom profiles and agents included) can await other work.
            // Revalidate in Core immediately before spawning, not just in their resolver.
            cwd = await resolveTerminalDirectory(shell.cwd);
            if (!stillOwned()) throw new TerminalFault('NOT_AUTHORIZED', 'El documento solicitante ya no está activo.');
            if (this.sessions.size >= MAX_TERMINAL_SESSIONS) throw new TerminalFault('LIMIT', 'Se alcanzó el límite de 16 sesiones simultáneas.');
        } catch (error) {
            directory?.dispose();
            throw error;
        }
        const cwdTracking = request.agent ? 'agent-launch' : directory || shell.profile === 'cmd' || shell.profile === 'gitbash' ? 'pending' : 'unavailable';
        const state: TerminalState = { id: randomUUID(), profile: shell.profile, ...(request.agent ? { agent: request.agent } : {}), ...(shell.name ? { profileName: shell.name } : {}), cwd, cwdTracking, cols: request.cols, rows: request.rows, status: 'running', directoryNavigation: !!directory };
        let pty: IPty;
        try {
            const { spawn }: typeof import('node-pty') = require('node-pty');
            pty = spawn(shell.executable, directory?.argsFor(cwd) ?? shell.args, {
                cwd, cols: state.cols, rows: state.rows,
                env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor',
                    ...(!request.agent && shell.profile === 'cmd' ? { PROMPT: '$E]9;9;$P$E\\' + (process.env.PROMPT ?? '$P$G') } : {}),
                    ...(!request.agent && shell.profile === 'gitbash' ? { PROMPT_COMMAND: GIT_BASH_PROMPT_COMMAND } : {}) }, name: 'xterm-256color', useConptyDll: true
            });
        } catch { directory?.dispose(); throw new TerminalFault('PTY_FAILURE', 'No se pudo iniciar la pseudoterminal.'); }
        const session: Session = { state, pty, directory, cwdTracker: new CwdTracker(), pending: '', paused: false, sequence: 0, subscriptions: [] };
        this.sessions.set(state.id, session);
        session.subscriptions.push(pty.onData(data => this.receive(session, data)), pty.onExit(({ exitCode, signal }) => {
            this.finish(session, { exitCode, signal, reason: 'natural' }, false);
        }));
        return state;
    }

    getState(id: string): TerminalState { return this.get(id).state; }

    splitContext(id: string): Pick<TerminalState, 'profile' | 'cwd'> {
        const { state } = this.running(id).session;
        if (state.cwdTracking !== 'observed' && state.cwdTracking !== 'agent-launch') {
            throw new TerminalFault('CWD_UNAVAILABLE', 'No se puede dividir: el perfil aún no ha comunicado un directorio actual fiable. Requiere metadatos de cwd compatibles (OSC 9;9).');
        }
        return { profile: state.profile, cwd: state.cwd };
    }

    directory(id: string): PowerShellDirectory {
        const channel = this.running(id).session.directory;
        if (!channel) throw new TerminalFault('PROMPT_NOT_READY', 'La navegación visual requiere PowerShell compatible.');
        return channel;
    }

    attach(id: string, sink: TerminalSink): void {
        const session = this.get(id);
        if (session.sink) return;
        session.sink = sink;
        this.schedule(session);
    }

    acknowledge(id: string, sequence: number): void {
        const session = this.get(id);
        if (session.waiting !== sequence) throw new TerminalFault('INVALID_ARGUMENT', 'Secuencia de salida no válida.');
        session.waiting = undefined;
        this.schedule(session);
    }

    write(id: string, data: string): void { this.running(id).pty.write(data); }

    resize(id: string, size: TerminalSize): void {
        const { session, pty } = this.running(id);
        if (session.state.cols === size.cols && session.state.rows === size.rows) return;
        pty.resize(size.cols, size.rows);
        session.state = { ...session.state, cols: size.cols, rows: size.rows };
    }

    close(id: string, notify = true): void {
        const session = this.sessions.get(id);
        if (!session) return;
        this.sessions.delete(id);
        if (session.flush) clearImmediate(session.flush);
        this.stop(session, true);
        if (notify && !session.reported) session.sink?.exit({ id, exit: session.state.exit ?? { exitCode: null, reason: 'closed' } });
        session.sink = undefined;
        session.pending = '';
    }

    closeAll(): void { for (const id of this.sessions.keys()) this.close(id, false); }

    async drain(): Promise<void> {
        // ConPTY kill is asynchronous. Keep the native addon/event loop alive while its
        // own exit notifications and pipe workers finish; never kill unrelated processes.
        while (this.retiring.size) await Promise.all([...this.retiring]);
        await new Promise<void>(resolve => setTimeout(resolve, 250));
    }

    private get(id: string): Session {
        const session = this.sessions.get(id);
        if (!session) throw new TerminalFault('NOT_FOUND', 'La sesión no existe o ya se cerró.');
        return session;
    }

    private running(id: string) {
        const session = this.get(id);
        if (!session.pty) throw new TerminalFault('NOT_RUNNING', 'La sesión finalizó.');
        return { session, pty: session.pty };
    }

    private receive(session: Session, data: string): void {
        if (!session.pty) return;
        const cwd = session.state.agent ? undefined : session.cwdTracker.accept(data);
        if (cwd && (cwd !== session.state.cwd || session.state.cwdTracking !== 'observed')) {
            session.state = { ...session.state, cwd, cwdTracking: 'observed' };
            this.cwdChanged(session.state.id, cwd);
        }
        if (session.pending.length + data.length > MAX_PENDING) {
            session.overflow = true;
            this.finish(session, { exitCode: null, reason: 'overflow' }, true);
            return;
        }
        session.pending += data;
        if (!session.paused && session.pending.length >= HIGH) {
            session.paused = true;
            session.pty.pause();
        }
        this.schedule(session);
    }

    private finish(session: Session, exit: TerminalExit, kill: boolean): void {
        this.stop(session, kill);
        session.state = { ...session.state, status: 'exited', exit };
        this.schedule(session);
    }

    private stop(session: Session, kill: boolean): void {
        const pty = session.pty;
        session.pty = undefined;
        session.directory?.dispose();
        session.directory = undefined;
        for (const subscription of session.subscriptions.splice(0)) subscription.dispose();
        if (kill && pty) {
            let complete!: () => void;
            const retired = new Promise<void>(resolve => { complete = resolve; });
            this.retiring.add(retired);
            let subscription: IDisposable | undefined;
            const finish = () => { clearTimeout(deadline); subscription?.dispose(); complete(); };
            const deadline = setTimeout(finish, 1500);
            subscription = pty.onExit(finish);
            void retired.then(() => this.retiring.delete(retired));
            // Let ConPTY drain its close notification even if output was paused.
            try { if (session.paused) pty.resume(); } catch { /* The pipe may already be closed. */ }
            try { pty.kill(); } catch { /* Windows can close the handle between check and kill. */ }
        }
    }

    private schedule(session: Session): void {
        if (!session.sink || session.flush || session.waiting !== undefined) return;
        session.flush = setImmediate(() => {
            session.flush = undefined;
            const sink = session.sink;
            if (!sink) return;
            if (session.pending.length) {
                // Avoid cutting a UTF-16 surrogate pair between batches.
                let end = Math.min(BATCH, session.pending.length);
                if (end < session.pending.length && /[\uD800-\uDBFF]/.test(session.pending[end - 1])) end--;
                const data = session.pending.slice(0, end);
                session.pending = session.pending.slice(end);
                const sequence = session.waiting = ++session.sequence;
                sink.data({ id: session.state.id, sequence, data });
                if (session.paused && session.pending.length <= LOW && session.pty) {
                    session.paused = false;
                    session.pty.resume();
                }
            } else if (session.state.exit && !session.reported) {
                session.reported = true;
                if (session.overflow) sink.error({ id: session.state.id, error: { code: 'OUTPUT_OVERFLOW', message: 'La terminal superó el búfer de salida permitido.' } });
                sink.exit({ id: session.state.id, exit: session.state.exit });
            }
        });
    }
}
