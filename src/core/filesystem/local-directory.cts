import { opendir, realpath, stat } from 'node:fs/promises';
import { win32 as path } from 'node:path';

export interface DirectoryIdentity { readonly directory: string; readonly device: bigint; readonly inode: bigint }
const localPath = (value: string): boolean => value.length <= 4096 && /^[a-z]:[\\/][^:\u0000-\u001f\u007f]*$/i.test(value);

// Internal Core capability, never exposed as generic filesystem IPC.
// Keep filesystem errno for domain-specific classification by the caller.
export async function inspectLocalDirectory(input: string, readable = false): Promise<DirectoryIdentity> {
  if (!localPath(input)) throw Object.assign(new Error('Invalid local directory'), { code: 'EINVAL' });
  const directory = path.normalize(await realpath(input));
  if (!localPath(directory)) throw Object.assign(new Error('Invalid resolved directory'), { code: 'EINVAL' });
  const info = await stat(directory, { bigint: true });
  if (!info.isDirectory()) throw Object.assign(new Error('Not a directory'), { code: 'ENOTDIR' });
  if (readable) { const handle = await opendir(directory); await handle.close(); }
  return { directory, device: info.dev, inode: info.ino };
}
