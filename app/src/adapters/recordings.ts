import type {Recording,RecordingReply,RecordingSession,TranscriptSegment} from '../domain/recordings';
import {recordingDrafts} from './recordingDrafts';
import type {RecordingDraft} from './recordingDrafts';
const base='/api/recordings';
export interface MeetingSession extends RecordingSession {assistantReady:boolean;assistantModel:string;assistantProvider:string}
async function call<T>(path:string,method='GET',body?:unknown):Promise<T>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);try{
 const r=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const value=await r.json().catch(()=>({error:'Recordings is unavailable.'}));if(!r.ok)throw new Error(value.error??'Recordings is unavailable.');return value;
 }finally{clearTimeout(timer);}}
export const liveRecordings={
 session:()=>call<MeetingSession>('/session'),list:()=>call<Recording[]>(''),get:(id:string)=>call<Recording>('/'+id),
 create:(id:string,title:string,mimeType:string)=>call<Recording>('','POST',{id,title,mimeType,consent:true}),
 chunk:async(id:string,seq:number,blob:Blob)=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);try{const r=await fetch(`${base}/${id}/chunks/${seq}`,{method:'PUT',body:blob,credentials:'same-origin',signal:controller.signal});const value=await r.json();if(!r.ok)throw new Error(value.error??'Audio chunk was not saved.');return value as Recording;}finally{clearTimeout(timer);}},
 complete:(id:string,chunks:number,bytes:number)=>call<Recording>('/'+id+'/complete','POST',{chunks,bytes}),
 transcribe:(id:string)=>call<Recording>('/'+id+'/transcribe','POST',{}),
 edit:(id:string,revision:number,patch:{title?:string;segments?:TranscriptSegment[]})=>call<Recording>('/'+id,'PATCH',{revision,...patch}),
 remove:(id:string)=>call<{ok:boolean}>('/'+id,'DELETE',{}),
 projects:()=>call<{id:string;title:string}[]>('/projects'),
 link:(id:string,projectId:string,revision:number)=>call<Recording>('/'+id+'/project','POST',{projectId,revision}),
 replies:(id:string)=>call<RecordingReply[]>('/'+id+'/replies'),
 ask:(id:string,requestId:string,kind:'summary'|'question',text:string,transcriptRevision:number)=>call<RecordingReply>('/'+id+'/replies','POST',{id:requestId,kind,text,transcriptRevision,consent:true}),
 audioUrl:(id:string,download=false)=>`${base}/${id}/audio${download?'?download=1':''}`,
 transcriptUrl:(id:string,original=false)=>`${base}/${id}/transcript${original?'?original=1':''}`,
};
const inFlight=new Map<string,Promise<Recording>>();
/** Retry uses the exact recording/chunk IDs; acknowledgements are read before resuming. */
export function syncRecordingDraft(draft:RecordingDraft){
 const previous=inFlight.get(draft.id);
 const promise=(async()=>{
  if(previous)await previous.catch(()=>{});
  const latest=(await recordingDrafts.list(draft.owner)).find(v=>v.id===draft.id);
  if(!latest)return liveRecordings.get(draft.id);
  let row=await liveRecordings.create(latest.id,latest.title,latest.mimeType);
  for(let seq=row.chunks;seq<latest.chunks;seq++)row=await liveRecordings.chunk(latest.id,seq,await recordingDrafts.chunk(latest.id,seq));
  if(latest.stopped){row=await liveRecordings.complete(latest.id,latest.chunks,latest.bytes);await recordingDrafts.remove(latest.id);}return row;
 })().finally(()=>{if(inFlight.get(draft.id)===promise)inFlight.delete(draft.id);});inFlight.set(draft.id,promise);return promise;
}
