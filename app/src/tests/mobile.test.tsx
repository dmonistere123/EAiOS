import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useOutletContext } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MobileShell from '../app/MobileShell';
import AppShell from '../app/AppShell';
import { AssistantRequests } from '../components/AssistantRequests';
import type { RequestView } from '../domain/assistantRequest';

const api = vi.hoisted(() => ({ listAssistantRequests: vi.fn(), createAssistantRequest: vi.fn(), cancelAssistantRequest: vi.fn(), getSessionTranscript: vi.fn() }));
vi.mock('../adapters', () => ({ hermes: api, adapterMode: 'live' }));
const row: RequestView = { id: 'mobile-request', text: 'Plan my morning', response: 'Your plan is ready.', state: 'completed', revision: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), conversationId: 'shared-session', profile: 'default', progress: 'Complete' };
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.listAssistantRequests.mockResolvedValue([]);
  api.getSessionTranscript.mockResolvedValue([]);
  api.createAssistantRequest.mockResolvedValue(row);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ enabled: ['daily-planner', 'assistant'] }) }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function Screen({ title }: { title: string }) {
  const context = useOutletContext<{ mobile: boolean; isNarrow: boolean; modules: string[] }>();
  return <p>{title} · {context.mobile && context.isNarrow ? 'mobile layout' : 'desktop layout'}</p>;
}
function shell() {
  return render(<MemoryRouter initialEntries={['/mobile/planner']}><Routes><Route path="/mobile" element={<MobileShell/>}><Route path="planner" element={<Screen title="Shared Planner"/>}/><Route path="assistant" element={<Screen title="Shared assistant"/>}/><Route path="chat" element={<Screen title="Typed assistant"/>}/><Route path="recordings" element={<Screen title="Meeting recordings"/>}/></Route></Routes></MemoryRouter>);
}
it('loads serving-box modules, switches destinations, and provides installation/full-workspace access', async () => {
  shell();
  expect(await screen.findByText('Shared Planner · mobile layout')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Talk to Ally' }));
  expect(screen.getByText('Shared assistant · mobile layout')).toBeInTheDocument();
  expect(screen.queryByRole('link',{name:/Record a meeting/})).not.toBeInTheDocument();
  const tabs = screen.getByRole('navigation', { name: 'Mobile navigation' });
  expect([...tabs.querySelectorAll('a')].map(a=>a.textContent)).toEqual(['Talk to Ally','Chat with Ally','1–3–5 Planner']);
  fireEvent.click(screen.getByRole('link', { name: 'Chat with Ally' }));
  expect(screen.getByText('Typed assistant · mobile layout')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mobile app information' }));
  expect(screen.getByRole('dialog')).toHaveAttribute('open');
  expect(screen.getByRole('link', { name: 'Open full workspace ↗' })).toHaveAttribute('href', '/today?desktop=1');
  expect(screen.queryByRole('link', { name: 'Projects' })).not.toBeInTheDocument();
});
it('fails closed when modules are unavailable or disabled', async () => {
  vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ enabled: ['assistant'] }) } as Response);
  const view = shell();
  expect(await screen.findByText('This module is not enabled on this box.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '1–3–5 Planner' })).not.toBeInTheDocument();
  view.unmount();
  vi.mocked(fetch).mockRejectedValue(Error('network'));
  shell();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your modules');
  expect(screen.queryByText('Shared Planner · mobile layout')).not.toBeInTheDocument();
});
it('routes phone users to mobile while honoring an explicit full-workspace choice', async () => {
  vi.stubGlobal('innerWidth', 390);
  const tree = (entry: string) => <MemoryRouter initialEntries={[entry]}><Routes>
    <Route path="/" element={<AppShell/>}><Route path="assistant" element={<p>Full assistant workspace</p>}/></Route>
    <Route path="/mobile" element={<MobileShell/>}><Route path="assistant" element={<Screen title="Shared assistant"/>}/><Route path="chat" element={<Screen title="Typed assistant"/>}/></Route>
  </Routes></MemoryRouter>;
  const view = render(tree('/assistant'));
  expect(await screen.findByText('Shared assistant · mobile layout')).toBeInTheDocument();
  view.unmount();
  render(tree('/assistant?desktop=1'));
  expect(await screen.findByText('Full assistant workspace')).toBeInTheDocument();
  expect(sessionStorage.getItem('2ep.desktop-view')).toBe('1');
});
it('sends a phone follow-up to the same saved conversation and profile as desktop', async () => {
  api.getSessionTranscript.mockResolvedValue([{ id: 'existing', role: 'ally', text: 'Earlier desktop answer', at: row.createdAt }]);
  render(<AssistantRequests mobile selection={{ id: 'shared-session', title: 'Existing conversation', profile: 'default' }}/>);
  expect(await screen.findByText('Earlier desktop answer')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'New prompt for Ally' }), { target: { value: 'Phone follow-up' } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
  await act(async () => {});
  expect(api.createAssistantRequest).toHaveBeenCalledExactlyOnceWith('Phone follow-up', [], { id: 'shared-session', profile: 'default' });
  expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Start voice mode' })).not.toBeInTheDocument();
});
it('retains an unsent draft across mobile tab unmounts without writing it to persistent storage', async () => {
  const selection = { id: 'draft-only-session', title: 'Draft test' };
  const view = render(<AssistantRequests mobile selection={selection}/>);
  await act(async () => {});
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'An unsent phone draft' } });
  view.unmount();
  render(<AssistantRequests mobile selection={selection}/>);
  await act(async () => {});
  expect(screen.getByRole('textbox')).toHaveValue('An unsent phone draft');
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
  expect(JSON.stringify(localStorage)).not.toContain('An unsent phone draft');
});
it('blocks offline submission, keeps the draft, and allows a deliberate send after reconnect', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  render(<AssistantRequests mobile selection={null}/>);
  await act(async () => {});
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Wait for a connection' } });
  expect(screen.getByRole('button', { name: /^Send$/ })).toBeDisabled();
  online.mockReturnValue(true); fireEvent(window, new Event('online'));
  expect(api.createAssistantRequest).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
  await act(async () => {});
  expect(api.createAssistantRequest).toHaveBeenCalledExactlyOnceWith('Wait for a connection', [], undefined);
});

it('moves a legacy standalone Planner launch to Talk once and still lets the user select Planner', async () => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
  shell();
  expect(await screen.findByText('Shared assistant · mobile layout')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: '1–3–5 Planner' }));
  expect(screen.getByText('Shared Planner · mobile layout')).toBeInTheDocument();
});

it('offers meeting recording directly from Talk when enabled and keeps the three primary tabs', async () => {
  vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ enabled: ['daily-planner', 'assistant', 'recordings'] }) } as Response);
  shell();
  await screen.findByText('Shared Planner · mobile layout');
  fireEvent.click(screen.getByRole('link', {name:'Talk to Ally'}));
  const shortcut=screen.getByRole('link', {name:/Record a meeting/});
  expect(shortcut).toHaveAttribute('href','/mobile/recordings');
  const tabs=screen.getByRole('navigation',{name:'Mobile navigation'});
  expect([...tabs.querySelectorAll('a')].map(a=>a.textContent)).toEqual(['Talk to Ally','Chat with Ally','1–3–5 Planner']);
  fireEvent.click(shortcut);
  expect(screen.getByText('Meeting recordings · mobile layout')).toBeInTheDocument();
  expect(screen.queryByRole('link',{name:/Record a meeting/})).not.toBeInTheDocument();
});
