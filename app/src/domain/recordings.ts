/** Recording data is private to its server-authenticated owner. Times are seconds in the original audio. */
export interface TranscriptSegment { start:number; end:number; text:string }
export type RecordingState='uploading'|'saved'|'queued'|'transcribing'|'ready'|'failed';
export interface Recording {
 id:string; title:string; mimeType:string; createdAt:string; updatedAt:string;
 state:RecordingState; bytes:number; chunks:number; revision:number; transcriptRevision:number;
 segments:TranscriptSegment[]; duration:number; language:string; error:string;
 projectId:string|null; projectSourceId:string|null; projectRevision:number|null;
 summaryRequestId:string|null; summaryRevision:number|null;
}
export interface RecordingSession { owner:string; transcription:'local'; ready:boolean; setupMessage:string }
export const RECORDING_MAX_BYTES=256*1024*1024;
export const RECORDING_CHUNK_BYTES=4*1024*1024;
export const RECORDING_MAX_SECONDS=4*60*60;
export function recordingTime(value:number){const s=Math.max(0,Math.floor(value));return (s>=3600?Math.floor(s/3600)+':':'')+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
export function transcriptText(segments:TranscriptSegment[]){return segments.map(s=>`[${recordingTime(s.start)}] ${s.text}`).join('\n');}
export interface RecordingReply {
 id:string; kind:'summary'|'question'; text:string; response:string;
 state:'queued'|'sending'|'completed'|'failed'|'uncertain'; error:string;
 transcriptRevision:number; createdAt:string; model:string;
}
