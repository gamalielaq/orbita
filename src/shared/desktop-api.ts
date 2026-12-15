import type { TerminalApi } from './terminal-api.js';
import type { WorkspaceApi } from './workspace-api.js';

export interface DesktopApi {
  getVersion(): Promise<string>;
  readonly terminal: TerminalApi;
  readonly workspace: WorkspaceApi;
}
