import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {usePageRail} from '../state/rail';
import {useVoice} from '../hooks/useVoice';
import {newsletter} from '../adapters/newsletter';
import type {NewsletterDraft as Draft,NewsletterReferenceKind} from '../domain/newsletter';
import {MAX_UPLOAD_BYTES} from '../domain/uploadLimits';
const button='rounded-lg border border-edge px-3 py-2 text-sm hover:border-signal/50 disabled:opacity-50';
const field='mt-1 block w-full rounded-lg border border-edge bg-canvas p-3 text-sm';
const kindLabels={headshot:'Headshot / person',example:'Banner example / style',reference:'Other reference image'};
function PendingReference({file}:{file:File}){
 const [url,setUrl]=useState('');useEffect(()=>{const value=URL.createObjectURL(file);setUrl(value);return()=>URL.revokeObjectURL(value);},[file]);
 return <div className="rounded-lg border border-edge p-2">{url&&<img className="h-28 w-full rounded object-contain" src={url} alt={'Uploading '+file.name}/>}<p className="break-words text-xs">{file.name}</p><p className="text-xs text-signal">Uploading…</p></div>;
}
export default function Newsletter(){
 const [rows,setRows]=useState<Draft[]>([]),[current,setCurrent]=useState<Draft|null>(null),[subject,setSubject]=useState(''),[notes,setNotes]=useState(''),[headline,setHeadline]=useState(''),[article,setArticle]=useState(''),[banner,setBanner]=useState(''),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const [instruction,setInstruction]=useState(''),[referenceKind,setReferenceKind]=useState<NewsletterReferenceKind>('headshot'),[pendingFiles,setPendingFiles]=useState<File[]>([]),[bannerError,setBannerError]=useState('');
 const busyRef=useRef(false),inputRef=useRef<HTMLInputElement>(null),discussionRef=useRef<HTMLDivElement>(null);
 const voice=useVoice(setInstruction,setInstruction);
 useEffect(()=>{const node=discussionRef.current;if(node)node.scrollTo({top:node.scrollHeight});},[current?.id,current?.discussion?.length]);
 const refresh=useCallback(async()=>{setRows(await newsletter.list());},[]);
 useEffect(()=>{void refresh().catch(()=>setError('Could not load newsletter drafts.'));},[refresh]);
 const dirty=current?subject!==current.subject||notes!==current.notes||headline!==current.headline||article!==current.article||banner!==current.bannerDirection:!!(subject||notes||headline||article||banner);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty||busy){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,busy]);
 function acceptSaved(d:Draft){setCurrent(d);setRows(previous=>[d,...previous.filter(r=>r.id!==d.id)]);return d;}
 function load(d:Draft){acceptSaved(d);setSubject(d.subject);setNotes(d.notes);setHeadline(d.headline);setArticle(d.article);setBanner(d.bannerDirection);setInstruction('');setStatus('');setBannerError('');}
 async function persist(){return acceptSaved(await newsletter.save({...(current?{id:current.id,revision:current.revision}:{}),subject:subject.trim()||'Untitled newsletter',notes,headline,article,bannerDirection:banner}));}
 async function ensureSaved(){return !current||dirty?persist():current;}
 async function run(action:()=>Promise<void>){if(busyRef.current)return;busyRef.current=true;setBusy(true);setError('');setStatus('');voice.cancelListening(false);try{await action();}catch(e){setError(e instanceof Error?e.message:'Could not complete this request.');}finally{busyRef.current=false;setBusy(false);}}
 async function open(d:Draft|null){await run(async()=>{let saved=current;if(dirty)saved=await persist();if(d)load(saved?.id===d.id?saved:d);else{setCurrent(null);setSubject('');setNotes('');setHeadline('');setArticle('');setBanner('');setInstruction('');setBannerError('');setStatus('New issue ready.');}});}
 const rail=useMemo(()=>[{key:'newsletter',title:'Newsletter drafts',count:rows.length,node:<div className="space-y-2">{rows.map(d=><button key={d.id} disabled={busy} onClick={()=>void open(d)} className="block w-full rounded-lg p-2 text-left text-sm hover:bg-canvas-overlay">{d.headline||d.subject}</button>)}{!rows.length&&<p className="text-xs text-ink-dim">No saved drafts yet.</p>}</div>}],[rows,busy,current,subject,notes,headline,article,banner]);usePageRail(rail);
 async function upload(files:File[]){
  if(!files.length)return;
  setBannerError('');
  if(files.length+(current?.references?.length??0)>4){setBannerError('Use up to four reference images per issue. Remove one to add another.');return;}
  const invalid=files.find(f=>!f.size||f.size>MAX_UPLOAD_BYTES||!(/\.(png|jpe?g|webp)$/i.test(f.name)||['image/png','image/jpeg','image/webp'].includes(f.type)));
  if(invalid){setBannerError(`${invalid.name}: choose a PNG, JPEG or WebP image up to 20 MB. Your saved references are still here.`);return;}
  await run(async()=>{setPendingFiles(files);let count=0;
   try{let saved=await ensureSaved();for(const file of files){saved=acceptSaved(await newsletter.uploadReference(saved,file,referenceKind));count++;setPendingFiles(remaining=>remaining.filter(f=>f!==file));}setStatus(`${count} reference ${count===1?'image':'images'} saved with this issue.`);}
   catch(e){setBannerError(`${count?`${count} images saved. `:''}${e instanceof Error?e.message:'Image upload failed.'}`);}
   finally{setPendingFiles([]);}
  });
 }
 async function ask(){await run(async()=>{const saved=await ensureSaved();acceptSaved(await newsletter.discuss(saved,instruction));setInstruction('');setStatus('Ally replied. Review any suggested revision before applying it.');});}
 async function apply(turnId:string){await run(async()=>{const saved=await ensureSaved();const updated=acceptSaved(await newsletter.apply(saved,turnId));setHeadline(updated.headline);setArticle(updated.article);setStatus('Revision applied and saved. You can keep editing the article.');});}
 return <div className="min-w-0 space-y-4">
  <div><p className="text-xs uppercase tracking-wider text-ink-faint">The App Stack / Social Media / LinkedIn Newsletter</p><h1 className="text-2xl font-semibold">LinkedIn Newsletter</h1><button className={button+' mt-2'} disabled={busy} onClick={()=>void open(null)}>New issue</button><p className="text-sm text-ink-dim">Develop an issue with Ally, then review and schedule it on LinkedIn.</p></div>
  {error&&<p role="alert" className="text-risk">{error}</p>}{status&&<p role="status" className="text-signal">{status}</p>}{busy&&<p role="status" className="text-sm text-ink-dim">Working…</p>}
  <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-edge bg-surface p-4">
   <h2 className="font-semibold">Give Ally your direction</h2>
   <label className="text-sm">Subject<input className={field} value={subject} onChange={e=>setSubject(e.target.value)} maxLength={1000}/></label>
   <label className="text-sm">Your notes and reference material<textarea aria-label="Your notes and reference material" className={field} value={notes} onChange={e=>setNotes(e.target.value)} rows={4} maxLength={24000}/></label>
   <div><button className={button} disabled={busy||!subject.trim()} onClick={()=>void run(async()=>{if(dirty)await persist();const result=await newsletter.generate(subject,notes);setHeadline(result.headline);setArticle(result.article);setStatus('Version 1 is ready to edit. Save to keep it.');})}>Create Version 1</button></div>
  </fieldset>
  <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-edge bg-surface p-4">
   <h2 className="font-semibold">Review and edit</h2>
   <label className="text-sm">Headline<input className={field} value={headline} onChange={e=>setHeadline(e.target.value)} maxLength={300}/></label>
   <label className="text-sm">Article<textarea aria-label="Article" className={field+' resize-y whitespace-pre-wrap break-words'} value={article} onChange={e=>setArticle(e.target.value)} rows={15} maxLength={60000}/></label>
   <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||!subject.trim()} onClick={()=>void run(async()=>{await persist();setStatus('Draft saved.');})}>Save draft</button><button className={button} disabled={!article} onClick={()=>void navigator.clipboard.writeText([headline,article].filter(Boolean).join('\n\n')).then(()=>setStatus('Copied for LinkedIn.')).catch(()=>setError('Copy unavailable; select the article text manually.'))}>Copy for LinkedIn</button><a className={button} href="https://www.linkedin.com/newsletters/enhanced-performance-7270550165428621312/" target="_blank" rel="noreferrer">Open Enhanced Performance</a></div>
  </fieldset>
  <section className="space-y-3 rounded-xl border border-edge bg-surface p-4" aria-label="Article discussion">
   <h2 className="font-semibold">Refine this article with Ally</h2><p className="text-sm text-ink-dim">Ask questions or request changes. Ally uses the article above, including your latest edits. Suggested revisions wait for you to apply them.</p>
   {!!current?.discussion?.length&&<div ref={discussionRef} className="max-h-96 space-y-4 overflow-y-auto" aria-label="Newsletter discussion history">{current.discussion.map(t=><article key={t.id} className="space-y-2 rounded-lg bg-canvas p-3 text-sm"><p className="whitespace-pre-wrap break-words"><strong>You:</strong> {t.prompt}</p><p className="whitespace-pre-wrap break-words"><strong>Ally:</strong> {t.reply}</p>{t.proposal&&<details><summary className="cursor-pointer text-signal">{t.applied?'Applied revision':'Review suggested revision'}</summary><h3 className="mt-3 font-semibold">{t.proposal.headline}</h3><p className="mt-2 whitespace-pre-wrap break-words">{t.proposal.article}</p>{!t.applied&&<button className={button+' mt-3'} disabled={busy} onClick={()=>void apply(t.id)}>Apply revision</button>}</details>}</article>)}</div>}
   <fieldset disabled={busy} className="space-y-2"><label className="text-sm">Message Ally<textarea aria-label="Message Ally about this article" className={field+' resize-y'} rows={3} maxLength={4000} value={instruction} onChange={e=>setInstruction(e.target.value)} placeholder="Make the opening stronger, shorten the conclusion, or suggest a better headline…"/></label><div className="flex flex-wrap gap-2"><button className={button+' bg-signal/10'} disabled={busy||!article.trim()||!instruction.trim()||voice.listening} onClick={()=>void ask()}>Ask Ally</button><button className={button} disabled={!voice.supported||busy} onClick={()=>voice.listening?voice.stopListening():voice.startListening()}>{voice.listening?'Stop dictation':'Dictate request'}</button></div>{!article.trim()&&<p className="text-xs text-ink-dim">Create or enter an article to begin.</p>}{!voice.supported&&<p className="text-xs text-ink-dim">Voice dictation is unavailable in this browser; you can type your request.</p>}{voice.error&&<p role="alert" className="text-xs text-risk">{voice.error}</p>}</fieldset>
  </section>
  <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-edge bg-surface p-4">
   <h2 className="font-semibold">Create the banner</h2><p className="text-sm text-ink-dim">New banners download as 1920 × 1080 PNG images (16:9). Create a new banner to apply this format to an older issue.</p><label className="text-sm">Banner direction<textarea aria-label="Banner direction" className={field} value={banner} onChange={e=>setBanner(e.target.value)} rows={3} maxLength={4000} placeholder="Use my headshot on the right and the example’s blue-and-gold style. Leave space for the headline."/></label>
   <div className="space-y-3 rounded-lg border border-dashed border-edge p-3"><h3 className="text-sm font-semibold">Reference images</h3><p className="text-xs text-ink-dim">Upload your headshot, banner examples, or other visual references. Up to four PNG, JPEG or WebP images, 20 MB each. References are saved with this issue and sent to the image provider when you create the banner.</p>
    <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Use new images as<select aria-label="Reference image purpose" className={field} value={referenceKind} onChange={e=>setReferenceKind(e.target.value as NewsletterReferenceKind)}>{Object.entries(kindLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label><button type="button" className={button} disabled={busy||(current?.references?.length??0)>=4} onClick={()=>inputRef.current?.click()}>Upload reference images</button></div>
    <input ref={inputRef} type="file" aria-label="Banner reference images" multiple accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" className="hidden" onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void upload(files);}}/>
    {bannerError&&<p role="alert" className="text-sm text-risk">{bannerError}</p>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{current?.references?.map((r,i)=><div className="space-y-1 rounded-lg border border-edge bg-canvas p-2" key={r.id}><a href={'/api/social/images/'+r.id} target="_blank" rel="noreferrer"><img className="h-28 w-full rounded object-contain" src={'/api/social/images/'+r.id} alt={'Reference '+(i+1)+': '+r.name}/></a><p className="break-words text-xs">{i+1}. {r.name}</p><p className="text-xs text-ink-dim">{kindLabels[r.kind]} · Saved</p><button className="text-xs text-signal" aria-label={'Remove '+r.name} onClick={()=>void run(async()=>{const saved=await ensureSaved();acceptSaved(await newsletter.removeReference(saved,r.id));setBannerError('');setStatus('Reference removed from this issue.');})}>Remove</button></div>)}{pendingFiles.map((file,i)=><PendingReference key={i+file.name} file={file}/>)}</div>
    {!current?.references?.length&&!pendingFiles.length&&<p className="text-xs text-ink-faint">No reference images added yet. Your uploads will appear here.</p>}
   </div>
   <div><button className={button} disabled={busy||!banner.trim()} onClick={()=>void run(async()=>{const saved=await ensureSaved();acceptSaved(await newsletter.banner(saved,banner));setStatus('1920 × 1080 banner created. Review it before using it.');})}>Create banner</button></div>
   {current?.bannerId&&<div><img className="aspect-video w-full max-w-xl rounded bg-canvas object-contain" src={'/api/social/images/'+current.bannerId} alt="Generated newsletter banner"/><a className="text-sm text-signal" href={'/api/social/images/'+current.bannerId} download="newsletter-banner.png">Download banner</a></div>}
   <p className="text-xs text-ink-dim">Publishing and scheduling in LinkedIn are not connected. Review the article and banner before transferring them to LinkedIn.</p>
  </fieldset>
 </div>;
}
