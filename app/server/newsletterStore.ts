import {randomUUID} from 'node:crypto';
import {socialStore, SocialError} from './socialStore.ts';

export interface NewsletterDraft {id:string;revision:number;subject:string;headline:string;article:string;notes:string;bannerDirection:string;bannerId?:string;createdAt:string;updatedAt:string;}
const table=(db:import('node:sqlite').DatabaseSync)=>db.exec('CREATE TABLE IF NOT EXISTS newsletter_drafts (id TEXT PRIMARY KEY, body TEXT NOT NULL)');
function field(value:unknown,max:number,label:string,required=false):string {
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new SocialError(400,`Invalid ${label}.`);
 return value;
}
export function listNewsletterDrafts(root:string):NewsletterDraft[]{return socialStore(root,db=>{table(db);return (db.prepare('SELECT body FROM newsletter_drafts ORDER BY rowid DESC').all() as {body:string}[]).map(x=>JSON.parse(x.body));});}
export function saveNewsletterDraft(root:string,input:Record<string,unknown>):NewsletterDraft {
 return socialStore(root,db=>{table(db);let prior:NewsletterDraft|undefined;
  if(input.id!==undefined){if(typeof input.id!=='string'||!/^[a-f0-9-]{36}$/i.test(input.id))throw new SocialError(400,'Invalid draft ID.');const row=db.prepare('SELECT body FROM newsletter_drafts WHERE id=?').get(input.id) as {body:string}|undefined;if(!row)throw new SocialError(404,'Draft not found.');prior=JSON.parse(row.body);if(input.revision!==prior!.revision)throw new SocialError(409,'This draft changed. Refresh before saving.');}
  const now=new Date().toISOString();const value:NewsletterDraft={id:prior?.id??randomUUID(),revision:(prior?.revision??0)+1,subject:field(input.subject,1000,'subject',true),headline:field(input.headline??'',300,'headline'),article:field(input.article??'',60000,'article'),notes:field(input.notes??'',24000,'notes'),bannerDirection:field(input.bannerDirection??'',4000,'banner direction'),...(prior?.bannerId?{bannerId:prior.bannerId}:{}),createdAt:prior?.createdAt??now,updatedAt:now};
  db.prepare('INSERT INTO newsletter_drafts (id,body) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(value.id,JSON.stringify(value));return value;
 });
}
