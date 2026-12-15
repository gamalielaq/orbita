import { app, BrowserWindow, ipcMain, protocol, type Session, type WebContents } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const scheme = 'workspace';
const host = 'app';
export const uiOrigin = `${scheme}://${host}`;
const entryUrl = `${uiOrigin}/`;
export const uiUrls = { workspace: entryUrl, lab: `${entryUrl}?terminal-lab=1`, demo: `${entryUrl}?workspace-demo=1` } as const;
const rendererDir = join(__dirname, '../../../renderer/browser');
const managedContents = new WeakSet<WebContents>();
const hardenedSessions = new WeakSet<Session>();
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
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
    const resource = url.pathname === '/'
      ? { file: 'index.html', type: 'text/html; charset=utf-8' }
      : asset && { file: asset[1], type: assetTypes[asset[2]] };
    if (!resource) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(join(rendererDir, resource.file)), {
        headers: {
          'Content-Type': resource.type,
          'Content-Security-Policy': url.href === uiUrls.workspace || url.href === uiUrls.lab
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
  ipcMain.handle('app:get-version', (event, ...args: unknown[]) => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents ||
        !event.senderFrame || event.senderFrame !== window.webContents.mainFrame ||
        event.senderFrame.origin !== uiOrigin || args.length !== 0) {
      throw new Error('Solicitud IPC no autorizada');
    }
    return app.getVersion();
  });
}

export function createWindow(show = true): BrowserWindow {
  const window = new BrowserWindow({
    show,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  });
  managedContents.add(window.webContents);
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
  const allow = (contents: WebContents | null, permission: string, mainFrame: boolean, url?: string): boolean => {
    if (!contents || contents.isDestroyed() || !managedContents.has(contents) || !mainFrame) return false;
    const current = contents.getURL();
    return (current === uiUrls.workspace || current === uiUrls.lab) && (!url || url === current) &&
      (permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
  };
  session.setPermissionCheckHandler((contents, permission, origin, details) =>
    origin === uiOrigin && allow(contents, permission, details.isMainFrame, details.requestingUrl));
  session.setPermissionRequestHandler((contents, permission, done, details) =>
    done(allow(contents, permission, details.isMainFrame, details.requestingUrl)));
}

export function loadUi(window: BrowserWindow, mode: keyof typeof uiUrls = 'workspace'): Promise<void> {
  return window.loadURL(uiUrls[mode]);
}
