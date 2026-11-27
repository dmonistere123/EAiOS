import {SocialError} from './socialStore.ts';
export async function newsletterJson(response:Response,limit:number):Promise<unknown>{
 const reader=response.body?.getReader();if(!reader)throw new SocialError(502,'Empty generation response.');
 const chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit)throw new SocialError(502,'Generation response is too large.');chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
