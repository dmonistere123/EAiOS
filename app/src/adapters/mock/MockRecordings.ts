import type {Recording,RecordingReply} from '../../domain/recordings';
import type {liveRecordings} from '../recordings';
const id='00000000-0000-4000-8000-000000000001';
let meeting:Recording={id,title:'Leadership check-in',mimeType:'audio/webm',createdAt:'2026-12-19T09:00:00-06:00',updatedAt:'2026-12-19T09:25:00-06:00',state:'ready',bytes:3024000,chunks:12,revision:2,transcriptRevision:1,duration:25*60,language:'en',error:'',projectId:null,projectSourceId:null,projectRevision:null,summaryRequestId:null,summaryRevision:null,segments:[
 {start:12,end:24,text:'Let’s focus on the pilot experience this week. The mobile layout is ready for testing.'},
 {start:85,end:102,text:'We agreed to start with meeting recording before introducing office members. We need to review a transcript before sharing it.'},
 {start:227,end:244,text:'Alex will collect feedback from the pilot group on Friday. The next pilot date is still an open question.'},
]};
const replies:RecordingReply[]=[];
const unavailable=async()=>{throw new Error('Recording and uploads are disabled in the sample preview.');};
export const mockRecordings:typeof liveRecordings={
 session:async()=>({owner:'preview',transcription:'local',ready:true,setupMessage:'Sample preview — no audio is recorded or sent.',assistantReady:true,assistantModel:'Sample response',assistantProvider:'Preview'}),
 list:async()=>[{...meeting}],get:async()=>({...meeting,segments:meeting.segments.map(s=>({...s}))}),
 create:unavailable,chunk:unavailable,complete:unavailable,transcribe:unavailable,
 edit:async(_id,revision,patch)=>{if(revision!==meeting.revision)throw Error('Reload before editing.');meeting={...meeting,...patch,revision:revision+1,transcriptRevision:meeting.transcriptRevision+(patch.segments?1:0)};return meeting;},
 remove:unavailable,projects:async()=>[],link:unavailable,
 replies:async()=>[...replies],ask:async(_id,requestId,kind,text,revision)=>{const r:RecordingReply={id:requestId,kind,text:text||'Summarize this meeting',response:kind==='summary'?'Summary\nThe team reviewed the mobile pilot and agreed to build meeting recording next. [01:25]\n\nDecisions\nStart with recording, then office access. Review transcripts before sharing. [01:25]\n\nProposed action items\nAlex — collect the pilot group’s feedback on Friday. [03:47]\n\nOpen questions\nThe next pilot date has not been set. [03:47]':'Sample answer: the next pilot date is still open. [03:47]',state:'completed',error:'',transcriptRevision:revision,createdAt:new Date().toISOString(),model:'Preview'};replies.push(r);if(kind==='summary')meeting={...meeting,summaryRequestId:r.id,summaryRevision:revision};return r;},
 audioUrl:()=>'',transcriptUrl:()=>'',
};
