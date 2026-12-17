export const BUILTIN_PROFILES = { pwsh: 'PowerShell 7', powershell: 'Windows PowerShell', cmd: 'CMD', gitbash: 'Git Bash' } as const;
export type BuiltinProfile = keyof typeof BUILTIN_PROFILES;
export type CustomProfileId = `custom:${string}`;
export type ProfileId = BuiltinProfile | CustomProfileId;
export const isBuiltinProfile = (value: unknown): value is BuiltinProfile => typeof value === 'string' && Object.hasOwn(BUILTIN_PROFILES, value);
export const isCustomProfile = (value: unknown): value is CustomProfileId => typeof value === 'string' && /^custom:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export type ProfileDirectory = { readonly kind: 'home' | 'selected' | 'project' } | { readonly kind: 'fixed'; readonly path: string };
export interface CustomProfile {
  readonly id: CustomProfileId;
  readonly name: string;
  readonly executable: string;
  readonly args: readonly string[];
  readonly directory: ProfileDirectory;
}
export interface ProfileCatalog { readonly schemaVersion: 1; readonly revision: number; readonly profiles: readonly CustomProfile[] }
export interface ProfileState {
  readonly catalog: ProfileCatalog;
  readonly writable: boolean;
  readonly message: string;
  readonly available: readonly ProfileId[];
}
export interface ProfileEdit {
  readonly id: CustomProfileId | null;
  readonly revision: number;
  readonly name: string;
  readonly selection: string | null;
  readonly args: readonly string[];
  readonly directory: ProfileDirectory;
}
export interface TerminalProfilesApi {
  list(): Promise<ProfileResult<ProfileState>>;
  chooseExecutable(): Promise<ProfileResult<{ readonly token: string; readonly path: string } | null>>;
  save(edit: ProfileEdit): Promise<ProfileResult<ProfileState>>;
  remove(id: CustomProfileId, revision: number): Promise<ProfileResult<ProfileState>>;
}
export type ProfileResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };
