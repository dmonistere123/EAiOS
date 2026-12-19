import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {PlannerStore} from '../../server/plannerStore';

describe('block agreements',()=>{it('allocates existing and new time, isolates projects, and preserves overages',()=>{
 const root=mkdtempSync(join(tmpdir(),'blocks-'));try{
 const store=new PlannerStore(root),owner='owner',projectId=randomUUID(),other=randomUUID();
 const act=(a:Record<string,unknown>)=>store.act(owner,{...a,requestId:randomUUID()}) as any;
 const block=act({op:'block-create',projectId,name:'40 hours',clientName:'Example Client',hours:40});
 const entry=act({op:'time',projectId,projectName:'Example Client',day:'2026-12-04',started:'13:00',ended:'14:00',timezone:'UTC',notes:'Meeting'});
 act({op:'time-assign',entryId:entry.id,blockId:block.id});
 const second=act({op:'time',projectId,projectName:'Example Client',blockId:block.id,day:'2026-12-10',started:'01:08',ended:'01:09',timezone:'UTC'});
 const rows=store.ranges(owner,'2026-12-01','block-time') as {blockId:string;seconds:number}[];
 expect(rows).toHaveLength(2);expect(rows.reduce((n,e)=>n+e.seconds,0)).toBe(3660);expect(second.blockId).toBe(block.id);
 const edited=act({op:'time-edit',entryId:second.id,projectId,projectName:'Example Client',blockId:block.id,day:'2026-12-10',started:'01:08',ended:'02:08',timezone:'UTC',notes:'Corrected'});expect(edited.seconds).toBe(3600);expect(edited.blockId).toBe(block.id);expect((store.ranges(owner,'2026-12-01','block-time') as {seconds:number}[]).reduce((n,e)=>n+e.seconds,0)).toBe(7200);
 expect(()=>act({op:'time',projectId:other,projectName:'Other',blockId:block.id,day:'2026-12-10',started:'01:08',ended:'01:09',timezone:'UTC'})).toThrow();
 act({op:'time-assign',entryId:entry.id,blockId:''});expect((store.ranges(owner,'2026-12-01','block-time') as unknown[])).toHaveLength(1);
 }finally{rmSync(root,{recursive:true,force:true});}
});});
