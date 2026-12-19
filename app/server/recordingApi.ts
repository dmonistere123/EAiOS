import type {IncomingMessage,ServerResponse} from 'node:http';
import type {ApiContext} from './httpApi.ts';
import {RecordingStore,RecordingError,recordingId} from './recordingStore.ts';
import {recordingOwner,recordingPolicy} from './recordingAccess.ts';
import type {RecordingPolicy} from './recordingAccess.ts';
import {recordingReadiness,startRecordingWorker} from './recordingWorker.ts';
import {recordingAIReady,recordingTextModel,startRecordingAI} from './recordingAI.ts';
import {RECORDING_CHUNK_BYTES,transcriptText} from '../src/domain/recordings.ts';
import {moduleConfig} from './modules.ts';
import {ProjectStore} from './projectStore.ts';
const base='/api/recordings';
async function read(req:IncomingMessage,limit:number){let length=0;const chunks:Buffer[]=[];for await(const c of req){const b=Buffer.from(c);length+=b.length;if(length>limit)throw new RecordingError(413,'Request is too large.');chunks.push(b);}return Buffer.concat(chunks);}
async function body(req:IncomingMessage){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw new RecordingError(415,'Expected JSON.');try{const v=JSON.parse((await read(req,1_100_000)).toString());if(!v||Array.isArray(v)||typeof v!=='object')throw Error();return v as Record<string,unknown>;}catch(e){if(e instanceof RecordingError)throw e;throw new RecordingError(400,'Invalid recording request.');}}
export async function handleRecordingApi(req:IncomingMessage,res:ServerResponse,ctx:ApiContext,policyOverride?:RecordingPolicy){
 const url=new URL(req.url??'/','http://localhost');if(url.pathname!==base&&!url.pathname.startsWith(base+'/'))return false;
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 const send=(status:number,value:unknown)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value));};let store:RecordingStore|undefined;let audioSize:number|undefined;
 try{
  const policy=policyOverride??recordingPolicy(ctx.dataRoot??ctx.eaiosRoot);if(!policy)throw new RecordingError(503,'Recordings is installed. Private HTTPS access and the executive owner login must be configured on this box before recording or uploading audio.');
  const owner=recordingOwner(req,policy),root=ctx.dataRoot??ctx.eaiosRoot,method=req.method??'GET';
  store=new RecordingStore(root);
  const parts=url.pathname.slice(base.length).split('/').filter(Boolean),id=parts[0],action=parts[1];
  if(id==='session'&&method==='GET'){
   const ready=await recordingReadiness();send(200,{owner,transcription:'local',ready,setupMessage:ready?'Local transcription is ready.':'Local transcription needs the Whisper Python package, cached base model and ffmpeg.',assistantReady:recordingAIReady(ctx),assistantModel:recordingTextModel(),assistantProvider:'OpenRouter'});return true;
  }
  if(id==='projects'&&method==='GET'){
   if(!moduleConfig(root).enabled.includes('projects')){send(200,[]);return true;}const projects=new ProjectStore(root);try{send(200,projects.list().filter(p=>!('status' in p&&p.status==='closed')).map(p=>({id:p.id,title:p.title})));}finally{projects.close();}return true;
  }
  if(!id){
   if(method==='GET')send(200,store.list(owner).map(({segments:_s,...r})=>({...r,segments:[]})));
   else if(method==='POST'){const b=await body(req);send(201,store.create(owner,String(b.id??''),b.title,b.mimeType,b.consent));}
   else throw new RecordingError(405,'Method not supported.');return true;
  }
  recordingId(id);const row=store.get(owner,id);audioSize=row.bytes;
  if(parts.length>2&&!(action==='chunks'&&parts.length===3))throw new RecordingError(404,'Recording endpoint not found.');
  if(!action&&method==='GET')send(200,row);
  else if(action==='chunks'&&parts.length===3&&method==='PUT'){
   if(!/^\d{1,6}$/.test(parts[2]))throw new RecordingError(400,'Invalid audio chunk.');send(200,store.chunk(owner,id,Number(parts[2]),await read(req,RECORDING_CHUNK_BYTES)));
  }else if(action==='complete'&&method==='POST'){const b=await body(req);send(200,store.complete(owner,id,b.chunks,b.bytes));}
  else if(action==='transcribe'&&method==='POST'){
   await body(req);if(!await recordingReadiness())throw new RecordingError(503,'Local transcription is not ready. Your saved audio is safe.');send(202,store.queue(owner,id));startRecordingWorker(root);
  }else if(!action&&method==='PATCH'){const b=await body(req);send(200,store.edit(owner,id,b.revision,b));}
  else if(!action&&method==='DELETE'){
   await body(req);store.remove(owner,id);send(200,{ok:true});
  }else if(action==='audio'&&(method==='GET'||method==='HEAD')){
   if(!row.bytes)throw new RecordingError(404,'Audio is not available.');let start=0,end=row.bytes-1;const range=req.headers.range;
   if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2]))throw new RecordingError(416,'Invalid audio range.');if(!m[1])start=Math.max(0,row.bytes-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}if(!Number.isSafeInteger(start)||start>end||end>=row.bytes||end<0)throw new RecordingError(416,'Invalid audio range.');res.setHeader('Content-Range',`bytes ${start}-${end}/${row.bytes}`);}
   res.statusCode=range?206:200;res.setHeader('Content-Type',row.mimeType);res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Length',end-start+1);
   const ext=({'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a','audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/flac':'flac','audio/aac':'aac'} as Record<string,string>)[row.mimeType];
   res.setHeader('Content-Disposition',`${url.searchParams.has('download')?'attachment':'inline'}; filename="recording.${ext}"`);res.end(method==='HEAD'?undefined:store.audio(owner,id,start,end));
  }else if(action==='transcript'&&method==='GET'){
   const original=url.searchParams.get('original')==='1',segments=original?store.original(owner,id).segments:row.segments;
   res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Content-Disposition',`attachment; filename="${original?'original':'reviewed'}-transcript.txt"`);res.end('# '+row.title+'\n\n'+transcriptText(segments));
  }else if(action==='project'&&method==='POST'){
   const b=await body(req);if(!moduleConfig(root).enabled.includes('projects'))throw new RecordingError(403,'Projects is not enabled on this box.');
   if(row.state!=='ready'||b.revision!==row.transcriptRevision)throw new RecordingError(409,'Review the current transcript before attaching it.');
   const projectId=recordingId(b.projectId),projects=new ProjectStore(root);
   try{const p=projects.get(projectId);if(!p||p.archivedAt||('status' in p&&p.status==='closed'))throw new RecordingError(404,'Active project not found.');
    const text='# '+row.title+'\n\nReviewed transcript revision '+row.transcriptRevision+'\n\n'+transcriptText(row.segments),bytes=Buffer.from(text);
    const sourceId=projects.addExtractedText(projectId,`Meeting ${row.id.slice(0,8)} - transcript v${row.transcriptRevision}.txt`,text,bytes);send(200,store.link(owner,id,projectId,sourceId,row.transcriptRevision));
   }finally{projects.close();}
  }else if(action==='replies'&&method==='GET'){send(200,store.replies(owner,id));}
  else if(action==='replies'&&method==='POST'){
   const b=await body(req);if(b.consent!==true)throw new RecordingError(400,'Confirm sharing this transcript with your configured AI service.');
   if(!recordingAIReady(ctx))throw new RecordingError(503,'Configure the existing OpenRouter connection before requesting transcript analysis.');
   send(202,store.acceptReply(owner,id,recordingId(b.id),b.kind,b.text,b.transcriptRevision,recordingTextModel()));startRecordingAI(ctx);
  }else throw new RecordingError(404,'Recording endpoint not found.');
 }catch(e){if(!res.headersSent&&!res.destroyed){if(e instanceof RecordingError&&e.status===416&&audioSize!==undefined)res.setHeader('Content-Range','bytes */'+audioSize);send(e instanceof RecordingError?e.status:503,{error:e instanceof RecordingError?e.message:'Recording storage is temporarily unavailable.'});}}
 finally{store?.close();}
 return true;
}
