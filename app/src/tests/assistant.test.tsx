/**
 * Assistant chat tests — Phase 6.4a (spec §8.2). Mock contract (seeded
 * greeting, streamed canned reply); live unit with stubbed RPC: session
 * create/resume lifecycle, stale-sid recreate-and-retry-once, strict
 * session filter (other sessions' events NEVER render); page renders the
 * thread from the adapter and the orchestration panel from REAL work items.
 */
import { describe, expect, it, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Assistant, { parseCitations } from '../pages/Assistant';
import { startRuntime } from '../state/runtime';
import { hermes, live } from '../adapters';
import type { AssistantEvent } from '../domain/types';

beforeAll(() => {
  startRuntime();
});

// ---------- live unit: stubbed RPC ----------

type NotifyFn = (method: string, params: Record<string, unknown>) => void;
const holder = live as unknown as {
  rpc: { call: (m: string, p?: Record<string, unknown>) => Promise<unknown>; onNotify: (fn: NotifyFn) => void };
  assistantLanes?: Map<string, { sid?: string }>;
  assistantSidToAgent?: Map<string, string>;
  assistantWired: boolean;
};
const realRpc = holder.rpc;

function stubRpc(handler: (method: string, params: Record<string, unknown>) => Promise<unknown>) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const notify: NotifyFn[] = [];
  holder.rpc = {
    call: (method: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, params });
      return handler(method, params);
    },
    onNotify: (fn: NotifyFn) => notify.push(fn),
  };
  return { calls, emit: (method: string, params: Record<string, unknown>) => notify.forEach((f) => f(method, params)) };
}

beforeEach(() => {
  localStorage.clear();
  holder.assistantLanes?.clear();
  holder.assistantSidToAgent?.clear();
  holder.assistantWired = false;
  (live as unknown as { __clearBridgeMessages?: () => void }).__clearBridgeMessages?.();
  // Clear sticky RPC notify handlers from any prior test that wiredAssistant.
  (holder.rpc as unknown as { notifyHandlers?: Set<unknown> }).notifyHandlers?.clear();
});

afterEach(() => {
  holder.rpc = realRpc;
});

describe('live assistant session lifecycle', () => {
  it('creates a session when no stored id, persists the stored id, maps history', async () => {
    const { calls } = stubRpc(async (m) => {
      if (m === 'session.create') return { session_id: 'rt-1', stored_session_id: 'stored-1' };
      if (m === 'session.history') {
        return {
          messages: [
            { role: 'user', text: 'hi', timestamp: 1787824279, row_id: 1 },
            { role: 'assistant', text: 'hello', timestamp: 1787824280, row_id: 2 },
            { role: 'tool', text: 'noise', timestamp: 1787824281, row_id: 3 },
          ],
        };
      }
      throw new Error(`unexpected ${m}`);
    });
    // guide-test lane still uses WS RPC for history (unlike default lane which is bridge-only)
    const history = await live.getAssistantHistory('guide-test');
    expect(calls[0].method).toBe('session.create');
    expect(calls[0].params.title).toBe('2EP — guide-test');
    expect(localStorage.getItem('eaios.assistant.storedSessionId.guide-test')).toBe('stored-1');
    expect(history.map((m) => m.role)).toEqual(['you', 'ally']); // tool rows dropped
    expect(history[1].text).toBe('hello');
  });

  it('resumes by stored id when present', async () => {
    localStorage.setItem('eaios.assistant.storedSessionId.guide-test', 'stored-9');
    const { calls } = stubRpc(async (m) => {
      if (m === 'session.resume') return { session_id: 'rt-9' };
      if (m === 'session.history') return { messages: [] };
      throw new Error(`unexpected ${m}`);
    });
    await live.getAssistantHistory('guide-test');
    expect(calls[0]).toEqual({ method: 'session.resume', params: { session_id: 'stored-9', profile: 'guide-test' } });
    expect(calls.some((c) => c.method === 'session.create')).toBe(false);
  });

  it('stale runtime sid on submit → recreate + retry ONCE, message not lost', async () => {
    let submits = 0;
    const { calls } = stubRpc(async (m) => {
      if (m === 'session.create') return { session_id: 'rt-old', stored_session_id: 'stored-1' };
      if (m === 'session.resume') return { session_id: 'rt-new' };
      if (m === 'prompt.submit') {
        submits++;
        if (submits === 1) throw new Error('session not found (4001)');
        return { status: 'streaming' };
      }
      throw new Error(`unexpected ${m}`);
    });
    const res = await live.sendAssistantMessage('are you there?', { agentId: 'guide-test' });
    expect(res.ok).toBe(true);
    expect(submits).toBe(2);
    const resume = calls.find((c) => c.method === 'session.resume');
    expect(resume?.params.session_id).toBe('stored-1'); // continuity via stored id
  });

  it('non-stale submit errors surface honestly, no retry', async () => {
    stubRpc(async (m) => {
      if (m === 'session.create') return { session_id: 'rt-1' };
      if (m === 'prompt.submit') throw new Error('provider overloaded');
      throw new Error(`unexpected ${m}`);
    });
    const res = await live.sendAssistantMessage('hello', { agentId: 'guide-test' });
    expect(res.ok).toBe(false);
    expect(res.error?.safeMessage).toContain('provider overloaded');
  });

  it('routes agent chat to the selected Hermes profile', async () => {
    const { calls } = stubRpc(async (m) => {
      if (m === 'session.create') return { session_id: 'rt-quill', stored_session_id: 'stored-quill' };
      if (m === 'prompt.submit') return { status: 'streaming' };
      throw new Error(`unexpected ${m}`);
    });
    const res = await live.sendAssistantMessage('hello quill', { agentId: 'quill' });
    expect(res.ok).toBe(true);
    expect(calls[0]).toEqual({ method: 'session.create', params: { title: '2EP — quill', profile: 'quill' } });
    expect(localStorage.getItem('eaios.assistant.storedSessionId.quill')).toBe('stored-quill');
    expect(calls[1]).toEqual({ method: 'prompt.submit', params: { session_id: 'rt-quill', text: 'hello quill' } });
  });

  it('default lane accepts a durable receipt without opening or replaying a browser WS session', async () => {
    const { calls } = stubRpc(async () => { throw new Error('must not submit over browser WS'); });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return Response.json({ id: body.id, text: body.text, state: 'accepted' });
    }));
    const result = await live.sendAssistantMessage('fresh request');
    expect(result.ok).toBe(true);
    expect(calls).toEqual([]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/assistant/requests');
    expect(localStorage.getItem('eaios.assistant.requestReceipts')).toContain(result.auditEventId);
    expect(await live.getAssistantHistory()).toEqual([]);
    vi.unstubAllGlobals();
  });
});

describe('uncertain request acceptance', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('preserves a recovery receipt without resubmitting after network failure', async () => {
    const { calls } = stubRpc(async () => { throw new Error('must not resubmit'); });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connection lost'); }));
    const result = await live.sendAssistantMessage('my question');
    expect(result.ok).toBe(true); // accepted locally; server acceptance remains explicitly uncertain
    expect(localStorage.getItem('eaios.assistant.requestReceipts')).toContain('my question');
    expect(localStorage.getItem('eaios.assistant.bridgeMessages')).toBeNull();
    expect(calls).toEqual([]);
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe('live assistant event filter (every session shares the socket)', () => {
  it('only our session events reach subscribers; turn.error tolerated via sid key', async () => {
    const { emit } = stubRpc(async (m) => {
      if (m === 'session.create') return { session_id: 'rt-mine', stored_session_id: 's-1' };
      if (m === 'session.history') return { messages: [] };
      throw new Error(`unexpected ${m}`);
    });
    // Non-default lanes (guide-test) still use WS RPC for history, so
    // getAssistantHistory sets up the SID→agent binding for event routing.
    await live.getAssistantHistory('guide-test'); // assistantSid = rt-mine, agentId = guide-test
    const seen: AssistantEvent[] = [];
    live.subscribeAssistant((e) => seen.push(e), 'guide-test'); // subscribe to guide-test lane
    emit('event', { type: 'message.delta', session_id: 'rt-other', payload: { text: 'LEAK' } });
    emit('event', { type: 'message.delta', session_id: 'rt-mine', payload: { text: 'he' } });
    emit('event', { type: 'message.delta', session_id: 'rt-mine', payload: { text: 'llo' } });
    emit('event', { type: 'message.complete', session_id: 'rt-mine', payload: { text: 'hello' } });
    emit('event', { type: 'turn.error', sid: 'rt-mine', message: 'boom' });
    expect(seen).toEqual([
      { kind: 'delta', text: 'he' },
      { kind: 'delta', text: 'llo' },
      { kind: 'complete', text: 'hello' },
      { kind: 'error', message: 'boom' },
    ]);
    expect(JSON.stringify(seen)).not.toContain('LEAK');
  });
});

// ---------- mock contract ----------

describe('mock assistant contract', () => {
  it('seeds a greeting and streams a canned reply on send', async () => {
    const before = await hermes.getAssistantHistory();
    expect(before.length).toBeGreaterThan(0);
    expect(before[0].role).toBe('ally');

    const events: AssistantEvent[] = [];
    const unsub = hermes.subscribeAssistant((e) => events.push(e));
    const res = await hermes.sendAssistantMessage('draft the update');
    expect(res.ok).toBe(true);

    await vi.waitFor(() => expect(events.some((e) => e.kind === 'complete')).toBe(true), { timeout: 5000 });
    expect(events[0].kind).toBe('start');
    const after = await hermes.getAssistantHistory();
    expect(after.at(-1)?.role).toBe('ally');
    expect(after.at(-1)?.text).toContain('draft the update');
    unsub();
  });

  it('send with attachments appends an attachment note to the user message', async () => {
    const events: AssistantEvent[] = [];
    const unsub = hermes.subscribeAssistant((e) => events.push(e));
    const res = await hermes.sendAssistantMessage('summarize this', {
      attachments: [{ name: 'note.txt', mimeType: 'text/plain', content: 'hello world', encoding: 'text' }],
    });
    expect(res.ok).toBe(true);
    await vi.waitFor(() => expect(events.some((e) => e.kind === 'complete')).toBe(true), { timeout: 5000 });
    const after = await hermes.getAssistantHistory();
    const lastUser = after.filter((m) => m.role === 'you').pop();
    expect(lastUser?.text).toContain('Attached: note.txt (text)');
    unsub();
  });
});

// ---------- 6.4b citations ----------

describe('citations (6.4b, F8)', () => {
  it('parseCitations extracts unique chunk ids in order', () => {
    expect(parseCitations('see eaios://chunk/k-01-0 and eaios://chunk/k-02-3, plus eaios://chunk/k-01-0 again')).toEqual(['k-01-0', 'k-02-3']);
    expect(parseCitations('no citations here')).toEqual([]);
  });

  it('citation chip on an Ally reply opens the chunk drill-down drawer', async () => {
    const user = userEvent.setup();
    // Seed a COMPLETED, cited reply at the adapter level first — no page
    // involved, so no streaming race. (The UI send/stream path itself is
    // covered by the page test below; this test is about the chip + drawer.)
    const events: AssistantEvent[] = [];
    const unsub = hermes.subscribeAssistant((e) => events.push(e));
    await hermes.sendAssistantMessage('cite the board deck');
    await vi.waitFor(() => expect(events.some((e) => e.kind === 'complete')).toBe(true), { timeout: 5000 });
    unsub();

    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    const chips = await screen.findAllByRole('button', { name: /⧉ source 1/ }, { timeout: 4000 });
    await user.click(chips[chips.length - 1]); // the just-seeded reply's chip
    // drawer resolves the mock chunk (source k-01 = Q3 board deck)
    const dialog = await screen.findByRole('dialog', undefined, { timeout: 4000 });
    expect(await within(dialog).findByText('Q3 board deck (working).pptx')).toBeInTheDocument();
    expect(within(dialog).getByText(/eaios:\/\/chunk\/k-01-0/)).toBeInTheDocument(); // "Cite as" line
    await user.keyboard('{Escape}');
  }, 15000); // stream takes ~1.4s; suite-load can stretch the full flow past 5s
});

// ---------- page ----------

describe('Assistant page (mock mode)', () => {
  it('sends and streams messages in the focused chat layout', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    // seeded greeting from the mock adapter
    expect(await screen.findByText(/chief of staff/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText('Current orchestration')).not.toBeInTheDocument();
    expect(screen.queryByText('Context in scope')).not.toBeInTheDocument();
    expect(screen.queryByText('Approval forecast')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Message Ally'), 'status on the investor update');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    // optimistic user bubble
    expect(await screen.findByText('status on the investor update')).toBeInTheDocument();
    // streamed reply completes and history re-pulls
    expect(await screen.findByText(/On it — "status on the investor update"/, undefined, { timeout: 6000 })).toBeInTheDocument();
  });

  it('renders completion immediately even when history is stale, with activity while waiting', async () => {
    let emit: (event: AssistantEvent) => void = () => {};
    const history = vi.spyOn(hermes, 'getAssistantHistory').mockResolvedValue([]);
    const subscription = vi.spyOn(hermes, 'subscribeAssistant').mockImplementation(handler => { emit = handler; return () => {}; });
    try {
      render(<MemoryRouter><Assistant /></MemoryRouter>);
      fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
      await act(async () => {});
      act(() => { emit({ kind: 'start' }); emit({ kind: 'progress', text: 'Using web search' }); });
      expect(screen.getByText('Using web search')).toBeInTheDocument();
      act(() => emit({ kind: 'complete', text: 'The answer appears here immediately.' }));
      expect(screen.getByText('The answer appears here immediately.')).toBeInTheDocument();
      await act(async () => {});
      expect(history).toHaveBeenCalledTimes(2);
      expect(screen.getByText('The answer appears here immediately.')).toBeInTheDocument();
      act(() => { emit({ kind: 'start' }); emit({ kind: 'error', message: 'Connection interrupted. Check Conversations.' }); });
      expect(screen.getByRole('alert')).toHaveTextContent('Connection interrupted');
    } finally { history.mockRestore(); subscription.mockRestore(); }
  });

  it('selector switches context only — the chat target stays Ally (D-B1)', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    const picker = await screen.findByLabelText('Channel context');
    await screen.findByRole('option', { name: 'Scout' });
    await user.selectOptions(picker, 'scout');
    // the chat target never changes…
    expect(screen.getByLabelText('Message Ally')).toBeInTheDocument();
    // …the context does: scout's delegated work + honest no-chat-yet state
    expect(await screen.findByText('Market scan: AI ops tooling')).toBeInTheDocument();
    expect(await screen.findByText(/No Ally↔Scout chat yet/)).toBeInTheDocument();
  });

  it('keeps the composer anchored while the message thread scrolls', async () => {
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    await screen.findByText(/chief of staff/);
    // The message list is the scrollable region; the composer form follows it.
    const thread = screen.getByLabelText('Message Ally').closest('form')?.previousElementSibling as HTMLElement;
    expect(thread).toBeTruthy();
    expect(thread.className).toContain('overflow-y-auto');
    expect(thread.className).toContain('flex-1');
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });
});

// ---------- voice I/O (browser Web Speech API) ----------

describe('Assistant voice I/O', () => {
  class MockSpeechRecognition extends EventTarget {
    continuous = false;
    interimResults = false;
    lang = '';
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();
  }

  let recognitionInstance: MockSpeechRecognition | null = null;

  function installVoiceStubs(supported: boolean) {
    recognitionInstance = null;
    if (supported) {
      Object.defineProperty(globalThis, 'SpeechRecognition', {
        value: vi.fn(function () {
          recognitionInstance = new MockSpeechRecognition();
          return recognitionInstance;
        }),
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'webkitSpeechRecognition', {
        value: vi.fn(function () {
          recognitionInstance = new MockSpeechRecognition();
          return recognitionInstance;
        }),
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'speechSynthesis', {
        value: {
          speak: vi.fn(),
          cancel: vi.fn(),
          getVoices: vi.fn(() => []),
          paused: false,
          pending: false,
          speaking: false,
          onvoiceschanged: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
        value: vi.fn(function (this: unknown, text: string) {
          (this as { text: string }).text = text;
        }),
        configurable: true,
        writable: true,
      });
    } else {
      Object.defineProperty(globalThis, 'SpeechRecognition', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'webkitSpeechRecognition', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'speechSynthesis', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
  }

  beforeEach(() => {
    installVoiceStubs(true);
  });

  afterEach(() => {
    installVoiceStubs(false);
  });

  it('mic button is available when voice is supported', async () => {
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    expect(await screen.findByRole('button', { name: 'Speak to Ally' })).toBeInTheDocument();
  });

  it('read-aloud button on Ally messages calls speech synthesis', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    await screen.findByText(/chief of staff/);
    const speakButtons = await screen.findAllByRole('button', { name: 'Read aloud' });
    expect(speakButtons.length).toBeGreaterThan(0);
    await user.click(speakButtons[0]);
    expect(speechSynthesis.speak).toHaveBeenCalled();
  });

  it('voice unsupported hides the mic button', async () => {
    installVoiceStubs(false);
    render(
      <MemoryRouter>
        <Assistant />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Chat/ }));
    await screen.findByText(/chief of staff/);
    expect(screen.queryByRole('button', { name: 'Speak to Ally' })).not.toBeInTheDocument();
  });
});


it('switches modes without losing an unsent chat draft', async () => {
  render(<MemoryRouter><Assistant /></MemoryRouter>);
  expect(screen.getByRole('tab', {name:/Voice/})).toHaveAttribute('aria-selected','true');
  expect(screen.queryByRole('textbox',{name:'Message Ally'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab',{name:/Chat/}));
  const composer=screen.getByRole('textbox',{name:'Message Ally'});
  fireEvent.change(composer,{target:{value:'My unfinished thought'}});
  fireEvent.click(screen.getByRole('tab',{name:/Voice/}));
  expect(screen.queryByRole('textbox',{name:'Message Ally'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab',{name:/Chat/}));
  expect(screen.getByRole('textbox',{name:'Message Ally'})).toHaveValue('My unfinished thought');
});
