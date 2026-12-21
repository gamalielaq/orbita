import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { existsSync, linkSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { validateWorkspaceCollection, WorkspaceCollectionStore } from './workspace-collection.cjs';
import type { WorkspaceCollection, WorkspaceCollectionLoad, WorkspaceSave } from '../../shared/workspace-api.js';
import { WORKSPACE_LIMIT } from '../../shared/workspace-api.js';

export const DATABASE_FILENAME = 'orbita.sqlite';
const maxBytes = 4 * 1024 * 1024;
const version = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()?.user_version;

function read(db: DatabaseSync): WorkspaceCollection {
  if (version(db) !== 1) throw new Error('Unsupported database');
  // Read one extra row so an oversized catalog is rejected rather than truncated.
  const rows = db.prepare('SELECT id, selected, configuration FROM workspaces ORDER BY ordinal LIMIT ?').all(WORKSPACE_LIMIT + 1);
  const selected = rows.filter(row => row.selected === 1);
  if (selected.length !== 1) throw new Error('Invalid selection');
  const value = validateWorkspaceCollection({
    schemaVersion: 2, activeId: selected[0].id,
    workspaces: rows.map(row => {
      if (typeof row.configuration !== 'string' || Buffer.byteLength(row.configuration) > maxBytes) throw new Error('Invalid workspace');
      return JSON.parse(row.configuration) as unknown;
    }),
  });
  if (value.workspaces.some((item, i) => item.layout.id !== rows[i].id) || Buffer.byteLength(JSON.stringify(value)) > maxBytes) throw new Error('Invalid catalog');
  return value;
}

export class WorkspaceDatabase {
  private readonly path: string;
  private readonly legacy: WorkspaceCollectionStore;
  private db?: DatabaseSync;
  private baseline?: string;
  private loaded?: WorkspaceCollectionLoad;

  constructor(...args: ConstructorParameters<typeof WorkspaceCollectionStore>) {
    this.path = join(args[0], DATABASE_FILENAME);
    this.legacy = new WorkspaceCollectionStore(...args);
  }

  // Main serializes all catalog operations, including the initial asynchronous import.
  async load(): Promise<WorkspaceCollectionLoad> {
    if (this.loaded) return this.loaded;
    try {
      if (!existsSync(this.path)) {
        const legacy = await this.legacy.load();
        if (legacy.status !== 'ready') return this.loaded = legacy;
        this.loaded = legacy;
        return legacy;
      }
      this.db = new DatabaseSync(this.path);
      const value = read(this.db);
      this.baseline = JSON.stringify(value);
      return this.loaded = { status: 'ready', value };
    } catch {
      this.close();
      return this.loaded = { status: 'blocked', value: null, message: 'Base de workspaces no disponible o incompatible. Se conservó sin cambios.' };
    }
  }

  async save(input: unknown): Promise<WorkspaceSave> {
    let temporary: string | undefined;
    let staging: DatabaseSync | undefined;
    try {
      if (this.loaded?.status !== 'ready') throw new Error('Read-only');
      const value = validateWorkspaceCollection(input);
      const serialized = JSON.stringify(value);
      if (Buffer.byteLength(serialized) > maxBytes) throw new Error('Catalog too large');
      if (!this.db && serialized === JSON.stringify(this.loaded.value)) return { ok: true };
      // Publish only a committed database. A concurrent creator wins without being replaced.
      if (!this.db) {
        temporary = this.path + '.' + randomUUID() + '.tmp';
        staging = new DatabaseSync(temporary);
      }
      const db = this.db ?? staging!;

      db.exec('BEGIN IMMEDIATE');
      try {
        if (this.baseline === undefined) {
          if (version(db) !== 0 || db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) throw new Error('Database changed');
          db.exec(`CREATE TABLE workspaces (
            id TEXT PRIMARY KEY, ordinal INTEGER UNIQUE NOT NULL,
            selected INTEGER NOT NULL CHECK(selected IN (0,1)),
            configuration TEXT NOT NULL CHECK(json_valid(configuration))
          ) STRICT;
          CREATE UNIQUE INDEX active_workspace ON workspaces(selected) WHERE selected = 1;
          PRAGMA user_version = 1;`);
        } else if (JSON.stringify(read(db)) !== this.baseline) throw new Error('External change');
        if (serialized !== this.baseline) {
          db.exec('DELETE FROM workspaces');
          const insert = db.prepare('INSERT INTO workspaces(id,ordinal,selected,configuration) VALUES(?,?,?,?)');
          value.workspaces.forEach((entry, index) => insert.run(entry.layout.id, index, Number(entry.layout.id === value.activeId), JSON.stringify(entry)));
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      if (temporary && staging) {
        staging.close();
        staging = undefined;
        if (!await this.legacy.sourceUnchanged()) throw new Error('Legacy source changed');
        linkSync(temporary, this.path);
        this.db = new DatabaseSync(this.path);
      }
      this.baseline = serialized;
      this.loaded = { status: 'ready', value };
      return { ok: true };
    } catch {
      return { ok: false, message: 'No se pudo guardar el catálogo. Revisar cambios externos, versión y espacio disponible.' };
    } finally {
      staging?.close();
      if (temporary) {
        try { unlinkSync(temporary); } catch { /* An unpublished file is never loaded. */ }
      }
    }
  }

  close(): void {
    this.db?.close();
    this.db = undefined;
  }
}
