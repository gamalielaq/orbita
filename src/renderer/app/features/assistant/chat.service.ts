import {Injectable,signal} from '@angular/core';
import type {ChatAction,ChatEvent,ChatLine,ChatState} from '../../../../shared/chat-api';

interface Transcript {lines:ChatLine[];partial:ChatLine[];approval?:ChatEvent;error?:string}
export class SpaceChat {
 readonly state=signal<ChatState|null>(null);
 readonly focus=signal('');
 readonly open=signal(false);
 readonly waiting=signal(false);
 readonly composing=signal('');
 readonly tools=signal(false);
 readonly error=signal('');
 readonly threads=signal(new Map<string,Transcript>());
 pending='';
 epoch=0;
 constructor(readonly space:string){}
 current(){return this.threads().get(this.focus());}
 update(id:string,patch:Partial<Transcript>){
  const all=new Map(this.threads());
  all.set(id,{lines:[],partial:[],...all.get(id),...patch});this.threads.set(all);
 }
}

@Injectable({providedIn:'root'})
export class ChatService {
 private readonly spaces=new Map<string,SpaceChat>();
 private readonly api=window.desktop?.chat;
 constructor(){this.api?.subscribe(e=>this.receive(e));}
 for(id:string){
  let s=this.spaces.get(id);
  if(!s){
   s=new SpaceChat(id);this.spaces.set(id,s);
   if(this.api)void this.sync(s);
  }
  return s;
 }
 private async sync(s:SpaceChat){
  await this.call(s,{kind:'state'});
  if(s.state()?.connected&&!s.state()?.models.length&&!this.refreshing){
   this.refreshing=true;await this.call(s,{kind:'refresh'});this.refreshing=false;
  }
 }
 private refreshing=false;
 private receive(e:ChatEvent){
  const s=this.spaces.get(e.space);if(!s)return;
  const t=s.threads().get(e.id);
  if(e.type==='start'){
   s.focus.set(e.id);s.update(e.id,{lines:[...t?.lines??[],{role:'user',text:s.pending}],error:undefined});
   if(s.pending===s.composing())s.composing.set('');
   s.pending='';void this.call(s,{kind:'state'});
  }else if(e.type==='lines'){
   if(s.state()?.running.includes(e.id)||s.pending)s.update(e.id,{partial:e.lines??[]});
   else s.update(e.id,{lines:e.lines??[],partial:[]});
  }else if(e.type==='approval'||e.type==='resolved'){
   s.update(e.id,{approval:e.type==='approval'?e:undefined});
  }else{
   if(t)s.update(e.id,{lines:[...t.lines,...t.partial].slice(-100),partial:[],approval:undefined,error:e.error});
   if(e.error){s.error.set(e.error);s.open.set(true);}
   if(!t)s.pending='';
   if(t)setTimeout(()=>void this.call(s,{kind:'state'}),300);
  }
 }
 async call(s:SpaceChat,action:Command){
  if(!this.api){s.error.set('Puente de escritorio no disponible.');return;}
  const epoch=++s.epoch;
  if(action.kind!=='state'){s.waiting.set(true);s.error.set('');}
  try{
   const result=await this.api.action({...action,space:s.space});
   if(epoch!==s.epoch)return;
   s.state.set(result);
   if(result.error){s.error.set(result.error);s.pending='';s.open.set(true);}
   if(['connect','refresh','choose','disconnect'].includes(action.kind)){
    for(const other of this.spaces.values()){
     if(!result.connected){other.focus.set('');other.threads.set(new Map());}
     if(other!==s)void this.call(other,{kind:'state'});
    }
   }
  }catch{s.error.set('No se pudo comunicar con el asistente.');s.pending='';}
  finally{if(epoch===s.epoch)s.waiting.set(false);}
 }
}
type WithoutSpace<T>=T extends unknown?Omit<T,'space'>:never;
export type Command=WithoutSpace<ChatAction>;
