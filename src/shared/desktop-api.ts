import type { TerminalApi } from './terminal-api.js';

export interface DesktopApi {
  getVersion(): Promise<string>;
  readonly terminal: TerminalApi;
}
