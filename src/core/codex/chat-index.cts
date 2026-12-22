import {DatabaseSync} from 'node:sqlite';
import type { ChatThread } from '../../shared/chat-api.js';

export class ChatIndex {
 private readonly db:DatabaseSync;
 constructor(file:string){
  const db=this.db=new DatabaseSync(file);
  try{
   const version=db.prepare('PRAGMA user_version').get()?.['user_version'];
   if(version===0)db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE connection(id INTEGER PRIMARY KEY CHECK(id=1), executable TEXT, account TEXT);
    CREATE TABLE threads(id TEXT PRIMARY KEY,space TEXT,connection TEXT,owner TEXT,cwd TEXT,title TEXT);
    CREATE TABLE preferences(space TEXT,connection TEXT,model TEXT,PRIMARY KEY(space,connection));
    PRAGMA user_version=1; COMMIT;`);
   else if(version!==1)throw Error();
  }catch{db.close();throw Error('Índice de conversaciones incompatible.');}
 }
 connection(){return this.db.prepare('SELECT executable,account FROM connection').get() as {executable:string;account:string}|undefined;}
 connect(file:string,user:string){this.db.prepare('INSERT OR REPLACE INTO connection VALUES(1,?,?)').run(file,user);}
 disconnect(){this.db.exec('DELETE FROM connection');}
 model(space:string,c:string){return String(this.db.prepare('SELECT model FROM preferences WHERE space=? AND connection=?').get(space,c)?.['model']??'');}
 select(space:string,c:string,m:string){this.db.prepare('INSERT OR REPLACE INTO preferences VALUES(?,?,?)').run(space,c,m);}
 list(space:string,c:string,user:string){return this.db.prepare('SELECT id,cwd,title FROM threads WHERE space=? AND connection=? AND owner=? ORDER BY rowid DESC').all(space,c,user) as unknown as ChatThread[];}
 put(space:string,c:string,user:string,cwd:string,id:string){
  this.db.prepare('INSERT INTO threads VALUES (?,?,?,?,?,?)').run(id,space,c,user,cwd,new Date().toLocaleString('es'));
 }
 remove(space:string){
  this.db.prepare('DELETE FROM threads WHERE space=?').run(space);
  this.db.prepare('DELETE FROM preferences WHERE space=?').run(space);
 }
 close(){this.db.close();}
}
