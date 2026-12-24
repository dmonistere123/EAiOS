import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AssistantRequests } from '../components/AssistantRequests';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MobileShell from '../app/MobileShell';
import Assistant from '../pages/Assistant';
import type { RequestView } from '../domain/assistantRequest';

const api = vi.hoisted(() => ({ listAssistantRequests: vi.fn(), createAssistantRequest: vi.fn(), getSessionTranscript: vi.fn(), cachedAssistantRequests: vi.fn(), listSessionsFor: vi.fn(), listDelegatedRuns: vi.fn() }));
const voice = vi.hoisted(() => ({ handlers: null as any, start: vi.fn(), speak: vi.fn(), dispose: vi.fn(), mute: vi.fn(), status: vi.fn() }));
vi.mock('../adapters', () => ({ hermes: api, mobileAssistant: api, adapterMode: 'live' }));
vi.mock('../lib/voiceLive', () => ({ fetchVoiceLiveStatus: voice.status, toLiveHistory: (v: unknown) => v, VoiceLiveSession: class { constructor(h: unknown) { voice.handlers = h; } start=voice.start; speak=voice.speak; dispose=voice.dispose; setMuted=voice.mute; think=vi.fn(); instruct=vi.fn(); } }));
const row: RequestView = { id: 'phone-turn', text: 'Plan my morning', response: 'Your plan is ready.', state: 'completed', revision: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), conversationId: 'shared-session', profile: 'default', progress: 'Complete' };
const spoken = (text: string) => [{ speaker: 'user', text, startMs: 0, endMs: 1 }];
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.cachedAssistantRequests.mockReturnValue([]);
  api.listSessionsFor.mockResolvedValue([]);
  api.listDelegatedRuns.mockResolvedValue([]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async()=>({ enabled: ['assistant','daily-planner'] }) }));
  api.listAssistantRequests.mockResolvedValue([]);
  api.getSessionTranscript.mockResolvedValue([]);
  api.createAssistantRequest.mockResolvedValue(row);
  voice.status.mockResolvedValue({ available: true, mode: 'gpt-live' });
  voice.start.mockImplementation(async () => { voice.handlers.onReady?.(); });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function start() {
  const view=render(<AssistantRequests mobile/>);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Start voice mode with Ally' }));
  await screen.findByText('Listening — you can speak naturally');
  return view;
}
it('keeps one live session for back-and-forth turns and binds follow-ups to the saved chat', async () => {
  await start();
  expect(screen.queryByRole('button', { name: /^Send$/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New Session' })).toBeDisabled();
  act(() => voice.handlers.onDelegation('turn-1', spoken('Plan my morning')));
  await waitFor(() => expect(voice.speak).toHaveBeenCalledWith('turn-1', 'Your plan is ready.'));
  expect(api.createAssistantRequest).toHaveBeenNthCalledWith(1, 'Plan my morning', [], undefined);
  api.createAssistantRequest.mockResolvedValue({ ...row, id: 'second-turn', text: 'What comes next?', response: 'Review your three priorities.' });
  act(() => voice.handlers.onDelegation('turn-2', spoken('What comes next?')));
  await waitFor(() => expect(voice.speak).toHaveBeenCalledWith('turn-2', 'Review your three priorities.'));
  expect(api.createAssistantRequest).toHaveBeenNthCalledWith(2, 'What comes next?', [], { id: 'shared-session', profile: 'default' });
  expect(voice.start).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
  expect(voice.mute).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: 'End voice' }));
  expect(voice.dispose).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: /^Send$/ })).toBeInTheDocument();
});
it('ends voice on backgrounding and ignores late turns without auto-reconnecting', async () => {
  await start();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  act(() => voice.handlers.onDelegation('late', spoken('Do not send this')));
  expect(voice.dispose).toHaveBeenCalledOnce();
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Start voice mode with Ally' })).toBeInTheDocument();
  expect(voice.start).toHaveBeenCalledOnce();
});
it('stops on network loss and requires a deliberate restart after reconnecting', async () => {
  const online=vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  await start();
  online.mockReturnValue(false); fireEvent(window, new Event('offline'));
  expect(voice.dispose).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Start voice mode with Ally' })).toBeDisabled();
  online.mockReturnValue(true); fireEvent(window, new Event('online'));
  expect(voice.start).toHaveBeenCalledOnce();
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
});
it('keeps typing available when live configuration or microphone permission fails', async () => {
  voice.status.mockResolvedValue({ available: false });
  render(<AssistantRequests mobile/>);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Start voice mode with Ally' }));
  await screen.findByRole('alert');
  expect(voice.start).not.toHaveBeenCalled();
  voice.status.mockResolvedValue({ available: true, mode: 'gpt-live' });
  voice.start.mockRejectedValue(new Error('Microphone permission denied'));
  fireEvent.click(screen.getByRole('button', { name: 'Start voice mode with Ally' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Microphone permission denied');
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: /^Send$/ })).toBeInTheDocument();
});

it('separates Talk and Chat, shares the saved thread, and releases the mic when changing tabs', async () => {
  render(<MemoryRouter initialEntries={['/mobile/assistant']}><Routes><Route path="/mobile" element={<MobileShell/>}>
    <Route path="assistant" element={<Assistant mobile mobileView="voice"/>}/>
    <Route path="chat" element={<Assistant mobile mobileView="chat"/>}/>
    <Route path="planner" element={<p>Shared Planner</p>}/>
  </Route></Routes></MemoryRouter>);
  await screen.findByRole('button', { name: 'Start voice mode with Ally' });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Send$/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start voice mode with Ally' }));
  await screen.findByText('Listening — you can speak naturally');
  const header=document.querySelector('.mobile-assistant-heading');
  expect(header?.querySelector('.ally-concept-portrait')).toBeInTheDocument();
  expect(header?.querySelector('[data-voice-listening="true"]')).toBeInTheDocument();
  act(()=>voice.handlers.onSpeakingChange(true));
  expect(header?.querySelector('[data-voice-listening="true"]')).not.toBeInTheDocument();
  act(()=>voice.handlers.onSpeakingChange(false));
  expect(header?.querySelector('[data-voice-listening="true"]')).toBeInTheDocument();
  act(() => voice.handlers.onDelegation('voice-turn', spoken('Plan my morning')));
  await waitFor(() => expect(voice.speak).toHaveBeenCalledWith('voice-turn', row.response));
  api.cachedAssistantRequests.mockReturnValue([row]);
  api.listAssistantRequests.mockResolvedValue([row]);
  api.getSessionTranscript.mockResolvedValue([{ id:'saved-reply', role:'ally', text:row.response, at:row.updatedAt }]);
  fireEvent.click(screen.getByRole('link', { name:'Chat with Ally' }));
  await waitFor(()=>expect(screen.getByText(row.response)).toBeInTheDocument());
  expect(voice.dispose).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name:'Start voice mode with Ally' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name:'New prompt for Ally' }), {target:{value:'Typed follow-up'}});
  fireEvent.click(screen.getByRole('button', {name:/^Send$/}));
  await waitFor(()=>expect(api.createAssistantRequest).toHaveBeenLastCalledWith('Typed follow-up', [], {id:'shared-session',profile:'default'}));
  await act(async()=>{});
  fireEvent.change(screen.getByRole('textbox', { name:'New prompt for Ally' }), {target:{value:'Keep this draft'}});
  fireEvent.click(screen.getByRole('link', {name:'1–3–5 Planner'}));
  await screen.findByText('Shared Planner');
  fireEvent.click(screen.getByRole('link', {name:'Chat with Ally'}));
  expect(await screen.findByRole('textbox', {name:'New prompt for Ally'})).toHaveValue('Keep this draft');
});
it('ends the desktop live session when switching away from Voice', async () => {
  const target=document.createElement('div'); document.body.appendChild(target);
  const view=render(<AssistantRequests voiceTarget={target} voiceEnabled/>);
  await act(async()=>{});
  fireEvent.click(screen.getByRole('button',{name:'Start voice mode'}));
  await screen.findByText('Listening — you can speak naturally');
  view.rerender(<AssistantRequests voiceTarget={target} voiceEnabled={false}/>);
  await waitFor(()=>expect(voice.dispose).toHaveBeenCalledOnce());
  act(()=>voice.handlers.onDelegation('late',spoken('Do not submit')));
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
  view.unmount(); target.remove();
});
