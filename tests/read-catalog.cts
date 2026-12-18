import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { WorkspaceCollection } from '../src/shared/workspace-api.js';
import { DATABASE_FILENAME } from '../src/core/persistence/workspace-database.cjs';

export async function readCatalog(directory: string): Promise<WorkspaceCollection | null> {
  try {
    const db = new DatabaseSync(join(directory, DATABASE_FILENAME), { readOnly: true });
    try {
      const rows = db.prepare('SELECT id, selected, configuration FROM workspaces ORDER BY ordinal').all();
      const activeId = rows.find(row => row.selected === 1)?.id;
      if (typeof activeId !== 'string') return null;
      return { schemaVersion: 2, activeId, workspaces: rows.map(row => JSON.parse(String(row.configuration))) };
    } finally { db.close(); }
  } catch { return null; }
}
