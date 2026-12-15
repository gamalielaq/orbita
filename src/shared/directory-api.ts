export interface DirectoryEntry { readonly path: string; readonly name: string }
export interface DirectoryListing {
  readonly path: string | null;
  readonly parent: string | null;
  readonly entries: readonly DirectoryEntry[];
  readonly truncated: boolean;
}
