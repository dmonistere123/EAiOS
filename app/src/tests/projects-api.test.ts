// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {createServer,type Server} from 'node:http';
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
 expect((await post({title:'Bad',taskId:task.id},'https://other.example')).status).toBe(400);
 const response=await post({title:task.title,taskId:task.id});expect(response.status).toBe(200);const saved=await response.json();expect(saved.created).toBe(true);
 expect((await (await post({title:task.title,taskId:task.id})).json()).id).toBe(saved.id);
 expect(planner.day('local-executive','2026-11-27').tasks).toMatchObject([{id:task.id,title:task.title,lane:'one'}]);
 expect(await (await fetch(origin+'/api/projects')).json()).toMatchObject([{id:saved.id,taskId:task.id}]);
});
