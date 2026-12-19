import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,rmSync,readdirSync,lstatSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {RecordingStore,RecordingError} from './recordingStore.ts';
import type {Recording,TranscriptSegment} from '../src/domain/recordings.ts';
const script=fileURLToPath(new URL('./recording_transcribe.py',import.meta.url));
const bundledPython=fileURLToPath(new URL('../../sidecar/.venv/bin/python',import.meta.url));
const python=()=>process.env.EAIOS_RECORDINGS_PYTHON||(existsSync(bundledPython)?bundledPython:'python3');
type Result={segments:TranscriptSegment[];duration:number;language:string};
function run(args:string[],timeout:number,signal?:AbortSignal):Promise<string>{return new Promise((resolve,reject)=>{
 const child=spawn(python(),[script,...args],{stdio:['ignore','pipe','ignore'],signal,env:{...process.env,HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1'}});let output='',done=false;
 const timer=setTimeout(()=>child.kill('SIGKILL'),timeout);timer.unref();
 child.stdout.setEncoding('utf8');child.stdout.on('data',(b:string)=>{output+=b;if(output.length>2_000_000)child.kill('SIGKILL');});
 const end=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);if(error)reject(error);else resolve(output);};
 child.on('error',()=>end(new Error('Local transcription is unavailable. Check the Python, Whisper model and ffmpeg setup.')));
 child.on('close',code=>end(code===0?undefined:new Error('Local transcription could not finish. Check the audio format and local Whisper setup.')));
});}
let readiness:{at:number;python:string;ready:boolean}|undefined;
export async function recordingReadiness(){
 if(readiness&&readiness.python===python()&&Date.now()-readiness.at<30000)return readiness.ready;
 let ready=false;try{ready=JSON.parse(await run(['--check'],15000)).ready===true;}catch{/* Report setup state without disclosing local paths. */}
 readiness={at:Date.now(),python:python(),ready};return ready;
}
export async function transcribeRecording(store:RecordingStore,owner:string,row:Recording,signal?:AbortSignal):Promise<Result>{
 const dir=mkdtempSync(join(store.dir,'working-'+process.pid+'-'));
 try{const path=join(dir,'audio');writeFileSync(path,store.audio(owner,row.id),{mode:0o600});return JSON.parse(await run([path],2*60*60*1000,signal));}
 finally{rmSync(dir,{recursive:true,force:true});}
}
const workers=new Map<string,{stop:()=>void;tick:()=>Promise<void>}>();
/** Durable local queue, one decoder per storage root. Failed/interrupted work needs an explicit retry. */
export function startRecordingWorker(root:string,processAudio=transcribeRecording){
 if(workers.has(root))return workers.get(root)!;
 let busy=false,stopped=false;const controller=new AbortController();
 const tick=async()=>{if(busy||stopped)return;busy=true;let store:RecordingStore|undefined;
 try{store=new RecordingStore(root);
  for(const entry of readdirSync(store.dir)){const match=/^working-(\d+)-[A-Za-z0-9]{6}$/.exec(entry);if(!match)continue;const path=join(store.dir,entry),info=lstatSync(path);if(info.isSymbolicLink()||!info.isDirectory())continue;try{process.kill(Number(match[1]),0);}catch{rmSync(path,{recursive:true,force:true});}}
  const claimed=store.claim();if(!claimed)return;const {owner,recording}=claimed;
  try{store.finish(owner,recording.id,await processAudio(store,owner,recording,controller.signal));}
  catch(e){store.finish(owner,recording.id,e instanceof RecordingError?e:new Error(stopped?'Local transcription stopped. Retry when ready.':e instanceof Error?e.message:'Local transcription failed.'));}
 }catch{/* Keep durable queued/failed state for the next owner request; do not crash the dashboard. */}
 finally{store?.close();busy=false;}};
 const timer=setInterval(()=>void tick(),2000);timer.unref();
 const worker={tick,stop:()=>{stopped=true;clearInterval(timer);controller.abort();workers.delete(root);}};workers.set(root,worker);return worker;
}
