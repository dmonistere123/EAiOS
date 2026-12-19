#!/usr/bin/env node
/** Explicit private recording enrollment. Existing owner/origin settings are preserved. */
import {existsSync,mkdirSync,openSync,writeFileSync,closeSync,lstatSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
export function configureRecordings(root,origin,ownerLogin){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||!url.hostname.endsWith('.ts.net')||url.username||url.password||typeof ownerLogin!=='string'||!ownerLogin.trim()||ownerLogin.length>320||/[\x00-\x1f]/.test(ownerLogin))throw new Error('Use an exact private HTTPS Tailscale origin and the executive Tailscale login.');
 mkdirSync(root,{recursive:true});const file=join(root,'recordings.local.json');
 if(existsSync(file)){const info=lstatSync(file);if(!info.isFile()||info.isSymbolicLink()||(info.mode&0o077)!==0)throw new Error('Existing recording access settings must be a private regular file.');return false;}
 const fd=openSync(file,'wx',0o600);try{writeFileSync(fd,JSON.stringify({schemaVersion:1,origin,ownerLogin:ownerLogin.trim()},null,2)+'\n');}finally{closeSync(fd);}return true;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,origin,login]=process.argv.slice(2);if(!root||!origin||!login)throw new Error('Usage: configure-recordings.mjs DATA_ROOT PRIVATE_HTTPS_ORIGIN EXECUTIVE_TAILSCALE_LOGIN');
 console.log(configureRecordings(resolve(root),origin,login)?'Private recording access configured.':'Existing recording access preserved.');
}
