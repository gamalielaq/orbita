export interface DirectoryEntry { readonly path: string; readonly name: string; readonly freeBytes?: number }
export interface DirectoryListing {
  readonly path: string | null;
  readonly parent: string | null;
  readonly home: string;
  readonly entries: readonly DirectoryEntry[];
  readonly truncated: boolean;
}
