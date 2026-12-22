import {createHash,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {mkdir,realpath,stat} from 'node:fs/promises';
import type {ChatAction,ChatEvent,ChatState,ChatModel} from '../../shared/chat-api.js';
import {ChatIndex} from './chat-index.cjs';
import {detectCodex} from './installation.cjs';
import {runCodexProbe} from './probe.cjs';
import {historyLines,runTurn,startThread,type Run} from './conversation.cjs';

interface Job extends Run {space:string; id:string; controller:AbortController; done:Promise<void>}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');

export class Chat {
 private storage?:ChatIndex;
 private get index(){return this.storage??=new ChatIndex(join(this.directory,'assistant.sqlite'));}
 private models:ChatModel[]=[];
 private version='';
 private readonly jobs=new Set<Job>();
 private busy=false;
 constructor(private directory:string,private root:(id:string)=>string|null|undefined,private emit:(e:ChatEvent)=>void,private directoryFor:(id:string)=>Promise<string>){}
 count(space?:string){return [...this.jobs].filter(j=>!space||j.space===space).length;}
 async abort(space?:string){
  await Promise.all([...this.jobs].filter(j=>!space||j.space===space).map(j=>{j.controller.abort();return j.done;}));
 }
 async remove(space:string){await this.abort(space);this.index.remove(space);}
 async close(){await this.abort();this.storage?.close();this.storage=undefined;}
 private state(space:string,error?:string):ChatState{
  const conn=this.index.connection();
  return {connected:!!conn,account:conn?'ChatGPT':'',version:this.version,models:this.models,
   selected:conn?this.index.model(space,conn.account):'',running:[...this.jobs].filter(j=>j.space===space).map(j=>j.id),
   history:conn?this.index.list(space,'codex',conn.account):[],error};
 }
 async action(a:ChatAction,file?:string,valid=()=>true):Promise<ChatState>{
  const space=a.space;
  const root=this.root(space);
  if(root===undefined)throw Error();
  const state=(err?:string)=>this.state(space,err);
  if(a.kind==='state')return state();
  if(a.kind==='cancel'||a.kind==='decide'){
   const job=[...this.jobs].find(j=>j.id===a.id&&j.space===space);
   if(!job)return state('Ejecución no disponible.');
   if(a.kind==='cancel'){if(job.interrupt)job.interrupt();else job.controller.abort();}
   else if(a.kind==='decide')job.decide?.(a.request,a.allow);
   return state();
  }
  const conn=this.index.connection();
  const installing=['choose','connect','refresh','disconnect'].includes(a.kind);
  if(this.busy||this.count()>=6||(installing&&this.count()))return state('Hay operaciones en curso.');
  if(a.kind==='disconnect'){this.index.disconnect();this.version='';this.models=[];return state();}
  if(a.kind==='choose'&&!file)return state();
  if(a.kind==='select'){
   if(!conn||!this.models.some(m=>m.id===a.model))return state('Modelo no disponible.');
   this.index.select(space,conn.account,a.model);return state();
  }
  if(!installing&&!conn)return state('Conecta Codex primero.');
  if(a.kind==='send'&&(!this.models.some(m=>m.id===a.model)||(!root&&a.tools)))return state('Modelo o permisos no disponibles.');
  const previous='id' in a?a.id:undefined;
  if(previous&&(!state().history.some(t=>t.id===previous)||state().running.includes(previous)))return state('Conversación ocupada o no disponible.');
  if(installing)this.busy=true;
  const job:Job={space,id:previous??randomUUID(),controller:new AbortController(),done:Promise.resolve()};
  this.jobs.add(job);
  let failure='No se pudo conectar con Codex.';
  let notified=false;
  let finished:Omit<ChatEvent,'space'|'id'>|undefined;
  const event=(e:Omit<ChatEvent,'space'|'id'>)=>{
   if(!valid())return;
   if(e.type==='done'){notified=true;finished=e;return;}
   this.emit({...e,space,id:job.id});
  };
  const execute=async()=>{
   const isolation=join(this.directory,'assistant-cwd',digest(space));
   await mkdir(isolation,{recursive:true});
   const cwd=root&&!installing?await realpath(await this.directoryFor(root)):isolation;
   if(root&&!(await stat(cwd)).isDirectory())throw Error();
   const check=()=>{job.controller.signal.throwIfAborted();if(!valid()||this.root(space)!==root)throw Error();};
   check();
   const result=await runCodexProbe(isolation,{
    signal:job.controller.signal,
    detect:dir=>detectCodex(dir,undefined,file??(a.kind==='connect'?undefined:conn?.executable)),
    session:async(client,report,identity)=>{
     check();
     if(!identity||!report.installation||report.authentication.type!=='chatgpt'){failure='Se requiere una cuenta local de ChatGPT identificable.';throw Error();}
     const user=digest(identity.toLowerCase());
     if(conn&&conn.account!==user){failure='La cuenta cambió. Desvincula la conexión antes de continuar.';throw Error();}
     if(installing){
      this.models=report.models.map(m=>({...m,name:m.displayName}));
      this.version=report.installation.version;
      this.index.connect(report.installation.executable,user);
      return;
     }
     if(previous){
      const entry=state().history.find(h=>h.id===previous);
      if(entry?.cwd!==cwd){failure='Cambió la carpeta. Vuelve al contexto original o inicia otra conversación.';throw Error();}
      if(a.kind==='read'){
       const lines=historyLines(await client.request('thread/read',{threadId:previous,includeTurns:true}),previous,cwd);
       check();event({type:'lines',lines});return;
      }
     }
     if(a.kind!=='send')throw Error();
     const model=report.models.find(m=>m.id===a.model);
     if(!model){failure='Actualiza el catálogo de modelos.';throw Error();}
     const id=await startThread(client,cwd,model.model,!!a.tools,previous);
     check();
     if(!previous)this.index.put(space,'codex',user,cwd,id);
     job.id=id;
     event({type:'start'});
     await runTurn(client,job,id,cwd,model.model,a.text,!!a.tools,event,job.controller.signal);
    }
   });
   if(result.status!=='checked'){
    if(result.status==='authentication-required')failure='Inicia sesión con Codex y vuelve a conectar.';
    else if(result.status==='unavailable')failure='No se encontró Codex.';
    else if(result.failure?.code==='UNSUPPORTED_VERSION')failure='Selecciona Codex 0.166.x.';
    throw Error();
   }
  };
  let failed=false;
  job.done=execute().catch(()=>{
   failed=true;
   if(installing){this.models=[];this.version='';}
   if(a.kind==='send')finished={type:'done',error:failure};
  }).finally(()=>{this.jobs.delete(job);if(installing)this.busy=false;
   if(valid()&&finished)this.emit({...finished,space,id:job.id});});
  if(a.kind!=='send')await job.done;
  return state(failed?failure:undefined);
 }
}
