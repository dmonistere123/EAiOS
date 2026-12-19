import {createHash} from 'node:crypto';
import type {IncomingMessage} from 'node:http';
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {RecordingError} from './recordingStore.ts';
export interface RecordingPolicy {origin:string;login:string}
export function recordingPolicy(root?:string):RecordingPolicy|null{
 let saved:{origin?:string;ownerLogin?:string}={};
 const dataRoot=root??process.env.EAIOS_DATA_ROOT??process.env.EAIOS_ROOT;
 const file=dataRoot?join(dataRoot,'recordings.local.json'):null;
 if(file&&existsSync(file)){
  const info=lstatSync(file);
  if(!info.isFile()||info.isSymbolicLink()||(info.mode&0o077)!==0||(process.getuid&&info.uid!==process.getuid()))throw new RecordingError(503,'Recording access settings must be private and owned by the service user.');
  saved=JSON.parse(readFileSync(file,'utf8'));
 }
 const origin=process.env.EAIOS_RECORDINGS_ORIGIN??saved.origin,login=process.env.EAIOS_RECORDINGS_OWNER_LOGIN??saved.ownerLogin;
 if(!origin||!login)return null;
 const url=new URL(origin);
 if(url.origin!==origin||url.protocol!=='https:'||!url.hostname.endsWith('.ts.net')||url.username||url.password||!login.trim())throw new RecordingError(503,'Private recording access is not configured correctly.');
 return {origin,login};
}
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
/** Tailscale Serve supplies identity over a loopback-only listener. No client-selected owner. */
export function recordingOwner(req:IncomingMessage,policy:RecordingPolicy){
 const origin=new URL(policy.origin),logins=req.headersDistinct['tailscale-user-login'];
 if(!loopback.has(req.socket.remoteAddress??'')||!loopback.has(req.socket.localAddress??'')||req.headers.host!==origin.host||logins?.length!==1||logins[0]!==policy.login)throw new RecordingError(401,'Open Recordings through your signed-in private 2EP address.');
 if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin!==undefined&&req.headers.origin!==policy.origin||!['GET','HEAD'].includes(req.method??'GET')&&req.headers.origin!==policy.origin)throw new RecordingError(403,'Use the signed-in 2EP origin.');
 return createHash('sha256').update(policy.login).digest('hex');
}
