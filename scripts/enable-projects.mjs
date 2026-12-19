#!/usr/bin/env node
/** Explicit Projects opt-in for an existing feature-containing application release. No base install, code update, or service restart. */
import {readFileSync,existsSync,lstatSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';import {resolve,join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {randomUUID} from 'node:crypto';
export function enableProjects(dataRoot,codeRoot){
 const root=resolve(dataRoot),code=resolve(codeRoot);if(!existsSync(root)||!lstatSync(root).isDirectory()||lstatSync(root).isSymbolicLink())throw Error('Use the existing installation data directory.');
 for(const file of ['app/src/components/BlockAgreements.tsx','app/src/components/ProjectTimeTracking.tsx','app/src/domain/timeBlocks.ts','install/modules/projects.json'])if(!existsSync(join(code,file)))throw Error('Install a release containing the Projects module code before activating it. This entry point does not update application code.');
 const manifest=JSON.parse(readFileSync(join(code,'install/modules/projects.json'),'utf8'));if(manifest.id!=='projects'||manifest.baseInstall!==false)throw Error('Invalid Projects module manifest.');
 const path=join(root,'modules.local.json');if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw Error('Module selection must be a regular local file.');
 const before=existsSync(path)?readFileSync(path,'utf8'):null,current=before?JSON.parse(before):{edition:'full',addons:[]};
 if(!['core','full'].includes(current.edition)||!Array.isArray(current.addons)||current.addons.some(x=>typeof x!=='string'))throw Error('Existing module configuration is invalid; no changes made.');
 if(current.addons.includes('projects'))return {changed:false};
 const backup=before===null?null:path+'.before-projects-'+Date.now();if(backup)writeFileSync(backup,before,{flag:'wx',mode:0o600});
 const temporary=path+'.pending-'+randomUUID(),next={...current,addons:[...current.addons,'projects']};
 try{writeFileSync(temporary,JSON.stringify(next,null,2)+'\n',{flag:'wx',mode:0o600});if((existsSync(path)?readFileSync(path,'utf8'):null)!==before)throw Error('Module choices changed during installation; retry after reviewing them.');renameSync(temporary,path);}finally{if(existsSync(temporary))unlinkSync(temporary);}
 return {changed:true,backup};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let root,code=resolve(dirname(fileURLToPath(import.meta.url)),'..');const args=process.argv.slice(2);
 for(let i=0;i<args.length;i++){if(args[i]==='--root')root=args[++i];else if(args[i]==='--code-root')code=args[++i];else throw Error('Usage: install-projects.sh --root DATA_ROOT [--code-root ACTIVE_RELEASE_ROOT]');}
 if(!root)throw Error('Specify the existing installation data root.');const r=enableProjects(root,code);console.log(r.changed?'Projects enabled explicitly; existing module choices and identities preserved.':'Projects is already enabled.');if(r.backup)console.log('Prior module choices: '+r.backup);
}
