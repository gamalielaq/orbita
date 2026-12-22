import type { ProjectApi } from './project-api.js';
import type { TerminalApi } from './terminal-api.js';
import type { WorkspaceApi } from './workspace-api.js';
import type { SettingsApi } from './settings-api.js';
import type { AssistantApi } from './assistant-api.js';

export interface DesktopApi {
  getVersion(): Promise<string>;
  readonly clipboard: {
    readText(): Promise<string | null>;
    writeText(text: string): Promise<void>;
  };
  readonly terminal: TerminalApi;
  readonly workspace: WorkspaceApi;
  readonly projects: ProjectApi;
  readonly settings: SettingsApi;
  readonly chat: import('./chat-api.js').ChatApi;
  readonly assistant: AssistantApi;
}
