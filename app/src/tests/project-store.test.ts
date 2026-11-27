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
