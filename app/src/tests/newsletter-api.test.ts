// @vitest-environment node
import {afterEach,expect,it} from 'vitest';import {createServer,type Server} from 'node:http';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {handleApiRequest,type ApiContext} from '../../server/httpApi';
const roots:string[]=[],servers:Server[]=[];afterEach(async()=>{for(const s of servers.splice(0)){s.closeAllConnections();await new Promise<void>(r=>s.close(()=>r()));}for(const r of roots.splice(0))rmSync(r,{recursive:true,force:true});});
it('saves and retrieves an editable newsletter draft without scheduling it',async()=>{const root=mkdtempSync(join(tmpdir(),'newsletter-http-'));roots.push(root);const ctx={dataRoot:root,eaiosRoot:root,hermesHome:root} as ApiContext;const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;const res=await fetch(origin+'/api/social/newsletter/drafts',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({subject:'Leadership',headline:'New ideas',article:'A draft'})});expect(res.status).toBe(200);const saved=await res.json();expect(saved.article).toBe('A draft');
 const denied=await fetch(origin+'/api/social/newsletter/references',{method:'POST',headers:{origin:'https://other.example','content-type':'application/json'},body:JSON.stringify({id:saved.id,revision:saved.revision})});expect(denied.status).toBe(403);
 const badReference=await fetch(origin+'/api/social/newsletter/references',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({id:saved.id,revision:saved.revision,name:'bad.png',kind:'headshot',content:'invalid'})});expect(badReference.status).toBe(400);
expect(await(await fetch(origin+'/api/social/newsletter/drafts')).json()).toMatchObject([{id:saved.id,headline:'New ideas'}]);});

it('accepts a 20 MB reference through HTTP and serves a persisted preview',async()=>{
 const {default:sharp}=await import('sharp');const root=mkdtempSync(join(tmpdir(),'newsletter-reference-http-'));roots.push(root);
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:root} as ApiContext;const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(path:string,body:unknown)=>fetch(origin+'/api/social/newsletter/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 const draft=await (await post('drafts',{subject:'Reference test'})).json();
 const png=await sharp({create:{width:24,height:24,channels:3,background:'#ffffff'}}).png().toBuffer();
 const content=Buffer.concat([png,Buffer.alloc(20_000_000-png.length)]).toString('base64');
 const response=await post('references',{id:draft.id,revision:draft.revision,name:'headshot.png',kind:'headshot',content});expect(response.status).toBe(200);
 const saved=await response.json();expect(saved.references).toMatchObject([{name:'headshot.png',originalBytes:20_000_000}]);
 const preview=await fetch(origin+'/api/social/images/'+saved.references[0].id);expect(preview.status).toBe(200);expect(preview.headers.get('content-type')).toBe('image/png');expect((await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).width).toBe(24);
 expect((await post('references',{id:draft.id,revision:draft.revision,removeId:saved.references[0].id})).status).toBe(409);
},15000);
