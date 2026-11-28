// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {createServer,request as httpRequest,type Server} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {handleApiRequest,type ApiContext} from '../../server/httpApi';import {PlannerStore} from '../../server/plannerStore';
const roots:string[]=[],servers:Server[]=[];
afterEach(async()=>{for(const s of servers.splice(0)){s.closeAllConnections();await new Promise<void>(r=>s.close(()=>r()));}for(const p of roots.splice(0))rmSync(p,{recursive:true,force:true});vi.unstubAllEnvs();});
it('requires local opt-in and links an eligible planner task without moving it',async()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-http-'));roots.push(root);const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 expect((await fetch(origin+'/api/projects')).status).toBe(404);vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');
 const planner=new PlannerStore(root);const task=planner.act('local-executive',{op:'create',requestId:randomUUID(),day:'2026-11-27',lane:'one',title:'Prepare board meeting'}) as {id:string;title:string};
 const post=(body:unknown,from=origin)=>fetch(origin+'/api/projects',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)});
 expect((await post({title:'Bad',taskId:task.id},'https://other.example')).status).toBe(403);
 const response=await post({title:task.title,taskId:task.id});expect(response.status).toBe(200);const saved=await response.json();expect(saved.created).toBe(true);
 expect((await (await post({title:task.title,taskId:task.id})).json()).id).toBe(saved.id);
 expect(planner.day('local-executive','2026-11-27').tasks).toMatchObject([{id:task.id,title:task.title,lane:'one'}]);
 expect(await (await fetch(origin+'/api/projects')).json()).toMatchObject([{id:saved.id,taskId:task.id}]);
 const upload=await fetch(origin+`/api/projects/${saved.id}/sources`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'minutes.txt',content:Buffer.from('Board approved a new budget.').toString('base64')})});
 expect(upload.status).toBe(200);const source=await upload.json();
 expect(await (await fetch(origin+`/api/projects/${saved.id}/search?q=budget`)).json()).toMatchObject([{name:'minutes.txt',content:'Board approved a new budget.'}]);
 expect(await (await fetch(origin+`/api/projects/${saved.id}/sources/${source.id}/file`)).text()).toBe('Board approved a new budget.');
 const other=await (await post({title:'Other project'})).json();
 expect((await fetch(origin+`/api/projects/${other.id}/sources/${source.id}/file`)).status).toBe(404);
 expect(await (await fetch(origin+`/api/projects/${other.id}/search?q=budget`)).json()).toEqual([]);
 const invalid=await fetch(origin+`/api/projects/${saved.id}/sources`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'image.png',content:Buffer.from('binary').toString('base64')})});
 expect(invalid.status).toBe(400);
});

it('grounds chat only in this project, validates ownership, retains artifacts and restores archives',async()=>{
 const {assistantRequests}=await import('../../server/assistantRequests');
 const {ProjectStore}=await import('../../server/projectStore');
 const root=mkdtempSync(join(tmpdir(),'project-conversation-'));roots.push(root);vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const store=new ProjectStore(root);const a=store.create({title:'Board',purpose:'Prepare annual meeting'}).id,b=store.create({title:'Private customer'}).id;
 const source=store.addExtractedText(a,'Budget.xlsx','Worksheet: Budget; A1: Revenue; B1: 250000',Buffer.from('original workbook'));
 store.addExtractedText(b,'Private.txt','Private customer budget 999999');
 store.close();
 const manager=assistantRequests(join(root,'projects'),ctx.hermesHome);
 const now=new Date().toISOString();const receipt={id:'request-project-fixture',projectId:a,text:'Budget?',state:'completed' as const,revision:1,response:'Budget 250000 [1]',progress:'Completed',createdAt:now,updatedAt:now,conversationId:'saved-project-session'};
 const accept=vi.spyOn(manager,'accept').mockReturnValue(receipt);
 vi.spyOn(manager,'get').mockImplementation(id=>id===receipt.id?receipt:undefined);
 vi.spyOn(manager,'list').mockImplementation(id=>id===a||id==='*'?[receipt]:[]);
 vi.spyOn(manager,'sessionRoots').mockReturnValue([]);
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(path:string,body:unknown)=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 const result=await post(`/api/projects/${a}/requests`,{id:receipt.id,text:'Budget?',attachments:[{content:source}]});expect(result.status).toBe(202);
 const scope=accept.mock.calls[0][5]!;expect(scope.id).toBe(a);expect(scope.context).toContain('250000');expect(scope.context).not.toContain('999999');expect(scope.sources[0].sourceId).toBe(source);
 expect((await post(`/api/projects/${b}/requests`,{id:'another-request-abc',text:'continue',conversation:{id:'saved-project-session'}})).status).toBe(400);
 expect((await fetch(origin+`/api/projects/${b}/requests/${receipt.id}`)).status).toBe(404);
 expect((await fetch(origin+`/api/assistant/requests/${receipt.id}`)).status).toBe(404);
 const saved=await (await post(`/api/projects/${a}/artifacts`,{requestId:receipt.id})).json();
 expect(await (await fetch(origin+`/api/projects/${a}/artifacts/${saved.id}/file`)).text()).toContain('Budget 250000');
 expect((await fetch(origin+`/api/projects/${b}/artifacts/${saved.id}/file`)).status).toBe(404);
 expect((await post(`/api/projects/${a}/archive`,{})).status).toBe(200);
 expect((await post(`/api/projects/${a}/requests`,{id:receipt.id,text:'Budget?'})).status).toBe(409);
 expect(await (await fetch(origin+`/api/projects/${a}/sources/${source}/file`)).text()).toBe('original workbook');
 expect((await post(`/api/projects/${a}/restore`,{})).status).toBe(200);
 expect(await (await fetch(origin+`/api/projects/${a}/artifacts`)).json()).toMatchObject([{id:saved.id}]);
 vi.restoreAllMocks();manager.close();
});
it('uses the private production planner owner and storage only with the existing Tailscale identity',async()=>{
 const root=mkdtempSync(join(tmpdir(),'private-project-'));roots.push(root);const plannerRoot=join(root,'private-planner');
 vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');vi.stubEnv('EAIOS_PLANNER_PRIVATE','1');vi.stubEnv('EAIOS_PLANNER_STORAGE',plannerRoot);vi.stubEnv('EAIOS_PLANNER_ORIGIN','https://fixture.ts.net');vi.stubEnv('EAIOS_PLANNER_OWNER_LOGIN','fixture@example.test');
 const planner=new PlannerStore(plannerRoot);const task=planner.act('ser9-owner',{op:'create',requestId:randomUUID(),day:'2026-11-27',lane:'five',title:'Customer project'}) as {id:string};
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(login:string)=>new Promise<{status:number}>((resolve,reject)=>{const req=httpRequest(origin+'/api/projects',{method:'POST',headers:{host:'fixture.ts.net',origin:'https://fixture.ts.net','tailscale-user-login':login,'content-type':'application/json'}},res=>{res.resume();res.on('end',()=>resolve({status:res.statusCode!}));});req.on('error',reject);req.end(JSON.stringify({title:'Customer project',taskId:task.id}));});
 expect((await post('incorrect@example.test')).status).toBe(400);expect((await post('fixture@example.test')).status).toBe(200);
 expect(planner.day('ser9-owner','2026-11-27').tasks).toMatchObject([{id:task.id,lane:'five',title:'Customer project'}]);
});

it('uploads, indexes, and downloads a full 20 MB file and rejects the next byte',async()=>{
 const root=mkdtempSync(join(tmpdir(),'project-large-upload-'));roots.push(root);vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(path:string,body:unknown)=>fetch(origin+'/api/projects'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 const project=await (await post('',{title:'Large board packet'})).json();
 const original=Buffer.from('Annual budget review. '.repeat(1_000_000).slice(0,19_999_979)+' Finalneedle budget. ');
 expect(original.length).toBe(20_000_000);
 const uploaded=await post('/'+project.id+'/sources',{name:'large-board-packet.txt',content:original.toString('base64')});expect(uploaded.status).toBe(200);
 const source=await uploaded.json();
 const matches=await (await fetch(origin+'/api/projects/'+project.id+'/search?q=Finalneedle')).json();expect(matches[0].content).toContain('Finalneedle');
 const downloaded=await (await fetch(origin+'/api/projects/'+project.id+'/sources/'+source.id+'/file')).arrayBuffer();expect(Buffer.from(downloaded).equals(original)).toBe(true);
 expect((await post('/'+project.id+'/sources',{name:'too-large.txt',content:Buffer.alloc(20_000_001,65).toString('base64')})).status).toBe(400);
 expect((await post('/'+project.id+'/sources',{name:'bad.txt',content:'%%%invalid%%%'})).status).toBe(400);
},30000);

it('deletes uploads through a same-origin scoped action and excludes them from subsequent chat evidence',async()=>{
 const {ProjectStore}=await import('../../server/projectStore');const {assistantRequests}=await import('../../server/assistantRequests');
 const root=mkdtempSync(join(tmpdir(),'project-delete-http-'));roots.push(root);vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const post=(path:string,body:unknown={},from=origin)=>fetch(origin+'/api/projects'+path,{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)});
 const a=await (await post('',{title:'Board'})).json(),b=await (await post('',{title:'Other'})).json();
 const source=await (await post('/'+a.id+'/sources',{name:'wrong.txt',content:Buffer.from('Wrongforecast 999999').toString('base64')})).json();
 const route='/'+a.id+'/sources/'+source.id+'/delete';
 expect((await post(route,{},'https://other.example')).status).toBe(403);
 expect((await post('/'+b.id+'/sources/'+source.id+'/delete')).status).toBe(404);
 await post('/'+a.id+'/archive');expect((await post(route)).status).toBe(409);await post('/'+a.id+'/restore');
 expect((await fetch(origin+'/api/projects/'+a.id+'/sources/'+source.id+'/file')).status).toBe(200);
 expect((await post(route)).status).toBe(200);expect((await post(route)).status).toBe(404);
 expect((await fetch(origin+'/api/projects/'+a.id+'/sources/'+source.id+'/file')).status).toBe(404);
 expect(await (await fetch(origin+'/api/projects/'+a.id+'/sources')).json()).toEqual([]);
 expect(await (await fetch(origin+'/api/projects/'+a.id+'/search?q=Wrongforecast')).json()).toEqual([]);
 const manager=assistantRequests(join(root,'projects'),ctx.hermesHome);
 const accept=vi.spyOn(manager,'accept').mockImplementation(()=>{throw new Error('Stop before provider');});
 try{
  expect((await post('/'+a.id+'/requests',{id:randomUUID(),text:'Wrongforecast',attachments:[{content:source.id}]})).status).toBe(400);expect(accept).not.toHaveBeenCalled();
  await post('/'+a.id+'/requests',{id:randomUUID(),text:'What is the forecast?'});expect(accept).toHaveBeenCalledOnce();expect(accept.mock.calls[0][5]!.sources).toEqual([]);expect(accept.mock.calls[0][5]!.context).not.toContain('999999');
  const store=new ProjectStore(root);expect(store.sources(b.id)).toEqual([]);store.close();
 }finally{accept.mockRestore();manager.close();}
});

it('hands Ally project-scoped full-text and original URLs and reads every page without global-store access',async()=>{
 const {ProjectStore}=await import('../../server/projectStore');const {assistantRequests}=await import('../../server/assistantRequests');
 const root=mkdtempSync(join(tmpdir(),'project-document-access-'));roots.push(root);vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');const ctx={dataRoot:root,eaiosRoot:root,hermesHome:join(root,'hermes')} as ApiContext;
 const store=new ProjectStore(root);const a=store.create({title:'Board'}).id,b=store.create({title:'Other'}).id;
 const original=Buffer.from('original presentation fixture'),text='Page text with a budget.\n'.repeat(2000)+'Final-page-marker';const source=store.addExtractedText(a,'presentation.pdf',text,original);store.addExtractedText(b,'private.txt','Other project secret');store.close();
 const server=createServer((req,res)=>void handleApiRequest(req,res,ctx));servers.push(server);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const manager=assistantRequests(join(root,'projects'),ctx.hermesHome),accept=vi.spyOn(manager,'accept').mockImplementation(()=>{throw new Error('Stop before provider');});
 try{
  await fetch(origin+'/api/projects/'+a+'/requests',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({id:randomUUID(),text:'Review the full presentation'})});
  const context=accept.mock.calls[0][5]!.context;expect(context).toContain(origin+'/api/projects/'+a+'/sources/'+source+'/text');expect(context).toContain('NOT the global knowledge sidecar');expect(context).not.toContain('private.txt');expect(context).not.toContain('Other project secret');
  let url:string|null=origin+'/api/projects/'+a+'/sources/'+source+'/text',full='',pages=0;
  while(url){const r=await fetch(url);expect(r.status).toBe(200);const page=await r.json();expect(page.text.length).toBeLessThanOrEqual(12000);full+=page.text;url=page.nextUrl;pages++;}
  expect(pages).toBeGreaterThan(1);expect(full).toBe(text);expect(Buffer.from(await (await fetch(origin+'/api/projects/'+a+'/sources/'+source+'/file')).arrayBuffer())).toEqual(original);
  expect((await fetch(origin+'/api/projects/'+b+'/sources/'+source+'/text')).status).toBe(404);
  for(const query of ['offset=-1','offset=1.5','limit=24001','limit=0','offset=999999999999999999999'])expect((await fetch(origin+'/api/projects/'+a+'/sources/'+source+'/text?'+query)).status).toBe(400);
  await fetch(origin+'/api/projects/'+a+'/sources/'+source+'/delete',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
  expect((await fetch(origin+'/api/projects/'+a+'/sources/'+source+'/text')).status).toBe(404);
 }finally{accept.mockRestore();manager.close();}
});
