// @vitest-environment node
import sharp from 'sharp';
import {afterEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveNewsletterDraft,listNewsletterDrafts} from '../../server/newsletterStore';
import {changeNewsletterReference} from '../../server/newsletterReferences';
import {discussNewsletter,applyNewsletterRevision} from '../../server/newsletterDiscussion';
import {createNewsletterBanner} from '../../server/newsletterBanner';
import {socialStore} from '../../server/socialStore';
const roots:string[]=[];
function setup(){const root=mkdtempSync(join(tmpdir(),'newsletter-refine-'));roots.push(root);return {root,ctx:{eaiosRoot:root,dataRoot:root,hermesHome:root},draft:saveNewsletterDraft(root,{subject:'Leadership',headline:'Original headline',article:'Original article with a manually edited ending.',bannerDirection:'Blue editorial banner'})};}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true});});
const png=()=>sharp({create:{width:100,height:100,channels:3,background:'#123456'}}).png().toBuffer();
const response=(value:unknown)=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]}));
it('keeps 20 MB image references with the issue, validates before saving, and uses headshot/style guidance only on generation',async()=>{
 const {root,ctx,draft}=setup();const image=await png();const fullSize=Buffer.concat([image,Buffer.alloc(20_000_000-image.length)]);
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
 const headshot=await changeNewsletterReference(root,{id:draft.id,revision:draft.revision,name:'headshot.png',kind:'headshot',content:fullSize.toString('base64')});
 expect(headshot.references).toMatchObject([{name:'headshot.png',kind:'headshot',originalBytes:20_000_000}]);expect(fetcher).not.toHaveBeenCalled();
 const example=await changeNewsletterReference(root,{id:draft.id,revision:headshot.revision,name:'example.png',kind:'example',content:image.toString('base64')});
 const edited=saveNewsletterDraft(root,{...example,notes:'New notes'});expect(listNewsletterDrafts(root)[0].references).toEqual(example.references);
 await expect(changeNewsletterReference(root,{id:draft.id,revision:edited.revision,name:'bad.png',kind:'headshot',content:Buffer.from('bad').toString('base64')})).rejects.toThrow(/could not be read/);
 expect(listNewsletterDrafts(root)[0].references).toHaveLength(2);
 const other=saveNewsletterDraft(root,{subject:'Other issue'});await expect(changeNewsletterReference(root,{id:other.id,revision:other.revision,removeId:edited.references![0].id})).rejects.toThrow(/not found/);
 vi.stubEnv('OPENAI_API_KEY','fixture');fetcher.mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image.toString('base64')}]})));
 const generated=await createNewsletterBanner(ctx,{id:draft.id,revision:edited.revision,prompt:'Use the headshot and style example'});
 expect(fetcher).toHaveBeenCalledOnce();expect(String(fetcher.mock.calls[0][0])).toContain('/images/edits');const sent=JSON.parse(fetcher.mock.calls[0][1].body);expect(sent.images).toHaveLength(2);expect(sent.prompt).toContain('preserve this person');expect(sent.prompt).toContain('banner example');expect(generated.references).toHaveLength(2);
 const removed=await changeNewsletterReference(root,{id:draft.id,revision:generated.revision,removeId:generated.references![0].id});expect(removed.references).toHaveLength(1);expect(removed.bannerId).toBe(generated.bannerId);
 expect(socialStore(root,db=>db.prepare('SELECT id FROM images WHERE id=?').get(generated.references![0].id))).toBeUndefined();
},15000);
it('keeps the current article until Apply and grounds follow-ups in the saved edits and discussion',async()=>{
 const {root,ctx,draft}=setup();vi.stubEnv('OPENROUTER_API_KEY','fixture');const fetcher=vi.fn().mockResolvedValueOnce(response({reply:'I tightened the opening.',proposal:{headline:'Better headline',article:'Tighter article with the manually edited ending.'}})).mockResolvedValueOnce(response({reply:'The ending supports your central point.',proposal:null}));vi.stubGlobal('fetch',fetcher);
 const discussed=await discussNewsletter(ctx,{id:draft.id,revision:draft.revision,prompt:'Tighten the opening; preserve my ending.'});expect(discussed.article).toBe(draft.article);expect(discussed.discussion?.[0].proposal?.article).toContain('manually edited ending');
 const sent=JSON.parse(fetcher.mock.calls[0][1].body);expect(JSON.parse(sent.messages[1].content).currentArticle.article).toBe(draft.article);
 const applied=applyNewsletterRevision(root,{id:draft.id,revision:discussed.revision,turnId:discussed.discussion![0].id});expect(applied.article).toBe('Tighter article with the manually edited ending.');expect(applied.discussion![0].applied).toBe(true);
 const followup=await discussNewsletter(ctx,{id:draft.id,revision:applied.revision,prompt:'Why did you keep the ending?'});expect(followup.article).toBe(applied.article);expect(followup.discussion).toHaveLength(2);
 const second=JSON.parse(JSON.parse(fetcher.mock.calls[1][1].body).messages[1].content);expect(second.currentArticle.article).toBe(applied.article);expect(second.recentDiscussion[0].request).toContain('Tighten');
 expect(listNewsletterDrafts(root)[0].discussion).toHaveLength(2);
});
it('refuses stale proposals and concurrent provider results without overwriting manual edits',async()=>{
 const {root,ctx,draft}=setup();vi.stubEnv('OPENROUTER_API_KEY','fixture');const fetcher=vi.fn().mockResolvedValueOnce(response({reply:'Suggested changes.',proposal:{headline:'New',article:'Suggested'}}));vi.stubGlobal('fetch',fetcher);
 const suggested=await discussNewsletter(ctx,{id:draft.id,revision:draft.revision,prompt:'Shorten it'});
 const manual=saveNewsletterDraft(root,{...suggested,article:'My newer manual edit'});
 expect(()=>applyNewsletterRevision(root,{id:draft.id,revision:manual.revision,turnId:suggested.discussion![0].id})).toThrow(/article has changed/);
 fetcher.mockImplementationOnce(async()=>{saveNewsletterDraft(root,{...manual,article:'Edited in another tab'});return response({reply:'A reply',proposal:null});});
 await expect(discussNewsletter(ctx,{id:draft.id,revision:manual.revision,prompt:'Explain the opening'})).rejects.toThrow(/changed/);expect(listNewsletterDrafts(root)[0].article).toBe('Edited in another tab');
});
it('rejects malformed and incomplete writer responses without changing the article or history',async()=>{
 const {root,ctx,draft}=setup();vi.stubEnv('OPENROUTER_API_KEY','fixture');vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({reply:'Here is a change',proposal:{headline:'New',article:''}})));
 await expect(discussNewsletter(ctx,{id:draft.id,revision:draft.revision,prompt:'Rewrite'})).rejects.toThrow(/incomplete revision/);expect(listNewsletterDrafts(root)[0]).toEqual(draft);
});
