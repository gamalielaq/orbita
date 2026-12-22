export interface ChatThread { id:string; title:string; cwd:string }
export interface ChatModel {id:string;model:string;name:string;description:string;isDefault:boolean}
export interface ChatState {
 connected:boolean; version:string; account:string; models:ChatModel[]; selected:string;
 history:ChatThread[]; running:string[]; error?:string;
}
export type ChatAction = {space:string} & (
 | {kind:'state'|'connect'|'choose'|'refresh'|'disconnect'}
 | {kind:'select';model:string}
 | {kind:'read'|'cancel';id:string}
 | {kind:'send';text:string;model:string;id?:string;tools?:boolean}
 | {kind:'decide';id:string;request:string;allow:boolean});
export interface ChatLine {role:'user'|'assistant'|'tool';text:string}
export interface ChatEvent {
 space:string; id:string; type:'start'|'lines'|'done'|'approval'|'resolved';
 lines?:ChatLine[]; request?:string; detail?:string; error?:string;
}
export interface ChatApi {
 action(command:ChatAction):Promise<ChatState>;
 subscribe(listener:(event:ChatEvent)=>void):()=>void;
}
export function parseChatAction(raw:unknown):ChatAction|null {
 if(!raw || typeof raw!=='object'|| Array.isArray(raw)) return null;
 const v=raw as Record<string,unknown>;
 const key=(s:unknown)=>typeof s==='string' && /^[a-zA-Z0-9._:-]{1,256}$/.test(s);
 if (!key(v['space'])) return null;
 const only=(...keys:string[])=>Object.keys(v).every(k=>['kind','space',...keys].includes(k));
 switch(v['kind']){
 case 'state':case 'connect':case 'choose':case 'refresh':case 'disconnect':if(!only())return null;break;
 case 'select':if(!key(v['model'])||!only('model'))return null;break;
 case 'read':case 'cancel':if(!key(v['id'])||!only('id'))return null;break;
 case 'send':if(!only('id','text','model','tools')||!key(v['model'])||(v['id']!==undefined&&!key(v['id']))||
  (v['tools']!==undefined&&typeof v['tools']!=='boolean')||typeof v['text']!=='string'||!v['text'].trim()||v['text'].length>8000)return null;break;
 case 'decide':if(!only('id','request','allow')||!key(v['id'])||!key(v['request'])||typeof v['allow']!=='boolean')return null;break;
 default:return null;
 }
 return raw as ChatAction;
}
