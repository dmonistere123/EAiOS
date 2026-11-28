import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,expect,it} from 'vitest';
import {ProjectStore} from '../../server/projectStore';
const roots:string[]=[];
afterEach(()=>{for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true});});
it('persists a task-linked project, avoids duplicates, and retains it through archive and restore',()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-test-'));roots.push(root);
 let store=new ProjectStore(root);const first=store.create({title:'Board meeting',purpose:'Prepare',taskId:'task-1'});
 expect(first.created).toBe(true);expect(store.create({title:'Retry',taskId:'task-1'})).toEqual({id:first.id,created:false});store.close();
 store=new ProjectStore(root);expect(store.list()).toMatchObject([{id:first.id,title:'Board meeting',taskId:'task-1'}]);
 expect(store.setArchived(first.id,true)).toBe(true);expect(store.list()).toHaveLength(0);expect(store.list(true)).toMatchObject([{id:first.id,taskId:'task-1'}]);
 expect(store.setArchived(first.id,false)).toBe(true);expect(store.list()).toHaveLength(1);store.close();
});
it('rejects invalid input without creating records',()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-test-'));roots.push(root);const store=new ProjectStore(root);
 expect(()=>store.create({title:'  '})).toThrow();expect(()=>store.create({title:'Good',taskId:'../outside'})).toThrow();expect(store.list()).toHaveLength(0);store.close();
});
it('keeps retrieved text within its project and excludes archived projects',()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-test-'));roots.push(root);const store=new ProjectStore(root);
 const a=store.create({title:'Board'}).id,b=store.create({title:'Customer'}).id;
 store.addExtractedText(a,'board.txt','Confidential revenue forecast for the board.');
 store.addExtractedText(b,'customer.txt','Customer revenue forecast and next steps.');
 expect(store.search(a,'revenue')).toMatchObject([{name:'board.txt'}]);
 expect(store.search(b,'revenue')).toMatchObject([{name:'customer.txt'}]);
 store.setArchived(a,true);expect(store.search(a,'revenue')).toEqual([]);
 expect(()=>store.addExtractedText(a,'new.txt','text')).toThrow();
 store.setArchived(a,false);expect(store.search(a,'revenue')).toHaveLength(1);store.close();
});

it('deletes only the selected project source, its original, and all retrieval chunks durably',()=>{
 const root=mkdtempSync(join(tmpdir(),'project-delete-'));roots.push(root);let store=new ProjectStore(root);
 const a=store.create({title:'Board'}).id,b=store.create({title:'Customer'}).id;
 const text='Wrongforecast '.repeat(400),original=Buffer.from(text);
 const source=store.addExtractedText(a,'wrong.txt',text,original),other=store.addExtractedText(b,'wrong.txt',text,original);
 const keep=store.addExtractedText(a,'keep.txt','Approved plan',Buffer.from('Approved plan'));
 const artifact=store.saveArtifact(a,'response:prior','Prior response.md',Buffer.from('Prior work'));
 expect(store.deleteSource(b,source)).toBe(false);expect(store.file(a,source)).toBeDefined();
 expect(store.search(a,'Wrongforecast').length).toBeGreaterThan(1);
 expect(store.deleteSource(a,source)).toBe(true);expect(store.deleteSource(a,source)).toBe(false);
 store.close();store=new ProjectStore(root);
 expect(store.file(a,source)).toBeUndefined();expect(store.sources(a)).toMatchObject([{id:keep}]);expect(store.search(a,'Wrongforecast')).toEqual([]);
 expect(store.evidence(a,'Wrongforecast',[source]).some(v=>v.sourceId===source)).toBe(false);
 expect(store.file(b,other)).toBeDefined();expect(store.artifact(a,artifact)).toBeDefined();
 const reupload=store.addExtractedText(a,'wrong.txt',text,original);expect(reupload).not.toBe(source);expect(store.search(a,'Wrongforecast').length).toBeGreaterThan(0);
 store.setArchived(a,true);expect(()=>store.deleteSource(a,reupload)).toThrow();expect(store.file(a,reupload)).toBeDefined();store.close();
});

it('rolls back file and search removal if deleting the source fails',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const root=mkdtempSync(join(tmpdir(),'project-delete-rollback-'));roots.push(root);const store=new ProjectStore(root);
 const project=store.create({title:'Board'}).id,source=store.addExtractedText(project,'minutes.txt','Budget evidence',Buffer.from('Budget evidence'));
 const db=new DatabaseSync(join(root,'projects','projects.sqlite'));
 db.exec("CREATE TRIGGER refuse_delete BEFORE DELETE ON project_sources BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");db.close();
 expect(()=>store.deleteSource(project,source)).toThrow('fixture failure');expect(store.file(project,source)).toBeDefined();expect(store.search(project,'Budget')).toHaveLength(1);expect(store.sources(project)).toHaveLength(1);store.close();
});

it('reads complete extracted documents in bounded pages without duplicated overlap',()=>{
 const root=mkdtempSync(join(tmpdir(),'project-full-text-'));roots.push(root);const store=new ProjectStore(root);
 const a=store.create({title:'Board'}).id,b=store.create({title:'Other'}).id;
 const text=Array.from({length:2400},(_,i)=>`Page ${i}: Résumé and budget ${i}.\n`).join('')+'FINAL PAGE evidence';
 const source=store.addExtractedText(a,'presentation.pdf',text,Buffer.from('original fixture'));
 let offset=0,full='';do{const page=store.sourceText(a,source,offset,1703)!;expect(page.totalChars).toBe(text.length);expect(page.text).toBe(text.slice(offset,offset+1703));full+=page.text;if(page.nextOffset===null)break;offset=page.nextOffset;}while(true);
 expect(full).toBe(text);expect(store.sourceText(a,source,text.length+50)).toMatchObject({text:'',nextOffset:null});
 expect(store.sourceText(b,source)).toBeUndefined();expect(()=>store.sourceText(a,source,-1)).toThrow();expect(()=>store.sourceText(a,source,0,24001)).toThrow();
 store.deleteSource(a,source);expect(store.sourceText(a,source)).toBeUndefined();store.close();
});
