import type {KeyContext} from './apiKeys.ts';
import {mailComposioRequest,verifyMailbox} from './mailRouting.ts';
import {scannerConfig} from './dcrScanner.ts';
import {DcrScannerStore} from './dcrScannerStore.ts';
import {insist} from './dcrStore.ts';
import {ProjectStore} from './projectStore.ts';
import {moduleConfig} from './modules.ts';
import {extractProjectDocument} from './projectExtraction.ts';
import {MAX_UPLOAD_BYTES} from '../src/domain/uploadLimits.ts';

/** Copy only sources attached to this finding. Individual failures are reported, not hidden. */
export async function importFindingSources(ctx:KeyContext,scanner:DcrScannerStore,input:Record<string,unknown>){
 insist(moduleConfig(ctx.dataRoot??ctx.eaiosRoot).enabled.includes('projects'),'Projects is not enabled.',409);
 const finding=input.recordId?undefined:scanner.findings().find(f=>f.id===input.id && f.revision===input.revision && f.state==='detected'&&!f.mergedInto);
 const record=input.recordId?scanner.store.record(String(input.recordId)):undefined;
 insist(finding||(record&&record.revision===input.revision),'This item changed. Refresh before importing its sources.',409);
 const sourceIds=finding?.sourceIds??[...new Set([...(record?.sourceIds??[]),...scanner.findings().filter(f=>f.state==='confirmed'&&f.recordId===record?.id).flatMap(f=>f.sourceIds)])];
 insist(typeof input.projectId==='string'&&/^[a-f0-9-]{36}$/i.test(input.projectId),'Invalid project.');
 const store=new ProjectStore(ctx.dataRoot??ctx.eaiosRoot),warnings:string[]=[];let imported=0;
 try{
  insist(store.get(input.projectId)&&!store.get(input.projectId)?.archivedAt,'Project unavailable.',404);
  for(const id of sourceIds){
   const source=scanner.store.source(id);
   try{const text=Buffer.from(source.text);store.addExtractedText(input.projectId,('DCR source '+source.id+'.txt'),source.text,text);imported++;}catch{warnings.push('A source excerpt could not be saved.');}
   if(!source.origin||!['received','sent'].includes(source.origin.kind))continue;
   try{
    const config=scannerConfig(ctx);const account=config?.accounts.find(a=>a.connectionId===source.origin?.accountId&&a.email.toLowerCase()===source.origin?.email?.toLowerCase());
    if(!account)throw Error('The source account is no longer enabled.');
    const identity=await verifyMailbox(ctx,account.connectionId);
    if(identity.provider!=='outlook'||identity.email.toLowerCase()!==account.email.toLowerCase()||identity.providerUserId!==account.providerUserId)throw Error('The source account could not be verified.');
    const base='https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(source.origin.externalId)+'/attachments';
    const endpoint=base+'?$top=100&$select=id,name,size,isInline';
    const response=await mailComposioRequest(ctx,'/api/v3.1/tools/execute/proxy',{connected_account_id:account.connectionId,endpoint,method:'GET',parameters:[{name:'Prefer',value:'IdType="ImmutableId"',type:'header'}]});
    if(response.status!==200||!Array.isArray(response.data?.value))throw Error('Attachments could not be retrieved.');
    if(response.data['@odata.nextLink'])warnings.push('Some attachments were not imported because the message has more than 100 attachments.');
    const files=response.data.value.filter((a:any)=>!a.isInline);
    if(files.length>25)warnings.push('Only the first 25 attachments were checked; review the original message for the rest.');
    for(const a of files.slice(0,25)){
     if(a.isInline)continue;
     const name=typeof a.name==='string'?a.name:'';
     if(!name||name.length>256||/[\\/\x00-\x1f]/.test(name)||typeof a.id!=='string'||!Number.isFinite(a.size)||a.size>MAX_UPLOAD_BYTES){warnings.push('An unsupported or oversized attachment was not imported.');continue;}
     try{const result=await mailComposioRequest(ctx,'/api/v3.1/tools/execute/proxy',{connected_account_id:account.connectionId,endpoint:base+'/'+encodeURIComponent(a.id),method:'GET',parameters:[{name:'Prefer',value:'IdType="ImmutableId"',type:'header'}]});const encoded=result.data?.contentBytes;if(result.status!==200||typeof encoded!=='string'||!encoded||encoded.length>Math.ceil(MAX_UPLOAD_BYTES/3)*4)throw Error();const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length>MAX_UPLOAD_BYTES||bytes.toString('base64')!==encoded)throw Error();let text:string;try{text=await extractProjectDocument(name,bytes);}catch{text=`Attachment ${name}. The original file is saved, but its contents could not be extracted for search.`;warnings.push(`${name} was saved, but its contents could not be indexed.`);}store.addExtractedText(input.projectId,name,text,bytes);imported++;}catch{warnings.push(`Could not import ${name}.`);}
    }
   }catch(e){warnings.push(e instanceof Error?e.message:'Attachments could not be retrieved.');}
  }
  return {imported,warnings};
 }finally{store.close();}
}
