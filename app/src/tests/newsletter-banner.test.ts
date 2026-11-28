// @vitest-environment node
import sharp from 'sharp';
import {afterEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveNewsletterDraft,listNewsletterDrafts} from '../../server/newsletterStore';
import {socialStore} from '../../server/socialStore';
import {createNewsletterBanner} from '../../server/newsletterBanner';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it.each([false,true])('saves a 1920×1080 PNG cover with reference images=%s',async references=>{
 const root=mkdtempSync(join(tmpdir(),'banner-test-'));
 try{
  const ctx={dataRoot:root,eaiosRoot:root,hermesHome:root};
  const draft=saveNewsletterDraft(root,{subject:'Leadership',bannerDirection:'Blue and white'});
  vi.stubEnv('OPENAI_API_KEY','fixture');
  const png=(await sharp({create:{width:2048,height:1152,channels:3,background:'#ffffff'}}).png().toBuffer()).toString('base64');
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png}]}),{status:200}));vi.stubGlobal('fetch',fetcher);
  const result=await createNewsletterBanner(ctx,{id:draft.id,revision:draft.revision,prompt:'Blue and white',images:references?[{mime:'image/png',data:png}]:[]});
  expect(String(fetcher.mock.calls[0][0])).toBe('https://api.openai.com/v1/images/'+(references?'edits':'generations'));
  const payload=JSON.parse(fetcher.mock.calls[0][1].body);expect(payload.size).toBe('2048x1152');expect(payload.prompt).toContain('16:9');
  expect(result.bannerId).toBeDefined();expect(listNewsletterDrafts(root)[0].bannerId).toBe(result.bannerId);
  const image=socialStore(root,db=>db.prepare('SELECT data FROM images WHERE id=?').get(result.bannerId)) as {data:Uint8Array};
  expect(await sharp(Buffer.from(image.data)).metadata()).toMatchObject({format:'png',width:1920,height:1080});
  expect(()=>saveNewsletterDraft(root,{...draft,article:'old edit'})).toThrow(/changed/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
it('normalizes unexpected provider dimensions without stretching and leaves the draft intact for corrupt PNGs',async()=>{
 const root=mkdtempSync(join(tmpdir(),'banner-size-test-'));
 try{
  const ctx={dataRoot:root,eaiosRoot:root,hermesHome:root};const draft=saveNewsletterDraft(root,{subject:'Leadership'});vi.stubEnv('OPENAI_API_KEY','fixture');
  // A red central 16:9 region with blue strips at the top and bottom must crop, not stretch.
  const png=await sharp({create:{width:1920,height:1440,channels:3,background:'#0000ff'}}).composite([{input:await sharp({create:{width:1920,height:1080,channels:3,background:'#ff0000'}}).png().toBuffer(),top:180,left:0}]).png().toBuffer();
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]})));vi.stubGlobal('fetch',fetcher);
  const saved=await createNewsletterBanner(ctx,{id:draft.id,revision:draft.revision,prompt:'Leadership'});
  const image=socialStore(root,db=>db.prepare('SELECT data FROM images WHERE id=?').get(saved.bannerId)) as {data:Uint8Array};
  const {data,info}=await sharp(Buffer.from(image.data)).removeAlpha().raw().toBuffer({resolveWithObject:true});expect(info).toMatchObject({width:1920,height:1080});expect([...data.subarray(0,3)]).toEqual([255,0,0]);expect([...data.subarray(-3)]).toEqual([255,0,0]);
  fetcher.mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')}]})));
  await expect(createNewsletterBanner(ctx,{id:saved.id,revision:saved.revision,prompt:'Leadership'})).rejects.toThrow('Invalid banner response');
  expect(listNewsletterDrafts(root)[0]).toEqual(saved);
 }finally{rmSync(root,{recursive:true,force:true});}
});
