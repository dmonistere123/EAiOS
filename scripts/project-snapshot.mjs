#!/usr/bin/env node
/** Local Projects backup/restore. No installer or updater integration. */
import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,mkdirSync,chmodSync,renameSync,rmSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
// Receipts first, then knowledge: uploads precede receipts, so a saved receipt's
// source is present in the later knowledge snapshot. Sources are never deleted.
const files=['assistant-requests/requests.sqlite','projects.sqlite'];
async function copyDatabases(source,target){
 mkdirSync(target,{recursive:true,mode:0o700});
 for(const file of files){if(!existsSync(join(source,file)))continue;mkdirSync(dirname(join(target,file)),{recursive:true,mode:0o700});const db=new DatabaseSync(join(source,file),{readOnly:true});try{await backup(db,join(target,file));}finally{db.close();}chmodSync(join(target,file),0o600);const check=new DatabaseSync(join(target,file),{readOnly:true});try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Snapshot integrity check failed');}finally{check.close();}}
}
export async function projectSnapshot(mode,source,target){
 const from=resolve(source),to=resolve(target);if(existsSync(to))throw Error('Destination already exists; existing project data will never be overwritten.');
 if(!['backup','restore'].includes(mode)||!existsSync(join(from,'projects.sqlite')))throw Error('Expected a Projects directory containing projects.sqlite.');
 const temporary=to+'.pending-'+process.pid;if(existsSync(temporary))throw Error('Temporary destination exists');
 try{await copyDatabases(from,temporary);renameSync(temporary,to);}catch(e){rmSync(temporary,{recursive:true,force:true});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const [mode,source,target]=process.argv.slice(2);if(!mode||!source||!target)throw Error('Usage: node scripts/project-snapshot.mjs backup|restore SOURCE_PROJECTS_DIRECTORY NEW_DESTINATION');await projectSnapshot(mode,source,target);console.log('Projects snapshot completed and integrity checked.');}
