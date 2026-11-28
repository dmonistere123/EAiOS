import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {MAX_UPLOAD_BYTES} from '../src/domain/uploadLimits.ts';
import {readNewsletterDraft,updateNewsletterDraft} from './newsletterStore.ts';
import {SocialError} from './socialStore.ts';
import type {NewsletterReferenceKind} from '../src/domain/newsletter.ts';
/** References stay on this box. Only banner generation sends them to the image provider. */
export async function changeNewsletterReference(root:string,input:Record<string,unknown>){
 const draft=readNewsletterDraft(root,input.id,input.revision);
 if(input.removeId!==undefined){return updateNewsletterDraft(root,draft.id,draft.revision,(current,db)=>{
  if(typeof input.removeId!=='string'||!current.references?.some(r=>r.id===input.removeId))throw new SocialError(404,'Reference not found in this issue.');
  db.prepare('DELETE FROM images WHERE id=?').run(input.removeId);
  return {...current,references:current.references.filter(r=>r.id!==input.removeId)};
 });}
 if((draft.references?.length??0)>=4)throw new SocialError(400,'Use up to four reference images per issue. Remove one to add another.');
 const {name,content,kind}=input;
 if(typeof name!=='string'||!name.trim()||name.length>256||typeof content!=='string'||content.length>Math.ceil(MAX_UPLOAD_BYTES/3)*4||!['headshot','example','reference'].includes(String(kind)))throw new SocialError(400,'Choose a PNG, JPEG or WebP image up to 20 MB.');
 const bytes=Buffer.from(content,'base64');if(!bytes.length||bytes.length>MAX_UPLOAD_BYTES||bytes.toString('base64')!==content)throw new SocialError(400,'Choose a nonempty image up to 20 MB.');
 let png:Buffer;
 try{const image=sharp(bytes,{limitInputPixels:100_000_000});const meta=await image.metadata();if(!['png','jpeg','webp'].includes(meta.format??'')||(meta.pages??1)>1)throw Error();png=await image.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).png().toBuffer();if(png.length>14_000_000)throw Error();}
 catch{throw new SocialError(400,'This image could not be read. Use a still PNG, JPEG or WebP image up to 20 MB and 100 megapixels.');}
 return updateNewsletterDraft(root,draft.id,draft.revision,(current,db)=>{
  const id=randomUUID();db.prepare('INSERT INTO images(id,data) VALUES(?,?)').run(id,png);
  return {...current,references:[...(current.references??[]),{id,name,kind:kind as NewsletterReferenceKind,originalBytes:bytes.length}]};
 });
}
