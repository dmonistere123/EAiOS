import {MAX_UPLOAD_BYTES} from '../domain/uploadLimits';
export type ProjectStatus = 'open'|'paused'|'closed'|'archived';
export interface Project {status?:ProjectStatus;id:string;title:string;purpose:string;createdAt:string;archivedAt:string|null;taskId:string|null}
async function call<T>(path:string,body?:unknown):Promise<T>{const r=await fetch('/api/projects'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const data=await r.json().catch(()=>({error:'Projects is unavailable.'}));if(!r.ok)throw new Error(data.error??'Projects is unavailable.');return data;}
export interface ProjectSource {id:string;name:string;createdAt:string}
export interface ProjectMatch {sourceId:string;name:string;chunkNo:number;content:string}
export const projects={deleteSource:(id:string,source:string)=>call<{ok:boolean}>('/'+id+'/sources/'+source+'/delete',{}),sources:(id:string)=>call<ProjectSource[]>('/'+id+'/sources'),search:(id:string,q:string)=>call<ProjectMatch[]>('/'+id+'/search?'+new URLSearchParams({q})),upload:async(id:string,file:File)=>{if(file.size>MAX_UPLOAD_BYTES||!file.size)throw new Error('Choose a nonempty file up to 20 MB.');const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.onerror=()=>reject(new Error('Could not read file.'));reader.readAsDataURL(file);});return call<{id:string}>('/'+id+'/sources',{name:file.name,content});},fileUrl:(id:string,source:string)=>'/api/projects/'+id+'/sources/'+source+'/file',list:(archived=false)=>call<Project[]>(archived?'?archived=1':''),create:(title:string,purpose:string,taskId?:string)=>call<{id:string;created:boolean}>('',{title,purpose,...(taskId?{taskId}:{})})};

import {AssistantRequestClient} from './live/AssistantRequestClient';
import type {AssistantAttachment,HermesAdapter} from './interfaces';
export interface ProjectContact {id:string;name:string;company:string;title:string}
export const projectDetails={
 polishNotes:(id:string,notes:string)=>call<{notes:string}>('/'+id+'/polish-notes',{notes}),
 status:(id:string,status:ProjectStatus)=>call('/'+id+'/status',{status}),
 archive:(id:string,archived:boolean)=>call('/'+id+'/'+(archived?'archive':'restore'),{}),
 update:(id:string,title:string,purpose:string)=>call('/'+id,{title,purpose}),
 artifacts:(id:string)=>call<ProjectSource[]>('/'+id+'/artifacts'),
 saveResponse:(id:string,requestId:string)=>call('/'+id+'/artifacts',{requestId}),
 contacts:(id:string)=>call<ProjectContact[]>('/'+id+'/contacts'),
 findContacts:(q:string)=>call<ProjectContact[]>('/contact-search?'+new URLSearchParams({q})),
 linkContact:(id:string,contactId:string,remove=false)=>call('/'+id+'/contacts',{contactId,remove}),
};
export function projectChat(id:string,blockId?:string):Pick<HermesAdapter,'cachedAssistantRequests'|'listAssistantRequests'|'createAssistantRequest'|'cancelAssistantRequest'>{
 const client=new AssistantRequestClient('/api/projects/'+id+(blockId?'/blocks/'+blockId:'')+'/requests','eaios.project.'+id+(blockId?'.block.'+blockId:'')+'.receipts');
 return {cachedAssistantRequests:()=>client.cached(),listAssistantRequests:()=>client.list(),createAssistantRequest:(text,attachments,conversation)=>client.create(text,attachments,conversation),cancelAssistantRequest:key=>client.cancel(key)};
}
export async function attachProjectFiles(id:string,files:File[]):Promise<AssistantAttachment[]>{
 if(files.length>10)throw new Error('Choose up to ten documents.');
 const result:AssistantAttachment[]=[];
 for(const file of files){const source=await projects.upload(id,file);result.push({name:file.name,mimeType:'application/x-project-source',encoding:'text',content:source.id});}
 return result;
}
