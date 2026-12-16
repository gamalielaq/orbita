import { app, BrowserWindow, clipboard, ipcMain, protocol, type IpcMainInvokeEvent, type Session } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_CLIPBOARD_TEXT } from '../shared/clipboard-text.js';

const scheme = 'workspace';
const host = 'app';
export const uiOrigin = `${scheme}://${host}`;
const entryUrl = `${uiOrigin}/`;
export const uiUrls = { workspace: entryUrl, welcome: `${entryUrl}?welcome=1`, lab: `${entryUrl}?terminal-lab=1`, demo: `${entryUrl}?workspace-demo=1` } as const;
export const isWorkspaceUrl = (url: string): boolean => url === uiUrls.workspace || url === uiUrls.welcome;
const rendererDir = join(__dirname, '../../../renderer/browser');
const hardenedSessions = new WeakSet<Session>();
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const assetTypes: Readonly<Record<string, string>> = {
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
};

// Electron requires privileged scheme registration before app readiness.
protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true } }]);

export function registerUiProtocol(): void {
    protocol.handle(scheme, async (request) => {
        const url = new URL(request.url);
        if (request.method !== 'GET' || url.protocol !== `${scheme}:` || url.host !== host || url.username || url.password) {
            return new Response(null, { status: 404 });
        }

        const asset = /^\/([a-zA-Z0-9_-]+(\.(?:js|css)))$/.exec(url.pathname);
        const font = /^\/assets\/fonts\/([a-zA-Z0-9_-]+\.woff2)$/.exec(url.pathname);
        const resource = url.pathname === '/'
            ? { file: 'index.html', type: 'text/html; charset=utf-8' }
            : font ? { file: join('assets', 'fonts', font[1]), type: 'font/woff2' }
                : asset && { file: asset[1], type: assetTypes[asset[2]] };
        if (!resource) return new Response(null, { status: 404 });
        try {
            return new Response(await readFile(join(rendererDir, resource.file)), {
                headers: {
                    'Content-Type': resource.type,
                    'Content-Security-Policy': isWorkspaceUrl(url.href) || url.href === uiUrls.lab
                        ? `${csp}; style-src-elem 'self' 'unsafe-inline'; style-src-attr 'unsafe-inline'` : csp,
                    'X-Content-Type-Options': 'nosniff',
                },
            });
        } catch (error) {
            if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
                return new Response(null, { status: 404 });
            }
            console.error('No se pudo leer un recurso de la interfaz:', error);
            return new Response(null, { status: 500 });
        }
    });
}

export function registerDesktopIpc(getWindow: () => BrowserWindow | null): void {
    const authorize = (event: IpcMainInvokeEvent) => {
        const window = getWindow();
        if (!window || window.isDestroyed() || event.sender !== window.webContents ||
            !event.senderFrame || event.senderFrame !== window.webContents.mainFrame ||
            event.senderFrame.origin !== uiOrigin) {
            throw new Error('Solicitud IPC no autorizada');
        }
        return event.senderFrame.url;
    };
    const authorizeClipboard = (event: IpcMainInvokeEvent) => {
        const url = authorize(event);
        if (url !== uiUrls.workspace && url !== uiUrls.welcome && url !== uiUrls.lab) {
            throw new Error('Solicitud IPC no autorizada');
        }
    };
    ipcMain.handle('app:get-version', (event, ...args: unknown[]) => {
        authorize(event);
        if (args.length !== 0) throw new Error('Solicitud IPC inválida');
        return app.getVersion();
    });
    ipcMain.handle('clipboard:read-text', async (event, ...args: unknown[]) => {
        authorizeClipboard(event);
        if (args.length !== 0) throw new Error('Solicitud IPC inválida');
        const text = await clipboard.readText();
        return text.length <= MAX_CLIPBOARD_TEXT ? text : null;
    });
    ipcMain.handle('clipboard:write-text', (event, ...args: unknown[]) => {
        authorizeClipboard(event);
        const [text] = args;
        if (args.length !== 1 || typeof text !== 'string' || text.length === 0 || text.length > MAX_CLIPBOARD_TEXT) {
            throw new Error('Solicitud IPC inválida');
        }
        return clipboard.writeText(text);
    });
}

export function createWindow(show = true, nativeTitlebar = true): BrowserWindow {
    const window = new BrowserWindow({
        show,
        width: 1440, height: 900,
        frame: nativeTitlebar,
        titleBarStyle: nativeTitlebar ? 'hidden' : undefined,
        titleBarOverlay: nativeTitlebar ? { color: '#0C0F0A', symbolColor: '#E2E3D9', height: 40 } : false,
        webPreferences: {
            preload: join(__dirname, '../preload/index.cjs'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            webviewTag: false,
        },
    });
    hardenPermissions(window.webContents.session);
    window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
    window.webContents.on('will-redirect', event => event.preventDefault());
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return window;
}

function hardenPermissions(session: Session): void {
    if (hardenedSessions.has(session)) return;
    hardenedSessions.add(session);
    session.setPermissionCheckHandler(() => false);
    session.setPermissionRequestHandler((_contents, _permission, done) => done(false));
}

export function loadUi(window: BrowserWindow, mode: keyof typeof uiUrls = 'workspace'): Promise<void> {
    return window.loadURL(uiUrls[mode]);
}
