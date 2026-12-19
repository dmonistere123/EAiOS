// @vitest-environment node
import {it,expect} from 'vitest';import {createServer} from 'node:http';import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {randomUUID} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {handlePlannerApi} from '../../server/plannerProduction';import type {ApiContext} from '../../server/httpApi';
it('keeps block actions, views and schema out of an ordinary base installation',async()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-boundary-'));writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'core',addons:[]}));
 const server=createServer((req,res)=>void handlePlannerApi(req,res,{eaiosRoot:root,dataRoot:root,hermesHome:join(root,'hermes')} as ApiContext));await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+(server.address() as {port:number}).port;
 try{
 expect((await fetch(url+'/api/daily-planner/day?on=2026-12-16')).status).toBe(200);
 expect((await fetch(url+'/api/daily-planner/agenda?on=2026-12-01&view=blocks')).status).toBe(403);
 const denied=await fetch(url+'/api/daily-planner/actions',{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify({op:'block-create',projectId:randomUUID(),name:'Block',clientName:'Customer',hours:40,requestId:randomUUID()})});expect(denied.status).toBe(403);
 const db=new DatabaseSync(join(root,'planner-data/planner.db'),{readOnly:true});try{expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='time_blocks'").get()).toBeUndefined();}finally{db.close();}
 writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'core',addons:['projects']}));expect((await fetch(url+'/api/daily-planner/agenda?on=2026-12-01&view=blocks')).status).toBe(200);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));rmSync(root,{recursive:true,force:true});}
});
