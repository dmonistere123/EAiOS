import {RECORDING_CHUNK_BYTES,RECORDING_MAX_BYTES} from '../domain/recordings';
export interface RecordingDraft {id:string;owner:string;title:string;mimeType:string;chunks:number;bytes:number;stopped:boolean;createdAt:string}
const database='2ep.recordings.capture.v1';
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open(database,1);request.onupgradeneeded=()=>{const db=request.result;db.createObjectStore('drafts',{keyPath:'id'});db.createObjectStore('chunks',{keyPath:['id','seq']});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(new Error('This browser could not open private recording recovery storage.'));});}
async function transaction<T>(stores:string[],mode:IDBTransactionMode,run:(tx:IDBTransaction,set:(v:T)=>void)=>void):Promise<T>{const db=await open();return new Promise<T>((resolve,reject)=>{const tx=db.transaction(stores,mode);let value:T;tx.oncomplete=()=>{db.close();resolve(value);};tx.onabort=tx.onerror=()=>{db.close();reject(new Error('Audio could not be saved in this browser. Free storage and retry; keep this screen open.'));};try{run(tx,v=>{value=v;});}catch(e){tx.abort();reject(e);}});}
export const recordingDrafts={
 list:(owner:string)=>transaction<RecordingDraft[]>(['drafts'],'readonly',(tx,set)=>{const q=tx.objectStore('drafts').getAll();q.onsuccess=()=>set((q.result as RecordingDraft[]).filter(v=>v.owner===owner));}),
 create:(draft:RecordingDraft)=>transaction<void>(['drafts'],'readwrite',tx=>{tx.objectStore('drafts').add(draft);}),
 append:async(id:string,blob:Blob)=>{
  // Browser timeslices can be delayed; split oversized events before persistence/upload.
  for(let offset=0;offset<blob.size;offset+=RECORDING_CHUNK_BYTES){const part=blob.slice(offset,offset+RECORDING_CHUNK_BYTES);await transaction<void>(['drafts','chunks'],'readwrite',tx=>{const q=tx.objectStore('drafts').get(id);q.onsuccess=()=>{const d=q.result as RecordingDraft|undefined;if(!d||d.bytes+part.size>RECORDING_MAX_BYTES){tx.abort();return;}tx.objectStore('chunks').add({id,seq:d.chunks,blob:part});d.chunks++;d.bytes+=part.size;tx.objectStore('drafts').put(d);};});}
 },
 stopped:(id:string)=>transaction<void>(['drafts'],'readwrite',tx=>{const q=tx.objectStore('drafts').get(id);q.onsuccess=()=>{if(q.result)tx.objectStore('drafts').put({...q.result,stopped:true});};}),
 chunk:(id:string,seq:number)=>transaction<Blob>(['chunks'],'readonly',(tx,set)=>{const q=tx.objectStore('chunks').get([id,seq]);q.onsuccess=()=>{if(!q.result){tx.abort();return;}set(q.result.blob);};}),
 remove:(id:string)=>transaction<void>(['drafts','chunks'],'readwrite',tx=>{tx.objectStore('drafts').delete(id);tx.objectStore('chunks').delete(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]));}),
};
