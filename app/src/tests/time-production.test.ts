// @vitest-environment node
import {it,expect,vi} from 'vitest';
import {createServer,request} from 'node:http';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ProjectStore} from '../../server/projectStore';
import {handlePlannerApi} from '../../server/plannerProduction';
import type {ApiContext} from '../../server/httpApi';
it('authenticates private time entry, checks its project, and preserves client-only entries',async()=>{
 const root=mkdtempSync(join(tmpdir(),'time-production-'));writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'full',addons:['projects']}));const projectStore=new ProjectStore(root),project=projectStore.create({title:'Real project'});projectStore.close();
 const ctx={dataRoot:root,eaiosRoot:root,hermesHome:root} as ApiContext;
 const server=createServer((req,res)=>void handlePlannerApi(req,res,ctx));await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
 const headers={'Origin':base,'Content-Type':'application/json'};
 const call=(path:string,body?:object,auth=true)=>new Promise<{status:number;data:any}>((resolve,reject)=>{const req=request(base+path,{method:body?'POST':'GET',headers:auth?headers:{}},res=>{let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode??0,data:JSON.parse(data)}));});req.on('error',reject);if(body)req.write(JSON.stringify(body));req.end();});
 const action=(body:object)=>call('/api/daily-planner/actions',{requestId:randomUUID(),...body});
 try{
  const denied=await call('/api/daily-planner/actions',{op:'time'},false);expect(denied.status).toBe(403);
  const saved=await action({op:'time',day:'2026-12-03',projectId:project.id,projectName:'Old title',clientId:'',started:'13:15',ended:'14:45',timezone:'America/Chicago'});expect(saved.status).toBe(200);expect(saved.data).toMatchObject({projectId:project.id,projectName:'Real project',seconds:5400,clientName:''});
  const bad=await action({op:'time',day:'2026-12-03',projectId:'00000000-0000-4000-8000-000000000099',projectName:'Missing',clientId:'',started:'13:15',ended:'14:45',timezone:'America/Chicago'});expect(bad.status).toBe(409);
  const month=await call('/api/daily-planner/agenda?on=2026-12-01&view=time');expect(month.data).toEqual([expect.objectContaining({projectId:project.id,seconds:5400})]);
 }finally{await new Promise<void>(r=>server.close(()=>r()));rmSync(root,{recursive:true,force:true});vi.unstubAllEnvs();}
});
