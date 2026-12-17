// @vitest-environment node
import {it,expect} from 'vitest';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {moduleConfig,optionalModuleForPath,coreModules} from '../../server/modules';
it('keeps existing boxes full and loads persisted core addons',()=>{
 const root=mkdtempSync(join(tmpdir(),'eaios-modules-'));try{
  expect(moduleConfig(root).enabled).toContain('social');
  expect(moduleConfig(root).enabled).toContain('ticker');
  expect(moduleConfig(root).enabled).toContain('erm');
  expect(moduleConfig(root).enabled).not.toContain('projects');
  writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition:'core',addons:['social']}));
  expect(moduleConfig(root).enabled).toEqual([...coreModules,'social']);
  expect(moduleConfig(root).enabled).not.toContain('ticker');
  expect(moduleConfig(root).enabled).not.toContain('erm');
  expect(moduleConfig(root).enabled).not.toContain('podcasts');expect(moduleConfig(root).enabled).toContain('insights');
  writeFileSync(join(root,'modules.local.json'),'bad json');expect(()=>moduleConfig(root)).toThrow();
 }finally{rmSync(root,{recursive:true,force:true});}
});
it('identifies optional UI and API routes without blocking core skills or knowledge',()=>{
 for(const p of ['/social','/api/social-posts','/api/social/accounts'])expect(optionalModuleForPath(p)).toBe('social');
 for(const p of ['/podcasts','/podcasts-api/generate','/api/podcasts/1'])expect(optionalModuleForPath(p)).toBe('podcasts');
 for(const p of ['/ticker','/ticker/','/ticker-api/sports'])expect(optionalModuleForPath(p)).toBe('ticker');
 for(const p of ['/api/executive-insights','/api/skills','/knowledge-api/query'])expect(optionalModuleForPath(p)).toBeNull();
});

it('ships ERM to existing Full boxes without rewriting Core or addon choices',()=>{
 const root=mkdtempSync(join(tmpdir(),'eaios-erm-edition-'));try{
  for(const config of [{edition:'full',addons:[]},{edition:'full',addons:['social']},{edition:'full',addons:['erm']},{edition:'core',addons:['erm']}]){
   const raw=JSON.stringify(config);writeFileSync(join(root,'modules.local.json'),raw);
   expect(moduleConfig(root).enabled.filter(x=>x==='erm')).toHaveLength(1);
   expect(readFileSync(join(root,'modules.local.json'),'utf8')).toBe(raw);
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});

it('keeps Projects opt-in for both Core and Full',()=>{const root=mkdtempSync(join(tmpdir(),'projects-opt-in-'));try{for(const edition of ['core','full']){writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition,addons:[]}));expect(moduleConfig(root).enabled).not.toContain('projects');writeFileSync(join(root,'modules.local.json'),JSON.stringify({edition,addons:['projects']}));expect(moduleConfig(root).enabled.filter(x=>x==='projects')).toHaveLength(1);}}finally{rmSync(root,{recursive:true,force:true});}});
