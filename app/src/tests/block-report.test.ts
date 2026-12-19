import {expect,it} from 'vitest';
import {blockHistory,blockReportHtml,blockReportCsv} from '../domain/timeBlocks';
import type {TimeBlock,TimeEntry} from '../domain/planner';
const block:TimeBlock={id:'block',projectId:'project',name:'40-hour agreement',clientName:'Example Client',seconds:144000,createdAt:''};
const entry=(id:string,day:string,seconds:number,notes='Work'):TimeEntry=>({id,day,seconds,notes,blockId:block.id,projectId:block.projectId,clientId:'client',clientName:'Example Client',started:'13:00',ended:'14:00'});
it('reports monthly opening and closing balances without including future work or another block',()=>{
 const entries=[entry('a','2026-11-30',3600),entry('b','2026-12-04',3600),entry('c','2027-01-02',3600),{...entry('d','2026-12-05',9999),blockId:'other'}];
 expect(blockHistory(block,entries,'2026-12')).toMatchObject({opening:140400,used:3600,remaining:136800,rows:[{id:'b'}]});
 expect(blockHistory(block,entries).used).toBe(10800);
});
it('escapes report markup, includes all notes, and neutralizes spreadsheet formulas',()=>{
 const entries=[entry('a','2026-12-04',3600,'<script>alert(1)</script>'),entry('b','2026-12-10',3600,'=WEBSERVICE("bad")')];
 const html=blockReportHtml(block,entries);expect(html).toContain('38h 0m');expect(html).toContain('&lt;script&gt;');expect(html).not.toContain('<script>');expect(html).toContain('2026-12-10');
 expect(blockReportCsv(block,entries)).toContain('"\'=WEBSERVICE(""bad"")"');
});
