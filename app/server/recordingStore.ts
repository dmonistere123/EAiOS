import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {chmodSync,existsSync,lstatSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {RECORDING_CHUNK_BYTES,RECORDING_MAX_BYTES,RECORDING_MAX_SECONDS} from '../src/domain/recordings.ts';
import type {Recording,TranscriptSegment,RecordingReply} from '../src/domain/recordings.ts';
export class RecordingError extends Error {status:number;constructor(status:number,message:string){super(message);this.status=status;}}
export const recordingId=(value:unknown):string=>{if(typeof value!=='string'||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(value))throw new RecordingError(400,'Invalid recording ID.');return value;};
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const now=()=>new Date().toISOString();
const title=(value:unknown)=>{if(typeof value!=='string'||!value.trim()||value.length>180||/[\x00-\x1f]/.test(value))throw new RecordingError(400,'Choose a title up to 180 characters.');return value.trim();};
const mimes=new Set(['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/flac','audio/aac']);
export function recordingMime(value:unknown){if(typeof value!=='string'||!mimes.has(value.split(';')[0].toLowerCase()))throw new RecordingError(415,'Choose a WebM, Ogg, M4A, MP3, WAV, FLAC or AAC audio file.');return value.split(';')[0].toLowerCase();}
function privatePath(path:string,directory:boolean){if(existsSync(path)){const info=lstatSync(path);if(info.isSymbolicLink()||(directory?!info.isDirectory():!info.isFile())||(process.getuid&&info.uid!==process.getuid())||(info.mode&0o077))throw new RecordingError(503,'Recording storage must be private and owned by the service user.');}}
export class RecordingStore {
 db:DatabaseSync; dir:string;
 constructor(root:string){
  this.dir=join(root,'recordings');privatePath(this.dir,true);mkdirSync(this.dir,{recursive:true,mode:0o700});
  const path=join(this.dir,'recordings.sqlite');for(const p of [path,path+'-wal',path+'-shm'])privatePath(p,false);
  this.db=new DatabaseSync(path);chmodSync(path,0o600);
  this.db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
   CREATE TABLE IF NOT EXISTS recordings(owner TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,pid INTEGER,PRIMARY KEY(owner,id));
   CREATE TABLE IF NOT EXISTS chunks(owner TEXT NOT NULL,id TEXT NOT NULL,seq INTEGER NOT NULL,sha TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(owner,id,seq),FOREIGN KEY(owner,id) REFERENCES recordings(owner,id) ON DELETE CASCADE);
   CREATE TABLE IF NOT EXISTS replies(owner TEXT NOT NULL,id TEXT NOT NULL,request_id TEXT NOT NULL,state TEXT NOT NULL,pid INTEGER,body TEXT NOT NULL,PRIMARY KEY(owner,id,request_id),FOREIGN KEY(owner,id) REFERENCES recordings(owner,id) ON DELETE CASCADE);
   CREATE TABLE IF NOT EXISTS originals(owner TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(owner,id),FOREIGN KEY(owner,id) REFERENCES recordings(owner,id) ON DELETE CASCADE);`);
 }
 close(){this.db.close();}
 private tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const v=fn();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 get(owner:string,id:string):Recording{recordingId(id);const row=this.db.prepare('SELECT body FROM recordings WHERE owner=? AND id=?').get(owner,id) as {body:string}|undefined;if(!row)throw new RecordingError(404,'Recording not found.');return JSON.parse(row.body);}
 list(owner:string):Recording[]{return (this.db.prepare('SELECT body FROM recordings WHERE owner=? ORDER BY rowid DESC').all(owner) as {body:string}[]).map(r=>JSON.parse(r.body));}
 private save(owner:string,row:Recording){row.updatedAt=now();row.revision++;this.db.prepare('UPDATE recordings SET body=? WHERE owner=? AND id=?').run(JSON.stringify(row),owner,row.id);return row;}
 create(owner:string,id:string,name:unknown,mime:unknown,consent:unknown){
  recordingId(id);const cleanTitle=title(name),mimeType=recordingMime(mime);if(consent!==true)throw new RecordingError(400,'Confirm you have permission to record or upload this audio.');
  return this.tx(()=>{const old=this.db.prepare('SELECT body FROM recordings WHERE owner=? AND id=?').get(owner,id) as {body:string}|undefined;
   if(old){const r:Recording=JSON.parse(old.body);if(r.title!==cleanTitle||r.mimeType!==mimeType)throw new RecordingError(409,'This recording ID already has different details.');return r;}
   if(this.list(owner).length>=500)throw new RecordingError(429,'Recording library is full. Export and remove older recordings.');
   const row:Recording={id,title:cleanTitle,mimeType,createdAt:now(),updatedAt:now(),state:'uploading',bytes:0,chunks:0,revision:1,transcriptRevision:0,segments:[],duration:0,language:'',error:'',projectId:null,projectSourceId:null,projectRevision:null,summaryRequestId:null,summaryRevision:null};
   this.db.prepare('INSERT INTO recordings(owner,id,body) VALUES(?,?,?)').run(owner,id,JSON.stringify(row));return row;
  });
 }
 chunk(owner:string,id:string,seq:number,bytes:Buffer){return this.tx(()=>{
  const row=this.get(owner,id);if(!Number.isSafeInteger(seq)||seq<0||!bytes.length||bytes.length>RECORDING_CHUNK_BYTES)throw new RecordingError(400,'Invalid audio chunk.');
  const prior=this.db.prepare('SELECT sha FROM chunks WHERE owner=? AND id=? AND seq=?').get(owner,id,seq) as {sha:string}|undefined;
  if(prior){if(prior.sha!==hash(bytes))throw new RecordingError(409,'Audio chunk differs from the saved copy.');return row;}
  if(row.state!=='uploading'||seq!==row.chunks)throw new RecordingError(409,'Resume from the next saved audio chunk.');
  const usage=this.db.prepare('SELECT COALESCE(SUM(length(bytes)),0) AS bytes FROM chunks').get() as {bytes:number};
  if(row.bytes+bytes.length>RECORDING_MAX_BYTES||usage.bytes+bytes.length>2*1024**3)throw new RecordingError(413,'Audio storage limit reached. Export and remove older audio.');
  this.db.prepare('INSERT INTO chunks VALUES(?,?,?,?,?)').run(owner,id,seq,hash(bytes),bytes);row.bytes+=bytes.length;row.chunks++;return this.save(owner,row);
 });}
 complete(owner:string,id:string,chunks:unknown,bytes:unknown){return this.tx(()=>{const r=this.get(owner,id);if(chunks!==r.chunks||bytes!==r.bytes||!r.bytes)throw new RecordingError(409,'Some audio is missing. Resume the upload before finishing.');if(r.state==='uploading'){r.state='saved';this.save(owner,r);}return r;});}
 edit(owner:string,id:string,revision:unknown,patch:{title?:unknown;segments?:unknown}){return this.tx(()=>{
  const r=this.get(owner,id);if(revision!==r.revision)throw new RecordingError(409,'This recording changed. Reload before editing.');
  if(patch.title!==undefined)r.title=title(patch.title);
  if(patch.segments!==undefined){if(r.state!=='ready')throw new RecordingError(409,'Wait for transcription to finish.');r.segments=validateSegments(patch.segments,r.duration);r.transcriptRevision++;}
  return this.save(owner,r);
 });}
 queue(owner:string,id:string){return this.tx(()=>{const r=this.get(owner,id);if(['queued','transcribing','ready'].includes(r.state))return r;if(!['saved','failed'].includes(r.state))throw new RecordingError(409,'Finish uploading first.');r.state='queued';r.error='';return this.save(owner,r);});}
 claim():{owner:string;recording:Recording}|null{return this.tx(()=>{
  const rows=this.db.prepare('SELECT owner,id,body,pid FROM recordings').all() as {owner:string;id:string;body:string;pid:number|null}[];
  for(const row of rows){const r:Recording=JSON.parse(row.body);if(r.state!=='transcribing')continue;
   try{if(row.pid)process.kill(row.pid,0);else throw Error();return null;}catch{r.state='failed';r.error='Local transcription was interrupted. Your audio is safe; retry when ready.';this.save(row.owner,r);}
  }
  const row=rows.find(v=>(JSON.parse(v.body) as Recording).state==='queued');if(!row)return null;
  const r:Recording=JSON.parse(row.body);r.state='transcribing';this.db.prepare('UPDATE recordings SET pid=? WHERE owner=? AND id=?').run(process.pid,row.owner,row.id);return {owner:row.owner,recording:this.save(row.owner,r)};
 });}
 finish(owner:string,id:string,result:{segments:TranscriptSegment[];duration:number;language:string}|Error){return this.tx(()=>{
  const r=this.get(owner,id);if(r.state!=='transcribing')return r;
  if(result instanceof Error){r.state='failed';r.error=result.message.slice(0,500);}else{
   if(!Number.isFinite(result.duration)||result.duration<=0||result.duration>RECORDING_MAX_SECONDS)throw new RecordingError(400,'Audio must be no longer than four hours.');
   r.segments=validateSegments(result.segments,result.duration);r.duration=result.duration;r.language=String(result.language).slice(0,30);r.transcriptRevision++;r.state='ready';r.error='';
   this.db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?,?)').run(owner,id,JSON.stringify(result));
  }
  this.db.prepare('UPDATE recordings SET pid=NULL WHERE owner=? AND id=?').run(owner,id);return this.save(owner,r);
 });}
 original(owner:string,id:string){this.get(owner,id);const r=this.db.prepare('SELECT body FROM originals WHERE owner=? AND id=?').get(owner,id) as {body:string}|undefined;if(!r)throw new RecordingError(404,'Original transcript is not available.');return JSON.parse(r.body) as {segments:TranscriptSegment[];duration:number;language:string};}
 audio(owner:string,id:string,start=0,end?:number):Buffer{
  const r=this.get(owner,id);const last=end??r.bytes-1;if(start<0||last<start||last>=r.bytes)throw new RecordingError(416,'Invalid audio range.');
  // Iterate, rather than materialize every BLOB for a small playback range.
  const chunks:Buffer[]=[];let offset=0;
  for(const c of this.db.prepare('SELECT bytes FROM chunks WHERE owner=? AND id=? ORDER BY seq').iterate(owner,id)){const b=Buffer.from(c.bytes as Uint8Array),next=offset+b.length;if(next>start&&offset<=last)chunks.push(b.subarray(Math.max(0,start-offset),Math.min(b.length,last-offset+1)));offset=next;if(offset>last)break;}
  return Buffer.concat(chunks);
 }
 link(owner:string,id:string,projectId:string,sourceId:string,revision:number){return this.tx(()=>{const r=this.get(owner,id);if(revision!==r.transcriptRevision)throw new RecordingError(409,'Transcript changed. Attach the current version again.');r.projectId=projectId;r.projectSourceId=sourceId;r.projectRevision=revision;return this.save(owner,r);});}

 replies(owner:string,id:string):RecordingReply[]{this.get(owner,id);return (this.db.prepare('SELECT body FROM replies WHERE owner=? AND id=? ORDER BY rowid').all(owner,id) as {body:string}[]).map(row=>{const {snapshot:_s,fingerprint:_f,...reply}=JSON.parse(row.body);return reply;});}
 acceptReply(owner:string,id:string,requestId:string,kind:unknown,text:unknown,revision:unknown,model:string){return this.tx(()=>{
  recordingId(requestId);const r=this.get(owner,id);
  if(kind!=='summary'&&kind!=='question'||typeof text!=='string'||text.length>8000||kind==='question'&&!text.trim())throw new RecordingError(400,'Enter a question up to 8,000 characters.');
  const fingerprint=hash(Buffer.from(JSON.stringify({kind,text,revision,model})));
  const old=this.db.prepare('SELECT body FROM replies WHERE owner=? AND id=? AND request_id=?').get(owner,id,requestId) as {body:string}|undefined;
  if(old){if(JSON.parse(old.body).fingerprint!==fingerprint)throw new RecordingError(409,'This request ID already has different content.');return this.replies(owner,id).find(v=>v.id===requestId)!;}
  if(r.state!=='ready'||revision!==r.transcriptRevision)throw new RecordingError(409,'Reload the current transcript before requesting analysis.');
  const history=this.replies(owner,id);if(history.some(v=>['queued','sending'].includes(v.state)))throw new RecordingError(409,'Wait for the current answer before asking another question.');
  if(history.length>=100)throw new RecordingError(429,'This recording has reached its conversation limit. Export the history before starting another recording.');
  const usage=this.db.prepare("SELECT COALESCE(SUM(length(CAST(body AS BLOB))),0) AS bytes,SUM(CASE WHEN state IN ('queued','sending') THEN 1 ELSE 0 END) AS active FROM replies").get() as {bytes:number;active:number};
  if(usage.active>=16)throw new RecordingError(429,'Meeting analysis is busy. Wait for an accepted request to finish.');
  const reply:RecordingReply={id:requestId,kind,text:kind==='summary'?'Summarize this meeting, decisions, and proposed action items.':text.trim(),response:'',state:'queued',error:'',transcriptRevision:r.transcriptRevision,createdAt:now(),model};
  // Entire reviewed transcript, never a silently truncated excerpt. The model receives no tools.
  const snapshot={title:r.title,segments:r.segments,history:history.filter(v=>v.state==='completed'&&v.transcriptRevision===r.transcriptRevision).slice(-10).map(v=>({question:v.text,answer:v.response}))};
  if(JSON.stringify(snapshot).length>1_000_000)throw new RecordingError(413,'This transcript is too large for meeting analysis. Export it for a separate review.');
  const stored=JSON.stringify({...reply,fingerprint,snapshot});
  if(usage.bytes+Buffer.byteLength(stored)+300000>128*1024**2)throw new RecordingError(429,'Meeting analysis storage is full. Export and remove older recordings first.');
  this.db.prepare('INSERT INTO replies VALUES(?,?,?,?,?,?)').run(owner,id,requestId,'queued',null,stored);
  if(kind==='summary'){r.summaryRequestId=requestId;r.summaryRevision=r.transcriptRevision;this.save(owner,r);}return reply;
 });}
 claimReply():{owner:string;recordingId:string;reply:RecordingReply;snapshot:{title:string;segments:TranscriptSegment[];history:{question:string;answer:string}[]}}|null{return this.tx(()=>{
  const rows=this.db.prepare("SELECT owner,id,request_id,state,pid,body FROM replies WHERE state IN ('queued','sending') ORDER BY rowid").all() as {owner:string;id:string;request_id:string;state:string;pid:number|null;body:string}[];
  for(const row of rows.filter(v=>v.state==='sending')){
   try{if(row.pid)process.kill(row.pid,0);else throw Error();return null;}catch{this.setReply(row.owner,row.id,row.request_id,'uncertain','','The AI connection was interrupted. It may have been processed; nothing was resent automatically.');}
  }
  const row=rows.find(v=>v.state==='queued');if(!row)return null;const data=JSON.parse(row.body);
  this.setReply(row.owner,row.id,row.request_id,'sending','','');this.db.prepare('UPDATE replies SET pid=? WHERE owner=? AND id=? AND request_id=?').run(process.pid,row.owner,row.id,row.request_id);
  return {owner:row.owner,recordingId:row.id,reply:data,snapshot:data.snapshot};
 });}
 private setReply(owner:string,id:string,requestId:string,state:RecordingReply['state'],response:string,error:string){
  const row=this.db.prepare('SELECT body FROM replies WHERE owner=? AND id=? AND request_id=?').get(owner,id,requestId) as {body:string}|undefined;if(!row)return;
  const data=JSON.parse(row.body);if(!['queued','sending'].includes(state))delete data.snapshot;this.db.prepare('UPDATE replies SET state=?,body=? WHERE owner=? AND id=? AND request_id=?').run(state,JSON.stringify({...data,state,response,error}),owner,id,requestId);
 }
 finishReply(owner:string,id:string,requestId:string,state:RecordingReply['state'],response:string,error=''){this.tx(()=>this.setReply(owner,id,requestId,state,response.slice(0,40000),error.slice(0,500)));}
 remove(owner:string,id:string){return this.tx(()=>{const r=this.get(owner,id);if(r.state==='transcribing'||this.replies(owner,id).some(v=>['queued','sending'].includes(v.state)))throw new RecordingError(409,'Wait for transcription or AI analysis to finish before deleting.');this.db.prepare('DELETE FROM recordings WHERE owner=? AND id=?').run(owner,id);return r;});}
}
export function validateSegments(value:unknown,duration:number):TranscriptSegment[]{
 if(!Array.isArray(value)||value.length>20000||JSON.stringify(value).length>1_000_000)throw new RecordingError(400,'Transcript is too large.');
 let last=0;return value.map(s=>{if(!s||typeof s!=='object'||typeof s.text!=='string'||s.text.length>10000||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<last||s.end<s.start||s.end>duration+1)throw new RecordingError(400,'Invalid timestamped transcript.');last=s.start;return {start:s.start,end:s.end,text:s.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').trim()};});
}
