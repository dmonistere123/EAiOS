// @vitest-environment node
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {createServer,request as httpRequest} from 'node:http';
import type {Server,IncomingMessage} from 'node:http';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {handleRecordingApi} from '../../server/recordingApi.ts';
import {recordingOwner} from '../../server/recordingAccess.ts';
import {RecordingStore} from '../../server/recordingStore.ts';
import {ProjectStore} from '../../server/projectStore.ts';
vi.mock('../../server/recordingWorker.ts',()=>({recordingReadiness:async()=>true,startRecordingWorker:vi.fn()}));
vi.mock('../../server/recordingAI.ts',()=>({recordingAIReady:()=>true,recordingTextModel:()=> 'fixture/model',startRecordingAI:vi.fn()}));
const policy={origin:'https://recordings.example.ts.net',login:'owner@example.com'},owner=createHash('sha256').update(policy.login).digest('hex');
let root:string,server:Server,base:string;
async function request(path='',method='GET',data?:unknown,headers:Record<string,string>={}){
 const bytes=data===undefined?undefined:data instanceof Uint8Array?data:Buffer.from(JSON.stringify(data));
 return new Promise<Response>((resolve,reject)=>{const req=httpRequest(base+'/api/recordings'+path,{method,headers:{host:'recordings.example.ts.net','tailscale-user-login':policy.login,...(method==='GET'||method==='HEAD'?{}:{origin:policy.origin,'content-type':'application/json'}),...(bytes?{'content-length':bytes.length}:{}),...headers}},res=>{const chunks:Buffer[]=[];res.on('data',c=>chunks.push(Buffer.from(c)));res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:Object.fromEntries(Object.entries(res.headers).filter((v):v is [string,string]=>typeof v[1]==='string'))})));});req.on('error',reject);req.end(bytes);});
}
async function create(){const id=randomUUID();expect((await request('','POST',{id,title:'Review','mimeType':'audio/webm',consent:true})).status).toBe(201);return id;}
async function ready(){const id=await create();const store=new RecordingStore(root);try{store.chunk(owner,id,0,Buffer.from('abcdefghij'));store.complete(owner,id,1,10);store.queue(owner,id);store.claim();store.finish(owner,id,{segments:[{start:1,end:3,text:'Decide Friday.'}],duration:8,language:'en'});}finally{store.close();}return id;}
beforeEach(async()=>{root=mkdtempSync(join(tmpdir(),'2ep-rec-api-'));server=createServer((req,res)=>void handleRecordingApi(req,res,{eaiosRoot:root,dataRoot:root,hermesHome:join(root,'empty-hermes')},policy).catch(()=>{res.statusCode=500;res.end();}));await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const a=server.address();base='http://127.0.0.1:'+(typeof a==='object'&&a?a.port:0);});
afterEach(async()=>{await new Promise<void>(r=>server.close(()=>r()));rmSync(root,{recursive:true,force:true});});
it('requires exact private host, authenticated owner, same origin and non-cross-site reads',async()=>{
 for(const headers of ([{'tailscale-user-login':'other@example.com'},{host:'localhost'},{origin:'https://evil.example'},{'sec-fetch-site':'cross-site'}] as Record<string,string>[]))expect((await request('','GET',undefined,headers)).status).toBeGreaterThanOrEqual(401);
 expect((await request('/session')).status).toBe(200);
 expect((await request('','POST',{id:randomUUID(),title:'X',mimeType:'audio/webm',consent:true},{origin:''})).status).toBe(403);
 const req={socket:{remoteAddress:'192.0.2.1',localAddress:'127.0.0.1'},headers:{host:'recordings.example.ts.net'},headersDistinct:{'tailscale-user-login':[policy.login]}} as unknown as IncomingMessage;
 expect(()=>recordingOwner(req,policy)).toThrow('signed-in');Object.defineProperty(req.socket,'remoteAddress',{value:'127.0.0.1'});req.headersDistinct['tailscale-user-login']=[policy.login,policy.login];expect(()=>recordingOwner(req,policy)).toThrow('signed-in');
});
it('preserves acknowledged chunks and enforces completion counts',async()=>{const id=await create();expect((await request('/'+id+'/chunks/0','PUT',Buffer.from('abc'),{'content-type':'application/octet-stream'})).status).toBe(200);expect((await request('/'+id+'/complete','POST',{chunks:2,bytes:6})).status).toBe(409);expect((await request('/'+id+'/chunks/0','PUT',Buffer.from('abc'))).status).toBe(200);expect((await request('/'+id+'/complete','POST',{chunks:1,bytes:3})).status).toBe(200);expect((await request('/'+id+'/audio')).headers.get('x-content-type-options')).toBe('nosniff');});
it('supports browser playback ranges, suffix ranges, HEAD and bounded invalid ranges',async()=>{const id=await ready();const r=await request('/'+id+'/audio','GET',undefined,{range:'bytes=2-5'});expect(r.status).toBe(206);expect(r.headers.get('content-range')).toBe('bytes 2-5/10');expect(await r.text()).toBe('cdef');expect(await (await request('/'+id+'/audio','GET',undefined,{range:'bytes=-3'})).text()).toBe('hij');const head=await request('/'+id+'/audio','HEAD');expect(head.headers.get('content-length')).toBe('10');expect(await head.text()).toBe('');for(const range of ['bytes=20-','bytes=0-1,4-5','bytes=-0']){const bad=await request('/'+id+'/audio','GET',undefined,{range});expect(bad.status).toBe(416);expect(bad.headers.get('content-range')).toBe('bytes */10');}});
it('cannot retrieve a recording belonging to a different stored owner even through file routes',async()=>{const id=randomUUID(),s=new RecordingStore(root);s.create('someone-else',id,'Private','audio/webm',true);s.chunk('someone-else',id,0,Buffer.from('private'));s.close();for(const suffix of ['', '/audio','/transcript','/replies'])expect((await request('/'+id+suffix)).status).toBe(404);expect(await (await request()).json()).toEqual([]);});
it('keeps the original and reviewed transcript downloads distinct after corrections',async()=>{const id=await ready(),r=await (await request('/'+id)).json();expect((await request('/'+id,'PATCH',{revision:r.revision,segments:[{start:1,end:3,text:'Decide Monday.'}]})).status).toBe(200);expect(await (await request('/'+id+'/transcript')).text()).toContain('Monday');expect(await (await request('/'+id+'/transcript?original=1')).text()).toContain('Friday');expect((await request('/'+id,'PATCH',{revision:r.revision,title:'Old'})).status).toBe(409);});
it('requires explicit analysis consent and returns the same accepted receipt on retry',async()=>{const id=await ready(),rid=randomUUID(),b={id:rid,kind:'summary',text:'',transcriptRevision:1};expect((await request('/'+id+'/replies','POST',b)).status).toBe(400);const a=await (await request('/'+id+'/replies','POST',{...b,consent:true})).json();const retry=await (await request('/'+id+'/replies','POST',{...b,consent:true})).json();expect(a.id).toBe(retry.id);expect(await (await request('/'+id+'/replies')).json()).toHaveLength(1);expect((await request('/'+id,'DELETE',{})).status).toBe(409);});
it('requires Projects to be enabled, creates an explicit snapshot once, and preserves that copy after recording deletion',async()=>{const id=await ready();expect(await (await request('/projects')).json()).toEqual([]);const p=new ProjectStore(root);const project=p.create({title:'Pilot'});p.close();expect((await request('/'+id+'/project','POST',{projectId:project.id,revision:1})).status).toBe(403);writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'core',addons:['projects']}));expect(await (await request('/projects')).json()).toHaveLength(1);for(let i=0;i<2;i++)expect((await request('/'+id+'/project','POST',{projectId:project.id,revision:1})).status).toBe(200);const linked=new ProjectStore(root);expect(linked.sources(project.id)).toHaveLength(1);expect((await request('/'+id,'DELETE',{})).status).toBe(200);expect(linked.sources(project.id)).toHaveLength(1);linked.close();});
it('rejects malformed JSON, MIME, extra path segments and excessive upload chunks',async()=>{expect((await request('','POST',{id:randomUUID(),title:'Bad',mimeType:'text/html',consent:true})).status).toBe(415);const id=await create();expect((await request('/'+id+'/audio/unexpected')).status).toBe(404);expect((await request('/'+id+'/chunks/nope','PUT',Buffer.from('abc'))).status).toBe(400);expect((await request('/'+id+'/chunks/0','PUT',Buffer.alloc(4*1024**2+1))).status).toBe(413);});
it('includes Recordings in Core and Full without granting unauthenticated recording access',async()=>{
 const {moduleConfig}=await import('../../server/modules.ts');
 for(const edition of ['core','full']){writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition,addons:[]}));expect(moduleConfig(root).enabled).toContain('recordings');expect(moduleConfig(root).enabled).not.toContain('projects');}
 expect((await request('','GET',undefined,{'tailscale-user-login':'other@example.com'})).status).toBe(401);
});
it('loads private persistent recording access settings and rejects broad file permissions',async()=>{
 const {recordingPolicy}=await import('../../server/recordingAccess.ts');
 writeFileSync(join(root,'recordings.local.json'),JSON.stringify({origin:policy.origin,ownerLogin:policy.login}),{mode:0o600});
 expect(recordingPolicy(root)).toEqual(policy);
 const {chmodSync}=await import('node:fs');chmodSync(join(root,'recordings.local.json'),0o644);expect(()=>recordingPolicy(root)).toThrow('private');
});
