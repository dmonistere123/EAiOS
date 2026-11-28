import type {NewsletterDraft,NewsletterReferenceKind} from '../domain/newsletter';
import {MAX_UPLOAD_BYTES} from '../domain/uploadLimits';
async function request<T>(path:string,body?:unknown):Promise<T>{
 const response=await fetch('/api/social/newsletter/'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({error:'Newsletter unavailable.'}));if(!response.ok)throw new Error(data.error??'Newsletter unavailable.');return data;
}
export const newsletter={
 list:()=>request<NewsletterDraft[]>('drafts'),
 save:(body:unknown)=>request<NewsletterDraft>('drafts',body),
 generate:(subject:string,notes:string)=>request<{headline:string;article:string}>('generate',{subject,notes}),
 banner:(draft:NewsletterDraft,prompt:string)=>request<NewsletterDraft>('banner',{id:draft.id,revision:draft.revision,prompt}),
 discuss:(draft:NewsletterDraft,prompt:string)=>request<NewsletterDraft>('discuss',{id:draft.id,revision:draft.revision,prompt}),
 apply:(draft:NewsletterDraft,turnId:string)=>request<NewsletterDraft>('apply',{id:draft.id,revision:draft.revision,turnId}),
 removeReference:(draft:NewsletterDraft,removeId:string)=>request<NewsletterDraft>('references',{id:draft.id,revision:draft.revision,removeId}),
 uploadReference:async(draft:NewsletterDraft,file:File,kind:NewsletterReferenceKind)=>{
  if(!file.size||file.size>MAX_UPLOAD_BYTES||!(/\.(png|jpe?g|webp)$/i.test(file.name)||['image/png','image/jpeg','image/webp'].includes(file.type)))throw new Error(`${file.name}: choose a PNG, JPEG or WebP image up to 20 MB.`);
  const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');reader.onerror=()=>reject(new Error('Could not read '+file.name));reader.readAsDataURL(file);});
  return request<NewsletterDraft>('references',{id:draft.id,revision:draft.revision,name:file.name,kind,content});
 }
};
