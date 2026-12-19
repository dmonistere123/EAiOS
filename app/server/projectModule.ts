import type {IncomingMessage,ServerResponse} from 'node:http';
import {readFileSync,existsSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {moduleConfig} from './modules.ts';
import {enableProjects} from '../../scripts/enable-projects.mjs';
import type {ApiContext} from './httpApi.ts';
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
function privateRequest(req:IncomingMessage){
 const host=req.headers.host,login=req.headersDistinct['tailscale-user-login'];
 if(!loopback.has(req.socket.remoteAddress??'')||!loopback.has(req.socket.localAddress??'')||!host||!login||login.length!==1||!login[0].trim())return false;
 try{const origin=new URL('https://'+host);return origin.host===host&&origin.hostname.endsWith('.ts.net')&&req.headers['sec-fetch-site']!=='cross-site'&&(!req.headers.origin||req.headers.origin===origin.origin)&&(['GET','HEAD'].includes(req.method??'GET')||req.headers.origin===origin.origin);}catch{return false;}
}
function revision(root:string){const file=join(root,'modules.local.json');if(!existsSync(file))return 'absent';const st=lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>1024*1024)throw Error('Module configuration is unavailable.');return createHash('sha256').update(readFileSync(file)).digest('hex');}
export async function handleProjectModule(req:IncomingMessage,res:ServerResponse,ctx:ApiContext,readBody:(r:IncomingMessage,n:number)=>Promise<Record<string,unknown>>){
 if(new URL(req.url??'/','http://localhost').pathname!=='/api/modules/projects')return false;
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const send=(status:number,value:unknown)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
 const root=ctx.dataRoot??ctx.eaiosRoot;
 try{
  const current=moduleConfig(root),version=revision(root);
  if(req.method==='GET'){send(200,{enabled:current.enabled.includes('projects'),canEnable:privateRequest(req),revision:version});return true;}
  if(req.method!=='POST'){send(405,{error:'Method not supported.'});return true;}
  if(!privateRequest(req)||!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')){send(403,{error:'Enable Projects through your signed-in private HTTPS 2EP address.'});return true;}
  const body=await readBody(req,2048);
  if(body.confirm!==true||body.revision!==version){send(409,{error:'Review the current module settings before enabling Projects.'});return true;}
  const result=enableProjects(root,ctx.eaiosRoot);
  send(200,{enabled:true,changed:result.changed});
 }catch{send(503,{error:'Projects could not be enabled. Existing module settings were retained.'});}
 return true;
}
