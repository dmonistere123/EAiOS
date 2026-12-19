// @vitest-environment node
import {it,expect} from 'vitest';
import {createServer,request} from 'node:http';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {handleProjectModule} from '../../server/projectModule';
import {PlannerStore} from '../../server/plannerStore';
import {moduleConfig} from '../../server/modules';
it('requires private same-origin authenticated opt-in and preserves existing time and configuration',async()=>{
 const root=mkdtempSync(join(tmpdir(),'project-enable-')),code=join(root,'code');
 const before={edition:'full',addons:[],customSetting:'keep'};writeFileSync(join(root,'modules.local.json'),JSON.stringify(before));
 for(const file of ['app/src/components/BlockAgreements.tsx','app/src/components/ProjectTimeTracking.tsx','app/src/domain/timeBlocks.ts','install/modules/projects.json']){mkdirSync(join(code,file,'..'),{recursive:true});writeFileSync(join(code,file),file.endsWith('.json')?JSON.stringify({id:'projects',baseInstall:false}):'fixture');}
 mkdirSync(join(root,'app'));writeFileSync(join(root,'app/.env.local'),'VITE_AGENT_NAME=Pepper\nVITE_EXECUTIVE_NAME=Austin\nOPENAI_API_KEY=fixture-only\n');
 const planner=new PlannerStore(root),owner='local-executive',client=planner.act(owner,{op:'client',name:'Existing client',requestId:randomUUID()}) as {id:string};
 const legacy=planner.act(owner,{op:'time',clientId:client.id,day:'2026-12-04',started:'13:00',ended:'14:00',timezone:'America/Chicago',notes:'Prior client-only work',requestId:randomUUID()});
 const oldEntries=planner.ranges(owner,'2026-12-01','time');
 const env=readFileSync(join(root,'app/.env.local'),'utf8');
 const server=createServer((req,res)=>void handleProjectModule(req,res,{eaiosRoot:code,dataRoot:root,hermesHome:join(root,'hermes')},async r=>{let s='';for await(const b of r)s+=b;return JSON.parse(s);}));
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
 function call(method='GET',body?:object,headers:Record<string,string>={}){return new Promise<{status:number;data:any}>((resolve,reject)=>{const q=request(base+'/api/modules/projects',{method,headers:{host:'pepper.example.ts.net','tailscale-user-login':'executive@example.com',...(body?{'content-type':'application/json',origin:'https://pepper.example.ts.net'}:{}),...headers}},r=>{let s='';r.on('data',b=>s+=b);r.on('end',()=>resolve({status:r.statusCode!,data:JSON.parse(s)}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});}
 try{
  const status=await call();expect(status.data).toMatchObject({enabled:false,canEnable:true});
  const input={revision:status.data.revision,confirm:true};
  for(const headers of ([{'tailscale-user-login':''},{origin:'https://untrusted.example'},{host:'localhost'},{'sec-fetch-site':'cross-site'}] as Record<string,string>[]))expect((await call('POST',input,headers)).status).toBe(403);
  expect((await call('POST',{...input,revision:'stale'})).status).toBe(409);
  expect((await call('POST',{...input,confirm:false})).status).toBe(409);
  expect(moduleConfig(root).enabled).not.toContain('projects');
  expect((await call('POST',input)).data).toEqual({enabled:true,changed:true});
  expect(JSON.parse(readFileSync(join(root,'modules.local.json'),'utf8'))).toEqual({...before,addons:['projects']});
  expect(planner.ranges(owner,'2026-12-01','time')).toEqual(oldEntries);expect(planner.entry(owner,(legacy as {id:string}).id)).toEqual(legacy);
  expect(readFileSync(join(root,'app/.env.local'),'utf8')).toBe(env);
  const enabled=await call();expect((await call('POST',{revision:enabled.data.revision,confirm:true})).data).toEqual({enabled:true,changed:false});
  expect(existsSync(join(root,'projects/projects.sqlite'))).toBe(false);
 }finally{await new Promise<void>(r=>server.close(()=>r()));rmSync(root,{recursive:true,force:true});}
});
