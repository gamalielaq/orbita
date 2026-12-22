import {dialog,ipcMain,type BrowserWindow} from 'electron';
import {Chat} from '../core/codex/chat.cjs';
import {parseChatAction,type ChatState} from '../shared/chat-api.js';
import {uiOrigin,isWorkspaceUrl} from './window.cjs';

export function registerChat(directory:string,owner:()=>BrowserWindow|null,root:(space:string)=>string|null|undefined, directoryFor:(id:string)=>Promise<string>){
 let generation=0,stopping=false;
 let current:BrowserWindow|null=null;
 const failure:ChatState={connected:false,account:'',version:'',models:[],running:[],history:[],selected:'',error:'No se pudo acceder al asistente.'};
 const chat=new Chat(directory,root,e=>{
  if(!stopping&&current&&current===owner()&&!current.isDestroyed()&&isWorkspaceUrl(current.webContents.getURL()))
   current.webContents.send('assistant:event',e);
 },directoryFor);
 const clear=()=>{generation++;current=null;void chat.abort();};
 ipcMain.handle('assistant:action',async(event,...args):Promise<ChatState>=>{
  const win=owner(), frame=event.senderFrame;
  const a=parseChatAction(args[0]);
  const epoch=generation;
  const valid=()=>!stopping&&epoch===generation&&win===owner()&&win&&!win.isDestroyed()&&event.sender===win.webContents&&
   frame===event.sender.mainFrame&&frame?.origin===uiOrigin&&isWorkspaceUrl(frame.url);
  if(!win||!a||args.length!==1||!valid()||root(a.space)===undefined)return failure;
  if(!current){
   current=win;
   event.sender.once('destroyed',clear);
   event.sender.once('render-process-gone',clear);
   event.sender.on('did-start-navigation',d=>{if(d.isMainFrame&&!d.isSameDocument)clear();});
  }
  try{
   const original=root(a.space);
   let file:string|undefined;
   if(a.kind==='choose'){
    const result=await dialog.showOpenDialog(win,{title:'Elegir codex.exe de confianza',properties:['openFile'],filters:[{name:'Codex',extensions:['exe']}]});
    if(!valid())return failure;
    file=result.filePaths[0];
   }
   if(a.kind==='send'&&a.tools){
    if(!original)return failure;
    const path=await directoryFor(original);
    if(!valid()||root(a.space)!==original)return failure;
    const result=await dialog.showMessageBox(win,{type:'warning',message:'¿Permitir herramientas de lectura durante este turno?',detail:path,buttons:['Cancelar','Permitir'],cancelId:0,defaultId:0});
    if(!valid()||result.response!==1)return {...failure,error:'Solicitud cancelada.'};
   }
   if(root(a.space)!==original)return failure;
   const response=await chat.action(a,file,()=>epoch===generation&&!stopping);
   return valid()?response:failure;
  }catch{return failure;}
 });
 return {chat, shutdown:()=>{stopping=true;return chat.close();}};
}
