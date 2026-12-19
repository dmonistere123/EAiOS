// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {createServer,request} from 'node:http';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {handleProjectApi} from '../../server/projectApi';import {ProjectStore} from '../../server/projectStore';import {PlannerStore} from '../../server/plannerStore';import {assistantRequests} from '../../server/assistantRequests';import type {ApiContext} from '../../server/httpApi';
it('grounds each block request in current entries and isolates project and block conversations',async()=>{
 const root=mkdtempSync(join(tmpdir(),'block-chat-')),hermesHome=join(root,'hermes');
 writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'core',addons:['projects']}));
 const projects=new ProjectStore(root),project=projects.create({title:'Example Client Engagement'}).id,other=projects.create({title:'Other'}).id;projects.close();
 const planner=new PlannerStore(root),act=(a:Record<string,unknown>)=>planner.act('local-executive',{...a,requestId:randomUUID()}) as any;
 const block=act({op:'block-create',projectId:project,name:'Example Client block',clientName:'Example Client',hours:40});
 const secondBlock=act({op:'block-create',projectId:project,name:'Another agreement',clientName:'Example Client',hours:5});
 const time=act({op:'time',projectId:project,projectName:'Example Client',blockId:block.id,day:'2026-12-04',started:'13:00',ended:'14:00',timezone:'UTC',notes:'Discussed org chart'});
 const manager=assistantRequests(join(root,'projects'),hermesHome),now=new Date().toISOString();
 const receipt={id:randomUUID(),projectId:project,timeBlockId:block.id,text:'Summarize',state:'completed' as const,revision:1,response:'Summary',progress:'Done',createdAt:now,updatedAt:now,conversationId:'block-session'};
 const accept=vi.spyOn(manager,'accept').mockReturnValue(receipt);vi.spyOn(manager,'list').mockReturnValue([receipt]);vi.spyOn(manager,'get').mockReturnValue(receipt);vi.spyOn(manager,'sessionRoots').mockReturnValue([]);
 const server=createServer(async(req,res)=>{await handleProjectApi(req,res,{dataRoot:root,eaiosRoot:root,hermesHome} as ApiContext,async r=>{let text='';for await(const c of r)text+=c;return JSON.parse(text);},()=>{});});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as {port:number}).port;
 const call=(path:string,body?:object)=>new Promise<{status:number;data:any}>((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port,path,method:body?'POST':'GET',headers:{host:'fixture.ts.net',origin:'https://fixture.ts.net','content-type':'application/json'}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode!,data:JSON.parse(text)}));});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
 try{
 const path=`/api/projects/${project}/blocks/${block.id}/requests`;

 expect((await call(`/api/projects/${other}/blocks/${block.id}/requests`)).status).toBe(404);
 expect((await call(path,{id:randomUUID(),text:'Summarize'})).status).toBe(202);
 expect(accept.mock.calls[0][5]).toMatchObject({blockId:block.id});expect(accept.mock.calls[0][5]?.context).toContain('"remainingHours":39');expect(accept.mock.calls[0][5]?.context).toContain('Discussed org chart');
 act({op:'time-edit',entryId:time.id,projectId:project,projectName:'Example Client',blockId:block.id,day:time.day,started:'13:00',ended:'15:00',timezone:'UTC',notes:'Revised notes'});
 await call(path,{id:randomUUID(),text:'Now?'});expect(accept.mock.calls[1][5]?.context).toContain('"remainingHours":38');
 expect((await call(`/api/projects/${project}/blocks/${secondBlock.id}/requests/${receipt.id}`)).status).toBe(404);
 expect((await call(`/api/projects/${project}/blocks/${secondBlock.id}/requests`,{id:randomUUID(),text:'Continue',conversation:{id:'block-session'}})).status).toBe(400);
 expect((await call(path)).data.requests).toHaveLength(1);expect((await call(`/api/projects/${project}/requests`)).data.requests).toHaveLength(0);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));vi.restoreAllMocks();manager.close();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true});}
});
