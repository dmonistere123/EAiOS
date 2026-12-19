import {useEffect,useRef,useState} from 'react';
import {recordings,recordingDrafts,syncRecordingDraft} from '../adapters';
import type {RecordingDraft} from '../adapters/recordingDrafts';
import {RECORDING_MAX_BYTES,RECORDING_MAX_SECONDS} from '../domain/recordings';
export function useMeetingRecorder(owner:string|undefined,onSaved:()=>void){
 const [state,setState]=useState<'idle'|'starting'|'recording'|'paused'|'saving'>('idle'),[seconds,setSeconds]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState(''),[fallback,setFallback]=useState<Blob|null>(null);
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),mounted=useRef(true),starting=useRef(false),started=useRef(0),elapsed=useRef(0),chunks=useRef<Blob[]>([]),total=useRef(0),wake=useRef<WakeLockSentinel|null>(null);
 const callback=useRef(onSaved);callback.current=onSaved;
 const foreground=()=>document.visibilityState!=='hidden';
 const stop=()=>{const current=recorder.current;if(current&&current.state!=='inactive'){current.stop();stream.current?.getTracks().forEach(t=>t.stop());if(mounted.current)setState('saving');}};
 useEffect(()=>{mounted.current=true;const hidden=()=>{if(document.visibilityState==='hidden'&&recorder.current?.state!=='inactive'){if(mounted.current)setNotice('Recording stopped because this screen left the foreground. Review the saved audio for gaps.');stop();}};
  const before=(e:BeforeUnloadEvent)=>{if(recorder.current?.state==='recording'||recorder.current?.state==='paused'||starting.current){e.preventDefault();e.returnValue='';}};
  document.addEventListener('visibilitychange',hidden);window.addEventListener('beforeunload',before);
  return()=>{mounted.current=false;document.removeEventListener('visibilitychange',hidden);window.removeEventListener('beforeunload',before);stop();stream.current?.getTracks().forEach(t=>t.stop());void wake.current?.release();};
 },[]);
 useEffect(()=>{if(state!=='recording')return;const timer=setInterval(()=>{const current=elapsed.current+(Date.now()-started.current)/1000;setSeconds(current);if(current>=RECORDING_MAX_SECONDS){setNotice('The four-hour recording limit was reached.');stop();}},500);return()=>clearInterval(timer);},[state]);
 const start=async(title:string)=>{
  if(starting.current||recorder.current&&recorder.current.state!=='inactive'||!owner)return;starting.current=true;setState('starting');setError('');setNotice('');setFallback(null);chunks.current=[];total.current=0;elapsed.current=0;setSeconds(0);
  let draft:RecordingDraft|undefined;
  try{
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('This browser needs a secure connection and microphone recording support. You can still upload an audio file.');
   const audio=await navigator.mediaDevices.getUserMedia({audio:true});stream.current=audio;if(!mounted.current||!foreground()){audio.getTracks().forEach(t=>t.stop());if(mounted.current)setState('idle');return;}
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(v=>MediaRecorder.isTypeSupported(v));
   const capture=new MediaRecorder(audio,mime?{mimeType:mime,audioBitsPerSecond:64000}:{audioBitsPerSecond:64000});
   const type=capture.mimeType.split(';')[0]||'audio/webm';
   draft={id:crypto.randomUUID(),owner,title,mimeType:type,chunks:0,bytes:0,stopped:false,createdAt:new Date().toISOString()};
   await recordingDrafts.create(draft);await recordings.create(draft.id,title,type);
   if(!mounted.current||!foreground()){audio.getTracks().forEach(t=>t.stop());if(mounted.current)setState('idle');return;}
   recorder.current=capture;let pending=Promise.resolve(),persistenceFailed=false;const id=draft.id;
   capture.ondataavailable=e=>{if(!e.data.size)return;chunks.current.push(e.data);total.current+=e.data.size;
    pending=pending.then(async()=>{if(persistenceFailed)return;try{await recordingDrafts.append(id,e.data);}catch(err){persistenceFailed=true;if(mounted.current){setError(err instanceof Error?err.message:'Browser storage failed. Save the audio to your device.');setFallback(new Blob(chunks.current,{type}));}stop();}});
    if(total.current>=RECORDING_MAX_BYTES){if(mounted.current)setNotice('The 256 MB recording limit was reached.');stop();}
    void pending.then(async()=>{if(persistenceFailed)return;const current=(await recordingDrafts.list(owner)).find(v=>v.id===id);if(current)await syncRecordingDraft(current);}).catch(()=>{if(mounted.current)setNotice('Audio is saved in this browser. Reconnect and use Resume upload.');});
   };
   capture.onerror=()=>{if(mounted.current)setError('The microphone was interrupted. Review the saved audio before transcribing.');stop();};
   capture.onstop=()=>{audio.getTracks().forEach(t=>t.stop());void wake.current?.release();recorder.current=null;stream.current=null;
    void pending.then(async()=>{
     if(persistenceFailed){if(mounted.current)setFallback(new Blob(chunks.current,{type}));return;}
     await recordingDrafts.stopped(id);const current=(await recordingDrafts.list(owner)).find(v=>v.id===id);if(current)await syncRecordingDraft(current);
     if(mounted.current)setNotice(previous=>previous.includes('foreground')?previous:'Audio saved. Open the recording to create its transcript.');
    }).catch(()=>{if(mounted.current){setNotice('Audio remains in this browser. Use Resume upload when connected.');setFallback(new Blob(chunks.current,{type}));}}).finally(()=>{if(mounted.current){setState('idle');callback.current();}chunks.current=[];});
   };
   audio.getTracks().forEach(t=>t.onended=stop);started.current=Date.now();capture.start(5000);setState('recording');
   try{wake.current=await navigator.wakeLock?.request('screen')??null;}catch{/* Foreground capture still works without a wake lock. */}
  }catch(err){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(mounted.current){setError(err instanceof Error?err.message:'The microphone could not start.');setState('idle');callback.current();}}
  finally{starting.current=false;}
 };
 const pause=()=>{const r=recorder.current;if(r?.state==='recording'){elapsed.current+=(Date.now()-started.current)/1000;r.pause();setState('paused');setSeconds(elapsed.current);}else if(r?.state==='paused'){started.current=Date.now();r.resume();setState('recording');}};
 return {state,seconds,error,notice,fallback,start,stop,pause,active:state!=='idle'};
}
