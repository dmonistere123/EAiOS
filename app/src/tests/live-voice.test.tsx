import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { LiveVoice, voicePrompt } from '../components/LiveVoice';
import { hermes } from '../adapters';
vi.mock('../adapters',()=>({hermes:{createAssistantRequest:vi.fn(),listAssistantRequests:vi.fn()}}));
const mocks=vi.hoisted(()=>({handlers:null as any,speak:vi.fn(),dispose:vi.fn(),start:vi.fn(),status:vi.fn(),mute:vi.fn()}));
vi.mock('../lib/voiceLive',()=>({fetchVoiceLiveStatus:mocks.status,toLiveHistory:(v:unknown)=>v,VoiceLiveSession:class {constructor(h:unknown){mocks.handlers=h;}start=mocks.start;speak=mocks.speak;dispose=mocks.dispose;setMuted=mocks.mute;think=vi.fn();instruct=vi.fn();}}));
const fragment={speaker:'user' as const,text:'Prepare a reply for approval',startMs:0,endMs:1};
const row={id:'r1',text:fragment.text,state:'completed' as const,response:'A draft is ready for approval.',progress:'',revision:1,createdAt:'2026-11-07',updatedAt:'2026-11-07',conversationId:'c1'};
beforeEach(()=>{vi.clearAllMocks();mocks.status.mockResolvedValue({available:true,mode:'gpt-live'});mocks.start.mockImplementation(async()=>{mocks.handlers.onReady?.();});});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
async function start(props:Partial<Parameters<typeof LiveVoice>[0]>={}) {const accepted=vi.fn();const view=render(<LiveVoice conversation={{id:'c1',title:'Test'}} history={[]} disabled={false} onStart={()=>{}} onAccepted={accepted} {...props}/>);fireEvent.click(screen.getByText('Start voice mode'));await screen.findByText('Listening — you can speak naturally');return {...view,accepted};}
it('routes voice through the durable request path once per delegation and speaks the saved result',async()=>{
 const create=vi.spyOn(hermes,'createAssistantRequest').mockResolvedValue(row);const {accepted}=await start();
 act(()=>{mocks.handlers.onDelegation('d1',[fragment]);mocks.handlers.onDelegation('d1',[fragment]);});
 await waitFor(()=>expect(mocks.speak).toHaveBeenCalledWith('d1',row.response));
 expect(create).toHaveBeenCalledTimes(1);expect(create).toHaveBeenCalledWith(fragment.text,[],{id:'c1',profile:undefined});expect(accepted).toHaveBeenCalledWith(row);
});
it('does not automatically retry an ambiguous submission',async()=>{
 const create=vi.spyOn(hermes,'createAssistantRequest').mockRejectedValue(new Error('network'));
 const view=await start();act(()=>mocks.handlers.onDelegation('d1',[fragment]));await screen.findByText(/Could not confirm the voice request/);expect(create).toHaveBeenCalledTimes(1);expect(view.container.querySelector('[data-voice-listening]')).toHaveAttribute('data-voice-listening','true');
});
it('ends voice when switching conversations and ignores late delegations',async()=>{
 const create=vi.spyOn(hermes,'createAssistantRequest');const view=await start();
 view.rerender(<LiveVoice conversation={{id:'c2',title:'Other'}} history={[]} disabled={false} onStart={()=>{}} onAccepted={()=>{}}/>);
 expect(mocks.dispose).toHaveBeenCalled();act(()=>mocks.handlers.onDelegation('late',[fragment]));expect(create).not.toHaveBeenCalled();
});
it('stops the microphone on End and on unmount',async()=>{const view=await start();fireEvent.click(screen.getByText('End voice mode'));expect(mocks.dispose).toHaveBeenCalledTimes(1);view.unmount();});
it('does not start a provider session when configuration is unavailable',async()=>{mocks.status.mockResolvedValue({available:false});render(<LiveVoice history={[]} disabled={false} onStart={()=>{}} onAccepted={()=>{}}/>);fireEvent.click(screen.getByText('Start voice mode'));await screen.findByRole('alert');expect(mocks.start).not.toHaveBeenCalled();});
it('joins transcript deltas into the latest user request',()=>{expect(voicePrompt([{...fragment,text:'Hello '},{...fragment,text:'there'},{...fragment,speaker:'assistant',text:'Hi'},{...fragment,text:'Please '},{...fragment,text:'help'}])).toBe('Please help');});

it('shows listening only while connected, unmuted and not playing assistant audio',async()=>{
 let connected:(()=>void)|undefined;
 mocks.start.mockImplementation(()=>new Promise<void>(resolve=>{connected=()=>{mocks.handlers.onReady();resolve();};}));
 const view=render(<LiveVoice portraitMode history={[]} disabled={false} onStart={()=>{}} onAccepted={()=>{}}/>);
 const indicator=()=>view.container.querySelector('[data-voice-listening]');
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
 fireEvent.click(screen.getByText('Start voice mode'));
 await screen.findByText('Connecting…');
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
 await act(async()=>connected!());
 expect(indicator()).toHaveAttribute('data-voice-listening','true');
 act(()=>mocks.handlers.onSpeakingChange(true));
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
 expect(screen.getByRole('status')).toHaveTextContent('Ally is speaking');
 act(()=>mocks.handlers.onSpeakingChange(false));
 expect(indicator()).toHaveAttribute('data-voice-listening','true');
 fireEvent.click(screen.getByText('Mute microphone'));
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
 act(()=>{mocks.handlers.onSpeakingChange(true);mocks.handlers.onSpeakingChange(false);});
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
 fireEvent.click(screen.getByText('Unmute microphone'));
 expect(indicator()).toHaveAttribute('data-voice-listening','true');
 fireEvent.click(screen.getByText('End voice mode'));
 act(()=>mocks.handlers.onSpeakingChange(false));
 expect(indicator()).toHaveAttribute('data-voice-listening','false');
});
it('does not show listening when commentary becomes quiet during pending work',async()=>{
 let finish:((value:typeof row)=>void)|undefined;
 vi.spyOn(hermes,'createAssistantRequest').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 const view=await start();
 act(()=>mocks.handlers.onDelegation('work',[fragment]));
 await screen.findByText('Working on your request…');
 act(()=>{mocks.handlers.onSpeakingChange(true);mocks.handlers.onSpeakingChange(false);});
 expect(screen.getByRole('status')).toHaveTextContent('Working on your request…');
 expect(view.container.querySelector('[data-voice-listening]')).toHaveAttribute('data-voice-listening','false');
 await act(async()=>finish!(row));
 expect(view.container.querySelector('[data-voice-listening]')).toHaveAttribute('data-voice-listening','true');
});

it('speaks one update at 30 seconds and then the final answer, keeping the active ring while working',async()=>{
 vi.spyOn(hermes,'createAssistantRequest').mockResolvedValue({...row,state:'running',response:''});
 const list=vi.spyOn(hermes,'listAssistantRequests').mockResolvedValue([{...row,state:'running',response:''}]);
 const view=await start();vi.useFakeTimers();
 try {
  await act(async()=>{mocks.handlers.onDelegation('slow',[fragment]);});
  await act(async()=>{await vi.advanceTimersByTimeAsync(29_999);});
  expect(mocks.speak).not.toHaveBeenCalled();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
  expect(mocks.speak).toHaveBeenCalledExactlyOnceWith('slow','I’m still working on that—give me a moment.');
  act(()=>mocks.handlers.onSpeakingChange(true));
  expect(screen.getByRole('status')).toHaveTextContent('Working on your request');
  expect(view.container.querySelector('[data-voice-active="true"]')).not.toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(60_000);});
  expect(mocks.speak).toHaveBeenCalledTimes(1);
  list.mockResolvedValue([row]);
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);});
  expect(mocks.speak).toHaveBeenLastCalledWith('slow',row.response);
  expect(mocks.speak).toHaveBeenCalledTimes(2);
 } finally {view.unmount();vi.useRealTimers();}
});
it('does not speak a delayed update after voice ends',async()=>{
 vi.spyOn(hermes,'createAssistantRequest').mockResolvedValue({...row,state:'running',response:''});
 vi.spyOn(hermes,'listAssistantRequests').mockResolvedValue([{...row,state:'running',response:''}]);
 const view=await start();vi.useFakeTimers();
 try {
  await act(async()=>{mocks.handlers.onDelegation('ended',[fragment]);});
  await act(async()=>{await vi.advanceTimersByTimeAsync(20_000);});
  fireEvent.click(screen.getByText('End voice mode'));
  expect(view.container.querySelector('[data-voice-active="true"]')).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(40_000);});
  expect(mocks.speak).not.toHaveBeenCalled();
 } finally {view.unmount();vi.useRealTimers();}
});
it('only speaks the result when it arrives at the 30-second boundary',async()=>{
 vi.spyOn(hermes,'createAssistantRequest').mockResolvedValue({...row,state:'running',response:''});
 const list=vi.spyOn(hermes,'listAssistantRequests').mockResolvedValue([{...row,state:'running',response:''}]);
 const view=await start();vi.useFakeTimers();
 try {
  await act(async()=>{mocks.handlers.onDelegation('boundary',[fragment]);});
  await act(async()=>{await vi.advanceTimersByTimeAsync(29_999);});
  list.mockResolvedValue([row]);
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
  expect(mocks.speak).toHaveBeenCalledExactlyOnceWith('boundary',row.response);
 } finally {view.unmount();vi.useRealTimers();}
});
