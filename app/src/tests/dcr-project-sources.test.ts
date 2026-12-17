// @vitest-environment node
import {it,expect,vi,afterEach} from 'vitest';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DcrStore} from '../../server/dcrStore';
import {DcrScannerStore} from '../../server/dcrScannerStore';
import {normalizeScanItem} from '../../server/dcrScannerSources';
import {ProjectStore} from '../../server/projectStore';
import {blankDcr} from '../domain/dcr';
import {importFindingSources} from '../../server/dcrProjectSources';
vi.mock('../../server/mailRouting.ts',()=>({verifyMailbox:vi.fn(async()=>({provider:'outlook',email:'executive@example.test',providerUserId:'id',connectionId:'ca_test'})),mailComposioRequest:vi.fn(async(_ctx,_path,request)=>request.endpoint.includes('?$top=')?({status:200,data:{value:[{id:'a1',name:'notes.txt',size:12},{id:'a2',name:'too-large.pdf',size:21000000},{id:'a3',name:'picture.png',size:12}]}}):({status:200,data:{contentBytes:Buffer.from('Source notes').toString('base64')}}))}));
const paths:string[]=[];afterEach(()=>{vi.unstubAllEnvs();for(const p of paths.splice(0))rmSync(p,{recursive:true,force:true});});
it('copies source and attachment into project knowledge and reports unsupported files',async()=>{
 vi.stubEnv('EAIOS_PROJECTS_ENABLED','1');const root=mkdtempSync(join(tmpdir(),'dcr-project-'));paths.push(root);writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'full',addons:['projects']}));
 const account={connectionId:'ca_test',email:'executive@example.test',providerUserId:'id'};
 writeFileSync(join(root,'dcr.local.json'),JSON.stringify({enabled:true,principal:'executive',allowAi:true,scanner:{enabled:true,timezone:'America/Chicago',hours:[6],accounts:[account],artifacts:false,lookbackDays:7}}));
 const db=new DcrStore(join(root,'dcr')),scanner=new DcrScannerStore(db);const item=normalizeScanItem(account,'mail',{id:'message-1',subject:'Context',from:{emailAddress:{address:'other@example.test'}},body:{content:'Please read the source notes.'}});scanner.ingest(item);const sourceId=scanner.pending()[0].sourceId;
 scanner.saveFindings([{fields:{...blankDcr(),title:'Review notes',what:'Review source notes.',why:'A decision is needed.'},explanation:'Relevant',citations:[{sourceId,quote:'Please read the source notes.'}]}],[sourceId]);
 const finding=scanner.findings()[0],store=new ProjectStore(root),project=store.create({title:'Project'});store.close();
 const result=await importFindingSources({dataRoot:root,eaiosRoot:root,hermesHome:root},scanner,{id:finding.id,revision:finding.revision,projectId:project.id});
 expect(result.imported).toBe(3);expect(result.warnings).toHaveLength(2);const check=new ProjectStore(root);expect(check.sources(project.id).map(x=>x.name)).toContain('notes.txt');const image=check.sources(project.id).find(x=>x.name==='picture.png')!;expect(check.file(project.id,String(image.id))?.data).toBeTruthy();expect(check.search(project.id,'Source notes')).not.toHaveLength(0);check.close();db.db.close();
});
