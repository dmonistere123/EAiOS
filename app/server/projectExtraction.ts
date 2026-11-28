import {MAX_UPLOAD_BYTES,MAX_PROJECT_TEXT_CHARS} from '../src/domain/uploadLimits.ts';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
/** Extract in a bounded child process; bytes and private content never appear in arguments. */
export function extractProjectDocument(name:string,bytes:Buffer):Promise<string>{
 if(bytes.length>MAX_UPLOAD_BYTES||!bytes.length||name.length>256||!name.trim())return Promise.reject(new Error('Invalid file'));
 const script=fileURLToPath(new URL('./project_extract.py',import.meta.url));
 return new Promise((resolve,reject)=>{
  const child=spawn('python3',[script],{stdio:['pipe','pipe','pipe']});let output='',error='',finished=false;
  const timer=setTimeout(()=>child.kill('SIGKILL'),120000);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',(b:string)=>{output+=b;if(output.length>MAX_PROJECT_TEXT_CHARS*6+1000)child.kill('SIGKILL');});
  child.stderr.on('data',(b:Buffer)=>{if(error.length<1000)error+=b.toString();});
  child.on('error',()=>{if(!finished){finished=true;clearTimeout(timer);reject(new Error('Document extraction unavailable.'));}});
  child.on('close',code=>{if(finished)return;finished=true;clearTimeout(timer);if(code!==0){reject(new Error('Could not extract searchable text from this file.'));return;}try{const value=JSON.parse(output);if(typeof value.text!=='string'||!value.text)throw Error();resolve(value.text);}catch{reject(new Error('Document extraction failed.'));}});
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({name,content:bytes.toString('base64')}));
 });
}
