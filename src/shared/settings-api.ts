import type { ProfileId } from './terminal-profiles.js';

export interface Settings {
  readonly schemaVersion: 1;
  readonly appearance: { readonly theme: 'dark' | 'light' | 'system' };
  readonly workspace: { readonly grid: boolean; readonly panelWidth: number; readonly startupId: string | null; readonly favoriteProjects?: readonly string[]; readonly recentProjects?: readonly string[] };
  readonly terminal: { readonly fontSize: number; readonly scrollback: number; readonly defaultProfile: ProfileId | 'auto' };
}
export type SettingsSection = 'appearance' | 'workspace' | 'terminal';
export const SETTINGS_LIMITS = { panelWidth: [200, 640], fontSize: [10, 24], scrollback: [500, 10000] } as const;
export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1, appearance: { theme: 'dark' }, workspace: { grid: true, panelWidth: 320, startupId: null },
  terminal: { fontSize: 12, scrollback: 2000, defaultProfile: 'auto' },
};
export interface SettingsState { readonly settings: Settings; readonly writable: boolean; readonly message: string }
export type SettingsResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };
export interface SettingsApi {
  read(): Promise<SettingsResult<SettingsState>>;
  save(settings: Settings): Promise<SettingsResult<SettingsState>>;
}
