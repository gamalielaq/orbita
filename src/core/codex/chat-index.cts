import { DatabaseSync } from 'node:sqlite';
import type { ChatThread } from '../../shared/chat-api.js';

export class ChatIndex {
  private readonly db: DatabaseSync;
  private readonly baseline;
  private guard() {
    const row = this.db.prepare('PRAGMA data_version').get();
    if (row?.['data_version'] !== this.baseline) throw Error('El índice cambió externamente.');
  }
  constructor(file: string) {
    const db = (this.db = new DatabaseSync(file));
    try {
      this.baseline = db.prepare('PRAGMA data_version').get()?.['data_version'];
      const version = db.prepare('PRAGMA user_version').get()?.['user_version'];
      if (version === 0)
        db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE connection(id INTEGER PRIMARY KEY CHECK(id=1), executable TEXT, account TEXT);
    CREATE TABLE threads(id TEXT PRIMARY KEY,space TEXT,connection TEXT,owner TEXT,cwd TEXT,title TEXT);
    CREATE TABLE preferences(space TEXT,connection TEXT,model TEXT,PRIMARY KEY(space,connection));
    PRAGMA user_version=1; COMMIT;`);
      else if (version !== 1) throw Error();
    } catch {
      db.close();
      throw Error('Índice de conversaciones incompatible.');
    }
  }
  connection() {
    this.guard();
    const row = this.db.prepare('SELECT executable,account FROM connection WHERE id=1').get();
    if (!row) return undefined;
    const file = row['executable'],
      account = row['account'];
    if (
      typeof file !== 'string' ||
      !file ||
      file.length > 4096 ||
      typeof account !== 'string' ||
      !/^[a-f0-9]{64}$/.test(account)
    )
      throw Error('Conexión inválida.');
    return { executable: file, account };
  }
  connect(file: string, user: string) {
    this.guard();
    this.db.prepare('INSERT OR REPLACE INTO connection VALUES(1,?,?)').run(file, user);
  }
  disconnect() {
    this.guard();
    this.db.exec('DELETE FROM connection');
  }
  model(space: string, c: string) {
    return String(
      this.db.prepare('SELECT model FROM preferences WHERE space=? AND connection=?').get(space, c)?.['model'] ??
        '',
    );
  }
  select(space: string, c: string, m: string) {
    this.guard();
    this.db.prepare('INSERT OR REPLACE INTO preferences VALUES(?,?,?)').run(space, c, m);
  }
  list(space: string, c: string, user: string) {
    this.guard();
    return this.db
      .prepare('SELECT id,cwd,title FROM threads WHERE space=? AND connection=? AND owner=? ORDER BY rowid DESC')
      .all(space, c, user)
      .map((row): ChatThread => {
        const id = row['id'],
          cwd = row['cwd'],
          title = row['title'];
        if (
          typeof id !== 'string' ||
          !/^[a-zA-Z0-9._:-]{1,256}$/.test(id) ||
          typeof cwd !== 'string' ||
          cwd.length > 4096 ||
          typeof title !== 'string' ||
          title.length > 120
        )
          throw Error('Hilo inválido.');
        return { id, cwd, title };
      });
  }
  put(space: string, c: string, user: string, cwd: string, id: string) {
    this.guard();
    this.db
      .prepare('INSERT INTO threads VALUES (?,?,?,?,?,?)')
      .run(id, space, c, user, cwd, new Date().toLocaleString('es'));
  }
  remove(space: string) {
    this.guard();
    this.db.prepare('DELETE FROM threads WHERE space=?').run(space);
    this.db.prepare('DELETE FROM preferences WHERE space=?').run(space);
  }
  close() {
    this.db.close();
  }
}
