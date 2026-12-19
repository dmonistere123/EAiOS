// @vitest-environment node
import 'fake-indexeddb/auto';
import {afterEach,it,expect,vi} from 'vitest';
import {recordingDrafts} from '../adapters/recordingDrafts';
import {syncRecordingDraft} from '../adapters/recordings';
const draft={id:'00000000-0000-4000-8000-000000000001',owner:'a',title:'Meeting',mimeType:'audio/webm',chunks:0,bytes:0,stopped:false,createdAt:'2026-12-19'};
afterEach(async()=>{vi.unstubAllGlobals();for(const owner of ['a','b'])for(const d of await recordingDrafts.list(owner))await recordingDrafts.remove(d.id);});
it('keeps persisted chunks ordered, splits delayed browser events, scopes recovery by owner and removes the journal',async()=>{await recordingDrafts.create(draft);await recordingDrafts.append(draft.id,new Blob([new Uint8Array(4*1024**2+7)]));expect((await recordingDrafts.list('a'))[0]).toMatchObject({chunks:2,bytes:4*1024**2+7});expect(await recordingDrafts.list('b')).toEqual([]);expect((await recordingDrafts.chunk(draft.id,0)).size).toBe(4*1024**2);expect((await recordingDrafts.chunk(draft.id,1)).size).toBe(7);await recordingDrafts.stopped(draft.id);expect((await recordingDrafts.list('a'))[0].stopped).toBe(true);await recordingDrafts.remove(draft.id);expect(await recordingDrafts.list('a')).toEqual([]);await expect(recordingDrafts.chunk(draft.id,0)).rejects.toThrow('saved');});
it('serializes final save behind an in-flight live upload and includes later chunks',async()=>{
 await recordingDrafts.create(draft);await recordingDrafts.append(draft.id,new Blob(['abc']));
 let serverChunks=0,serverBytes=0,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});const complete=vi.fn();let uploading=false;
 const provider=vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.endsWith('/complete')){const b=JSON.parse(init!.body as string);complete(b);return new Response(JSON.stringify({...draft,state:'saved',chunks:serverChunks,bytes:serverBytes}));}
  if(path.includes('/chunks/')){const seq=Number(path.split('/').pop());if(seq===0){uploading=true;await gate;}expect(seq).toBe(serverChunks);serverChunks++;serverBytes+=(init!.body as Blob).size;return new Response(JSON.stringify({...draft,chunks:serverChunks,bytes:serverBytes}));}
  return new Response(JSON.stringify({...draft,chunks:serverChunks,bytes:serverBytes}));
 });vi.stubGlobal('fetch',provider);
 const first=syncRecordingDraft({...draft,chunks:1,bytes:3});
 for(let i=0;i<30&&!uploading;i++)await new Promise(r=>setTimeout(r,1));expect(uploading).toBe(true);
 await recordingDrafts.append(draft.id,new Blob(['def']));await recordingDrafts.stopped(draft.id);
 const final=syncRecordingDraft({...draft,chunks:2,bytes:6,stopped:true});release();await first;await final;
 expect(serverChunks).toBe(2);expect(complete).toHaveBeenCalledWith({chunks:2,bytes:6});expect(await recordingDrafts.list('a')).toEqual([]);
});
