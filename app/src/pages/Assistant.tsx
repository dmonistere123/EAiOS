import { ConversationSearch } from '../components/ConversationSearch';
import { TelegramHistory } from '../components/TelegramHistory';
import { useLocation } from 'react-router-dom';
import type { AssistantConversation, RequestView } from '../domain/assistantRequest';
import { CitationChips } from '../components/CitationChips';
import { AssistantRequests } from '../components/AssistantRequests';
/** My Assistant — chat with Ally (the ONLY chat target, D-B1) + per-agent
 * channel views: selecting an agent switches the CONTEXT (delegated work +
 * Ally↔agent chat, read-only), never the chat. Rail = the selected profile's
 * full conversation history (D-B2): Ally's sessions resume into the chat,
 * other agents' sessions open read-only in a drawer. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AssistantSessionRef, ChatMessage, DelegatedRun } from '../domain/types';
import { hermes, mobileAssistant, adapterMode } from '../adapters';
import type { AssistantAttachment } from '../adapters/interfaces';
import { Card, Drawer, SectionTitle, AgentStatusBadge } from '../components/ui';
import { useVoice } from '../hooks/useVoice';
import { ChunkDrawer } from '../components/ChunkDrawer';
import { AgentChannel } from '../components/AgentChannel';
import { DelegatedRunDrawer } from '../components/DelegatedRunDrawer';
import { useRuntime, toast } from '../state/runtime';
import { AGENT_NAME, selectedArtwork } from '../config';
import { usePageRail } from '../state/rail';
import type { RailSectionDef } from '../state/rail';

export { parseCitations } from '../domain/citations';
/** Read-only transcript of another agent's session (drawer — never a chat target, D-B1). */
function SessionTranscriptDrawer({ session, profile, agentName: speakerName, onClose }: { session: AssistantSessionRef; profile?: string; agentName: string; onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  useEffect(() => {
    let stale = false;
    void hermes.getSessionTranscript(profile, session.id).then((rows) => {
      if (!stale) setMessages(rows);
    }).catch(() => { if (!stale) setMessages([{ id: 'history-error', role: 'ally', text: 'Conversation history is temporarily unavailable. Close and reopen this view to try again.', at: new Date().toISOString() }]); });
    return () => {
      stale = true;
    };
  }, [profile, session.id]);

  return (
    <Drawer title={session.title} onClose={onClose} width={480}>
      <p className="mb-3 flex items-center gap-2 text-[11px] text-ink-faint">
        <span className="rounded-full border border-edge px-2 py-0.5 font-medium uppercase tracking-wider">read-only</span>
        <span className="capitalize">{session.source === 'web' ? '2EP' : session.source}</span> · {session.messageCount} messages · {AGENT_NAME} is the only agent you chat with
      </p>
      {messages === null ? (
        <p className="text-xs text-ink-faint">Loading transcript…</p>
      ) : messages.length === 0 ? (
        <p className="text-xs text-ink-dim">No conversation text in this session.</p>
      ) : (
        <ul className="space-y-2.5">
          {messages.map((m) => (
            <li key={m.id} className="rounded-lg bg-canvas px-3 py-2 text-xs">
              <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{m.role === 'you' ? 'User' : speakerName}</div>
              <div className="whitespace-pre-wrap text-ink-dim">{m.text}</div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

// Keep the active phone conversation across Planner/assistant tab navigation.
// Message history remains in the shared backend; this is only an in-memory selection.
let mobileConversationSelection: AssistantConversation | null = null;
export default function Assistant({mobile = false, mobileView = 'voice'}: {mobile?: boolean; mobileView?: 'voice' | 'chat'} = {}) {
  const [voiceTarget, setVoiceTarget] = useState<HTMLDivElement | null>(null);
  const [desktopMode, setDesktopMode] = useState<'voice' | 'chat'>('voice');
  const [previewListening, setPreviewListening] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const location=useLocation();
  const [insightBrief]=useState(()=>typeof location.state?.insightBrief==='string'?location.state.insightBrief.slice(0,16000):'');
  const s = useRuntime();
  // Ally = the default profile (id 'default' live, 'ally' in the mock fixture).
  const allyId = s.agents.find((a) => a.id === 'default')?.id ?? s.agents.find((a) => a.id === 'ally')?.id ?? s.agents[0]?.id ?? 'default';
  const [pickedAgentId, setPickedAgentId] = useState<string | null>(null);
  const contextId = pickedAgentId && s.agents.some((a) => a.id === pickedAgentId) ? pickedAgentId : allyId;
  const contextIsAlly = contextId === allyId;
  const contextAgent = s.agents.find((a) => a.id === contextId);
  const contextName = contextIsAlly ? AGENT_NAME : contextAgent?.name ?? contextId;

  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [draft, setDraft] = useState(insightBrief);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<AssistantAttachment[]>([]);
  const [attachBusy, setAttachBusy] = useState(false);
  const [openChunk, setOpenChunk] = useState<string | null>(null);
  const [openSession, setOpenSession] = useState<AssistantSessionRef | null>(null);
  const [sessionListError, setSessionListError] = useState('');
  const [conversationQuery, setConversationQuery] = useState('');
  const [conversationDay, setConversationDay] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => { const timer = setTimeout(() => setSearchQuery(conversationQuery.trim()), 300); return () => clearTimeout(timer); }, [conversationQuery]);
  const [sessions, setSessions] = useState<AssistantSessionRef[]>([]);
  const [requestRows, setRequestRows] = useState<RequestView[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<AssistantConversation | null>(()=>mobile && !(mobileView === 'voice' && mobileConversationSelection?.source === 'telegram') ? mobileConversationSelection : null);
  const selectConversation = useCallback((value: AssistantConversation | null) => {
    setSelectedConversation(value);
    if(mobile)mobileConversationSelection=value;
    if (value) localStorage.setItem('eaios.assistant.selectedConversation', JSON.stringify(value));
    else localStorage.removeItem('eaios.assistant.selectedConversation');
  }, [mobile]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const voice = useVoice((text) => {
    setDraft(text);
    draftRef.current = text;
    void send();
  }, text => { setDraft(text); draftRef.current = text; });

  // Chat is ALWAYS Ally (D-B1): hydrate once, then ride streaming events.
  useEffect(() => {
    if (hermes.listAssistantRequests) return;
    let active = true;
    let receivedEvent = false;
    let revision = 0;
    void hermes.getAssistantHistory().then((rows) => {
      if (active && !receivedEvent) setThread(rows);
    });
    const unsub = hermes.subscribeAssistant((e) => {
      receivedEvent = true;
      const eventRevision = ++revision;
      if (e.kind === 'start') {
        setStreaming('');
        setProgress('Working on your question…');
        setChatError(null);
      } else if (e.kind === 'delta') setStreaming((t) => (t ?? '') + e.text);
      else if (e.kind === 'progress') setProgress(e.text);
      else if (e.kind === 'complete') {
        setStreaming(null);
        setProgress('');
        // Render the delivered answer immediately. History may still be saving,
        // or belong to the separate WS lane rather than this SSE conversation.
        if (e.text.trim()) {
          setThread((rows) => [...rows, { id: `reply-${Date.now()}`, role: 'ally', text: e.text, at: new Date().toISOString() }]);
          void hermes.getAssistantHistory().then((rows) => {
            // Reconcile row IDs and messages sent by another local UI only once
            // history includes this answer; stale history must never erase it.
            const last = rows.at(-1);
            if (active && revision === eventRevision && last?.role === 'ally' && last.text === e.text) setThread(rows);
          }).catch(() => { /* the delivered reply remains visible */ });
        } else {
          setChatError(`${AGENT_NAME} returned no text. Please try again or check Conversations.`);
        }
      } else if (e.kind === 'error') {
        setStreaming(null);
        setProgress('');
        setChatError(e.message);
      }
    });
    return () => { active = false; unsub(); };
  }, []);

  // Keep the latest exchange in view, but only if the user is already near
  // the bottom so they can scroll up to read history without being yanked down.
  useEffect(() => {
    if (!scrollRef.current || !atBottom) return;
    scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [thread, streaming, progress, chatError, atBottom]);

  // Auto-grow the textarea as the user types so long messages stay visible.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  // Respect user's scroll position: only auto-scroll if they are near the bottom.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  }, []);

  // D-B2: the selected profile's full conversation history (all sources).
  useEffect(() => {
    let stale = false;
    setSessionListError('Loading conversations…');
    const refresh = () => void hermes.listSessionsFor(contextIsAlly ? undefined : contextId, {query: searchQuery, day: conversationDay}).then((rows) => {
      if (!stale) { setSessions(rows); setSessionListError(''); }
    }).catch(() => { if (!stale) setSessionListError('Conversation history could not refresh.'); });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { stale = true; clearInterval(timer); };
  }, [contextId, contextIsAlly, searchQuery, conversationDay]);

  // Delegated runs (Don 2026-08-29): every executed task appears as a
  // read-only session in the rail — Ally context sees all staff runs, an
  // agent context sees only its own.
  const [runs, setRuns] = useState<DelegatedRun[]>([]);
  const [openRun, setOpenRun] = useState<DelegatedRun | null>(null);
  useEffect(() => {
    let stale = false;
    void hermes.listDelegatedRuns().then((rows) => {
      if (!stale) setRuns(rows);
    });
    return () => {
      stale = true;
    };
  }, []);
  const contextRuns = useMemo(() => {
    const allyIds = new Set(['default', 'ally', allyId]);
    return runs.filter((r) => (contextIsAlly ? true : r.assignee === contextId || (allyIds.has(r.assignee) && allyIds.has(contextId))));
  }, [runs, contextId, contextIsAlly, allyId]);

  // Don 2026-08-29: worker sessions ARE Ally (or agent) sessions — they
  // belong in Conversations alongside Desktop/Telegram/Cron, not only in
  // the separate runs section. The gateway deny-lists kanban sources from
  // session.list, so merge them client-side from the runs read.
  const allSessions = useMemo(() => {
    const runSessions: AssistantSessionRef[] = contextRuns
      .filter((r) => r.workerSessionId)
      .map((r) => ({
        id: r.workerSessionId!,
        title: r.title,
        preview: (r.result ?? '').slice(0, 80),
        startedAt: r.createdAt,
        messageCount: r.workerMessageCount ?? 0,
        source: 'kanban',
      }));
    const requestGroups = new Map<string, AssistantSessionRef>();
    if (contextIsAlly) for (const r of [...requestRows].sort((a,b) => a.createdAt.localeCompare(b.createdAt))) {
      const id = r.conversationId ?? r.storedSessionId; if (!id) continue;
      const previous = requestGroups.get(id);
      requestGroups.set(id, { id, title: previous?.title ?? r.text.slice(0, 80), preview: r.response.slice(0, 80), startedAt: r.createdAt, messageCount: (previous?.messageCount ?? 0) + 2, source: 'web' });
    }
    const matchesLocal = (row: AssistantSessionRef) => {
      const date = new Date(row.startedAt);
      const localDay = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
      return (!conversationDay || localDay === conversationDay) && (!searchQuery || `${row.title} ${row.preview} ${localDay} ${date.toLocaleDateString('en-US')}`.toLowerCase().includes(searchQuery.toLowerCase()));
    };
    const requestSessions = [...requestGroups.values()].filter(matchesLocal);
    const requestIds = new Set(requestSessions.map(r => r.id));
    const combined = [...requestSessions, ...sessions.filter(r => !requestIds.has(r.id))];
    const seen = new Set(combined.map((s) => s.id));
    return [...combined, ...runSessions.filter((r) => !seen.has(r.id) && matchesLocal(r))].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [sessions, contextRuns, requestRows, contextIsAlly, searchQuery, conversationDay]);

  const resumeSession = useCallback(async (storedId: string) => {
    const res = await hermes.resumeAssistantSession(storedId);
    if (!res.ok) {
      toast('error', res.error?.safeMessage ?? 'Could not resume that conversation.');
      return;
    }
    toast('ok', 'Conversation resumed.');
    setStreaming(null);
    void hermes.getAssistantHistory().then(setThread);
  }, []);

  // W2: declare this page's rail — conversations for the selected profile.
  const openKanbanRun = useCallback(
    (sess: AssistantSessionRef) => {
      const run = contextRuns.find((r) => r.workerSessionId === sess.id);
      setOpenRun(
        run ?? {
          taskId: sess.id,
          title: sess.title,
          assignee: contextId,
          status: 'done',
          createdAt: sess.startedAt,
          workerSessionId: sess.id,
          workerMessageCount: sess.messageCount,
        },
      );
    },
    [contextRuns, contextId],
  );
  const railSections = useMemo<RailSectionDef[]>(
    () => [
      {
        key: 'conversations',
        title: `Conversations — ${contextName}`,
        count: allSessions.length,
        node: (
          <div>
          <ConversationSearch query={conversationQuery} day={conversationDay} onQuery={setConversationQuery} onDay={setConversationDay}/>
          <ul className="space-y-1.5">
            {sessionListError && <li role="status" className="text-xs text-warn">{sessionListError}</li>}
            {allSessions.map((sess) => (
              <li key={sess.id}>
                <button
                  onClick={() => (sess.source === 'telegram' && contextIsAlly ? selectConversation({ id: sess.id, title: sess.title, source: 'telegram' }) : sess.source === 'kanban' ? openKanbanRun(sess) : contextIsAlly ? hermes.listAssistantRequests ? selectConversation({ id: sess.id, title: sess.title, source: sess.source, profile: requestRows.find(r => (r.conversationId ?? r.storedSessionId) === sess.id)?.profile }) : void resumeSession(sess.id) : setOpenSession(sess))}
                  aria-current={selectedConversation?.id === sess.id ? "true" : undefined}
                  className={`w-full rounded-lg px-2 py-1.5 text-left hover:bg-canvas-overlay ${selectedConversation?.id === sess.id ? "bg-signal/10" : ""}`}
                  title={sess.source === 'telegram' ? 'Read saved Telegram conversation (no messages sent)' : sess.source === 'kanban' ? 'Delegated run — view result + transcript (read-only)' : contextIsAlly ? 'Resume this conversation in the chat' : 'View transcript (read-only)'}
                >
                  <div className={`truncate font-medium text-ink ${sess.source === 'telegram' ? 'text-sm' : 'text-xs'}`}>{sess.title}</div>
                  {sess.source !== 'telegram' && <div className="mt-1 text-xs font-medium text-ink-dim">{new Date(sess.startedAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div>}
                  {sess.preview && <div className="mt-0.5 truncate text-[11px] text-ink-faint">{sess.preview}</div>}
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-ink-faint">
                    <span className="capitalize">{sess.source === 'web' ? '2EP' : sess.source}</span>
                    <span>{sess.messageCount} msg</span>
                  </div>
                </button>
              </li>
            ))}
            {allSessions.length === 0 && <li className="px-2 text-xs text-ink-faint">{searchQuery || conversationDay ? 'No matching conversations.' : 'No conversations yet.'}</li>}
          </ul>
          </div>
        ),
      },
      {
        key: 'delegated-runs',
        title: 'Delegated runs',
        count: contextRuns.length,
        node: (
          <ul className="space-y-1.5">
            {contextRuns.slice(0, 15).map((run) => (
              <li key={run.taskId}>
                <button
                  onClick={() => setOpenRun(run)}
                  className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-canvas-overlay"
                  title="View result + worker transcript (read-only)"
                >
                  <div className="truncate text-xs font-medium text-ink">{run.title}</div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-ink-faint">
                    <span className="capitalize">{run.status}</span>
                    <span>{run.workerMessageCount != null ? `${run.workerMessageCount} msg` : '—'}</span>
                  </div>
                </button>
              </li>
            ))}
            {contextRuns.length === 0 && <li className="px-2 text-xs text-ink-faint">No delegated runs yet — assign a task and it shows up here.</li>}
          </ul>
        ),
      },
    ],
    [conversationQuery, conversationDay, searchQuery, sessionListError, allSessions, contextRuns, contextName, contextIsAlly, resumeSession, openKanbanRun, selectConversation, selectedConversation, requestRows],
  );
  usePageRail(railSections);

  const send = async () => {
    voice.cancelListening(false);
    const text = draftRef.current.trim();
    if ((!text && attachments.length === 0) || sending || streaming !== null) return;
    setSending(true);
    setChatError(null);
    setDraft('');
    draftRef.current = '';
    setAtBottom(true);
    const displayText = text || `[${attachments.length} attachment${attachments.length === 1 ? '' : 's'}]`;
    const optimistic: ChatMessage = { id: `opt-${Date.now()}`, role: 'you', text: displayText, at: new Date().toISOString() };
    setThread((t) => [...t, optimistic]);
    const toSend = attachments;
    setAttachments([]);
    const res = await hermes.sendAssistantMessage(text, { attachments: toSend });
    setSending(false);
    textareaRef.current?.focus();
    if (!res.ok) {
      setStreaming(null);
      setProgress('');
      setChatError(res.error?.safeMessage ?? 'Message failed to send.');
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setAttachBusy(true);
    const textish = /^(text\/|application\/(json|csv|pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)|message\/rfc822)/;
    const loaded: AssistantAttachment[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 2_000_000) {
        toast('error', `${file.name} is too large (2 MB max for chat upload).`);
        continue;
      }
      const isText = textish.test(file.type);
      const content = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.readAsText(file);
      });
      if (isText && content.length > 0) {
        loaded.push({ name: file.name, mimeType: file.type || 'text/plain', content, encoding: 'text' });
      } else {
        const b64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
          reader.readAsDataURL(file);
        });
        loaded.push({ name: file.name, mimeType: file.type || 'application/octet-stream', content: b64, encoding: 'base64' });
      }
    }
    setAttachments((prev) => [...prev, ...loaded]);
    setAttachBusy(false);
  };

  const newChat = async () => {
    if (sending || streaming !== null) return;
    const res = await hermes.startNewAssistantChat();
    if (!res.ok) {
      toast('error', res.error?.safeMessage ?? 'Could not start a new chat.');
      return;
    }
    setStreaming(null);
    setThread([]);
    setChatError(null);
    setProgress('');
    void hermes.getAssistantHistory().then(setThread);
  };

  const busy = sending || streaming !== null;

  if (mobile) return <div className={'mobile-assistant' + (mobileView === 'voice' ? ' mobile-assistant-voice' : ' mobile-assistant-text')}>
    {mobileView === 'voice' ?
    <header className="mobile-assistant-heading">
      <h1>{AGENT_NAME}</h1>
      <div aria-hidden="true" className={"ally-concept-portrait"+selectedArtwork().portraitClass}/>
      <div ref={setVoiceTarget} className="mobile-voice-target"/>
      {adapterMode==='mock'&&<p>Preview · sample responses</p>}
    </header> : <header className="mobile-chat-heading"><h1>Chat with {AGENT_NAME}</h1></header>}
    {mobileView === 'chat' && <details className="mobile-history"><summary>Saved conversations</summary>
      <ConversationSearch query={conversationQuery} day={conversationDay} onQuery={setConversationQuery} onDay={setConversationDay}/>
      {sessionListError && <p role="status" className="text-xs text-ink-dim">{sessionListError}</p>}
      <select aria-label="Open saved conversation" value={selectedConversation?.id ?? ''} onChange={e => {
        const session = allSessions.find(row => row.id === e.target.value);
        if(session) selectConversation({id:session.id,title:session.title,source:session.source,profile:requestRows.find(r=>(r.conversationId??r.storedSessionId)===session.id)?.profile});
      }}><option value="" disabled>Choose a conversation</option>{allSessions.filter(row=>!['kanban','tool'].includes(row.source)).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select>
    </details>}
    {selectedConversation?.source === 'telegram' ? <TelegramHistory conversation={selectedConversation} onClose={()=>selectConversation(null)}/> : <AssistantRequests mobile voiceOnly={mobileView === 'voice'} adapter={mobileAssistant} voiceTarget={mobileView === 'voice' ? voiceTarget : null} initialPrompt={insightBrief} selection={selectedConversation} onSelect={selectConversation} onRows={setRequestRows}/>}

  </div>;

  return (
    <div className="ally-desktop flex h-full flex-col gap-4">
      <div className="ally-mode-tabs" role="tablist" aria-label={`Choose how to talk with ${AGENT_NAME}`}>
        <button type="button" role="tab" aria-selected={desktopMode === 'voice'} onClick={() => setDesktopMode('voice')}>🎙 Voice</button>
        <button type="button" role="tab" aria-selected={desktopMode === 'chat'} onClick={() => { setDesktopMode('chat'); setPreviewListening(false); setPreviewMuted(false); }}>▤ Chat</button>
      </div>
      <div className="ally-concept" hidden={desktopMode !== 'voice'}>
        <button className={"ally-concept-portrait"+selectedArtwork().portraitClass} aria-label={`Start voice mode with ${AGENT_NAME}`} onClick={() => {
          if (adapterMode === 'mock' && !hermes.listAssistantRequests) { setPreviewListening(true); return; }
          const voice = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.trim() === 'Start voice mode');
          if (voice && !voice.disabled) voice.click();
          else window.alert('Voice mode is already active or currently unavailable. Check the voice controls beside the portrait.');
        }}><span className="ally-concept-mic" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/></svg></span></button>
        <strong>{AGENT_NAME}</strong><span>Click to start voice mode</span>
        <div ref={setVoiceTarget} className="ally-concept-voice" />
        {adapterMode === 'mock' && !hermes.listAssistantRequests && <div className="ally-preview-controls">
          <p>Development preview · voice is simulated</p>
          {!previewListening ? <button type="button" onClick={() => setPreviewListening(true)}>Start voice mode</button> : <>
            <p role="status">{previewMuted ? 'Microphone muted' : 'Listening — you can speak naturally'}</p>
            <button type="button" onClick={() => setPreviewMuted(!previewMuted)}>{previewMuted ? 'Unmute microphone' : 'Mute microphone'}</button>
            <button type="button" onClick={() => { setPreviewListening(false); setPreviewMuted(false); }}>End voice mode</button>
          </>}
        </div>}
      </div>
      <header className="ally-chat-header flex shrink-0 flex-wrap items-center justify-between gap-4" hidden={desktopMode !== 'chat'}>
        <div aria-label={`${AGENT_NAME} portrait`} role="img" className={"ally-concept-portrait ally-chat-portrait"+selectedArtwork().portraitClass}/>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Assistant</h1>
          <p className="mt-1 text-sm text-ink-dim">Chat with {AGENT_NAME}, your chief of staff. Pick an agent to see its channel — what {AGENT_NAME} delegated and their {AGENT_NAME}↔agent chat.</p>
        </div>
        <div className="flex items-center gap-3">
          {!hermes.listAssistantRequests && <button
            onClick={() => void newChat()}
            disabled={busy}
            className="rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink hover:bg-canvas-overlay disabled:opacity-50"
          >
            New chat
          </button>}
          <label className="text-xs font-medium uppercase tracking-wider text-ink-faint" htmlFor="assistant-agent">Context</label>
          <select
            id="assistant-agent"
            aria-label="Channel context"
            value={contextId}
            onChange={(e) => setPickedAgentId(e.target.value)}
            className="rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink"
          >
            {s.agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          {contextAgent && <AgentStatusBadge status={contextAgent.status} />}
        </div>
      </header>

      <div className="ally-chat-content flex min-h-0 flex-1 flex-col gap-4 xl:flex-row" hidden={desktopMode !== 'chat'}>
        {/* conversation — always Ally */}
        <Card className="flex min-h-0 min-w-0 flex-col h-[calc(100dvh-8rem)] flex-none p-4 xl:flex-[3] xl:h-full">
          {contextIsAlly && <div className="lg:hidden"><ConversationSearch query={conversationQuery} day={conversationDay} onQuery={setConversationQuery} onDay={setConversationDay}/>{sessionListError && <p role="status" className="mb-2 text-xs text-warn">{sessionListError}</p>}</div>}
          {contextIsAlly && <label className="mb-3 block text-xs text-ink-dim lg:hidden">
            Conversations — {AGENT_NAME}
            <select aria-label="Open saved conversation" value={selectedConversation?.id ?? ''} className="mt-1 block w-full rounded-lg border border-edge bg-canvas p-2 text-sm text-ink" onChange={e => {
              const session = allSessions.find(row => row.id === e.target.value);
              if (session) selectConversation({ id: session.id, title: session.title, source: session.source, profile: requestRows.find(r => (r.conversationId ?? r.storedSessionId) === session.id)?.profile });
            }}>
              <option value="" disabled>{allSessions.length === 0 && (searchQuery || conversationDay) ? 'No matching conversations' : 'Choose a conversation'}</option>
              {allSessions.filter(row => !['kanban','tool'].includes(row.source)).map(row => <option key={row.id} value={row.id}>{row.source === 'telegram' ? 'Telegram · ' : ''}{row.title}</option>)}
            </select>
          </label>}
          {selectedConversation?.source === 'telegram' && contextIsAlly ? <TelegramHistory conversation={selectedConversation} onClose={() => selectConversation(null)} /> : hermes.listAssistantRequests ? <AssistantRequests voiceTarget={voiceTarget} voiceEnabled={desktopMode === 'voice'} initialPrompt={insightBrief} selection={selectedConversation} onSelect={selectConversation} onRows={setRequestRows} /> : <>
          <SectionTitle className="shrink-0">Conversation with {AGENT_NAME}</SectionTitle>
          <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {thread.length === 0 && streaming === null && (
              <p className="text-xs text-ink-faint">Starting a conversation with {AGENT_NAME}…</p>
            )}
            {thread.filter((m) => m.text.trim()).map((m) => (
              <div key={m.id} className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${m.role === 'you' ? 'ml-auto bg-signal/15 text-ink' : 'bg-canvas-overlay text-ink'}`}>
                <div className="mb-0.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{m.role === 'you' ? 'You' : AGENT_NAME}</span>
                  {m.role === 'ally' && voice.playbackSupported && m.text.trim() && (
                    <button
                      type="button"
                      onClick={() => voice.speaking ? voice.stopSpeaking() : voice.speak(m.text)}
                      title="Read aloud"
                      aria-label="Read aloud"
                      className="text-[10px] text-ink-faint hover:text-signal"
                    >
                      {voice.speaking ? '■' : '🔊'}
                    </button>
                  )}
                </div>
                <div className="whitespace-pre-wrap">{m.text}</div>
                {m.role === 'ally' && <CitationChips text={m.text} onOpen={setOpenChunk} />}
              </div>
            ))}
            {(streaming !== null || sending) && (
              <div className="max-w-[85%] rounded-xl bg-canvas-overlay px-4 py-2.5 text-sm text-ink">
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{AGENT_NAME}</div>
                {streaming ? (
                  <div className="whitespace-pre-wrap">{streaming}</div>
                ) : (
                  /* visible proof of life between send and first streamed token (dogfood ask 2026-08-29) */
                  <div className="flex items-center gap-1.5 py-1" role="status" aria-label={`${AGENT_NAME} is working`}>
                    <span className="eaios-typing-dot" />
                    <span className="eaios-typing-dot" />
                    <span className="eaios-typing-dot" />
                    <span className="ml-2 text-xs text-ink-dim">{progress || `Waiting for ${AGENT_NAME}…`}</span>
                  </div>
                )}
              </div>
            )}
            {streaming && progress && <p role="status" className="text-xs text-ink-dim">{progress}</p>}
            {chatError && <p role="alert" className="rounded-lg border border-risk/30 px-3 py-2 text-sm text-risk">{chatError}</p>}
          </div>
          <form
            className="mt-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((a) => (
                  <span key={a.name} className="inline-flex items-center gap-1 rounded-md border border-edge bg-canvas-overlay px-2 py-0.5 text-[11px] text-ink-dim">
                    📎 {a.name}
                    <button type="button" onClick={() => setAttachments((prev) => prev.filter((x) => x !== a))} className="text-ink-faint hover:text-risk">&times;</button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-start gap-2">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { voice.cancelListening(); return; }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={1}
                placeholder={busy ? `${AGENT_NAME} is responding…` : voice.listening ? 'Listening…' : `Message ${AGENT_NAME}…`}
                aria-label={`Message ${AGENT_NAME}`}
                className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-faint"
              />
              <button
                type="button"
                onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
                disabled={busy || !voice.supported}
                aria-label={voice.supported ? (voice.listening ? 'Stop listening' : `Speak to ${AGENT_NAME}`) : 'Voice not supported in this browser'}
                className={`rounded-lg border px-3 py-2 text-sm disabled:opacity-50 ${voice.listening ? 'border-risk/40 bg-risk/10 text-risk' : 'border-edge bg-canvas text-ink hover:bg-canvas-overlay'}`}
              >
                {voice.listening ? '⏹' : '🎤'}
              </button>
              <label className="cursor-pointer rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink hover:bg-canvas-overlay disabled:opacity-50">
                {attachBusy ? '…' : '📎'}
                <input type="file" multiple className="hidden" onChange={(e) => void handleFiles(e.target.files)} disabled={busy || attachBusy} />
              </label>
              <button type="submit" disabled={busy || (!draft.trim() && attachments.length === 0)} className="rounded-lg bg-signal px-4 py-2 text-sm font-semibold text-canvas hover:bg-signal/90 disabled:opacity-50">
                Send
              </button>
            </div>
            {voice.error && <p className="text-[10px] text-risk">{voice.error}</p>}
            <p className="text-[10px] text-ink-faint">Text files are read inline; binary files are sent as base64 (2 MB max each).</p>
          </form>
          </>}
        </Card>

        {!contextIsAlly && (
          <div className="flex min-h-0 flex-[2] flex-col gap-4 overflow-y-auto">
            <AgentChannel agentId={contextId} agentName={contextName} />
          </div>
        )}
      </div>

      {desktopMode === 'voice' && selectedConversation?.source === 'telegram' && <p className="ally-voice-notice">Voice is unavailable for Telegram conversations. Choose another conversation in Chat to talk with Ally.</p>}
      {openChunk && <ChunkDrawer chunkId={openChunk} onClose={() => setOpenChunk(null)} />}
      {openSession && (!contextIsAlly || hermes.listAssistantRequests) && (
        <SessionTranscriptDrawer session={openSession} profile={contextId} agentName={contextName} onClose={() => setOpenSession(null)} />
      )}
      {openRun && <DelegatedRunDrawer run={openRun} onClose={() => setOpenRun(null)} />}
    </div>
  );
}
