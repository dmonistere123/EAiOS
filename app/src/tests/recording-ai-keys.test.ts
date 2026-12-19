// @vitest-environment node
import {it,expect} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {recordingAIReady} from '../../server/recordingAI.ts';
it('uses the serving executive Hermes connection without copying its key into the app',()=>{
 const root=mkdtempSync(join(tmpdir(),'2ep-recording-key-'));
 try{
  const hermesHome=join(root,'hermes');mkdirSync(hermesHome);mkdirSync(join(root,'app'));
  const ctx={eaiosRoot:root,hermesHome};
  writeFileSync(join(hermesHome,'.env'),'OPENROUTER_API_KEY=fixture-hermes-key\n',{mode:0o600});
  expect(recordingAIReady(ctx)).toBe(true);
  writeFileSync(join(hermesHome,'.env'),'');
  expect(recordingAIReady(ctx)).toBe(!!process.env.OPENROUTER_API_KEY);
 }finally{rmSync(root,{recursive:true,force:true});}
});
