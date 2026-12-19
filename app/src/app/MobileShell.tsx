import { MobileIcon } from '../components/MobileIcon';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { adapterMode } from '../adapters';
import { plannerPreviewEnabled } from '../adapters/planner';
import { AGENT_NAME, EXECUTIVE_NAME } from '../config';
import { useRuntime } from '../state/runtime';
import { ToastHost } from '../components/ui';
import { NAV_MODULES } from '../components/WorkspaceNavigation';
import './mobile.css';


export default function MobileShell() {
  const runtime = useRuntime();
  const location = useLocation();
  const navigate = useNavigate();
  const [launchPath] = useState(location.pathname);
  const launchHandled = useRef(false);
  // Older installed Android shortcuts still launch Planner until their manifest refreshes.
  // Redirect only this initial standalone launch, never an in-app Planner tab selection.
  useEffect(() => {
    if (launchHandled.current) return;
    launchHandled.current = true;
    if (launchPath === '/mobile/planner' && window.matchMedia?.('(display-mode: standalone)').matches && !window.location.search) {
      navigate('/mobile/assistant', { replace: true });
    }
  }, [launchPath, navigate]);
  const [modules, setModules] = useState<string[] | null>(adapterMode === 'mock' ? NAV_MODULES.filter(m => m !== 'daily-planner' || plannerPreviewEnabled) : null);
  const [error, setError] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const dialog = useRef<HTMLDialogElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => { sessionStorage.removeItem('2ep.desktop-view'); }, []);
  useEffect(()=>{
    const viewport=window.visualViewport;
    if(!viewport)return;
    const resize=()=>{if(viewport.scale===1)setHeight(viewport.height);};
    resize();viewport.addEventListener('resize',resize);
    return()=>viewport.removeEventListener('resize',resize);
  },[]);
  useEffect(() => {
    if (adapterMode === 'mock') return;
    const controller = new AbortController();
    void fetch('/api/modules', { cache: 'no-store', signal: controller.signal }).then(async r => {
      if (!r.ok) throw Error();
      const data = await r.json();
      if (!Array.isArray(data.enabled) || !data.enabled.every((m: unknown) => typeof m === 'string')) throw Error();
      setModules(data.enabled);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const recording = location.pathname.startsWith('/mobile/recordings');
  const view = recording ? 'recordings' : location.pathname.endsWith('/planner') ? 'planner' : location.pathname.endsWith('/chat') ? 'chat' : 'voice';
  const assistant = view === 'voice' || view === 'chat';
  const allowed = modules?.includes(recording ? 'recordings' : assistant ? 'assistant' : 'daily-planner');
  const status = !online ? 'Offline' : adapterMode === 'mock' ? 'Preview' : runtime.gateway === 'live' ? 'Connected' : 'Reconnecting';
  return <div className={'mobile-shell' + (assistant ? ' mobile-chat-shell' + (view === 'voice' ? ' mobile-voice-screen' : ' mobile-text-screen') : '') + (height && height < 650 ? ' mobile-compact-height' : '')} style={height?{height}:undefined}>
    <header className="mobile-header">
      <Link to="/mobile/assistant" className="mobile-brand" aria-label="2EP Mobile home"><strong>2EP<span>mobile</span></strong><small>by Allygnment</small></Link>
      <div className="mobile-owner"><span>{EXECUTIVE_NAME}</span><small className={status === 'Connected' ? 'mobile-connected' : ''}>{status}</small></div>
      <button className="mobile-icon-button" aria-label="Mobile app information" onClick={() => dialog.current?.showModal()}><MobileIcon kind="more"/></button>
    </header>
    {!online && <p className="mobile-connection-notice" role="status">You’re offline. Reconnect to save changes or talk to {AGENT_NAME}.</p>}
    {runtime.degraded.length > 0 && <p className="mobile-connection-notice" role="status">Some information is unavailable or cached. Check its status before making changes.</p>}
    {view === 'voice' && modules?.includes('recordings') && <Link to="/mobile/recordings" className="mobile-recordings-shortcut"><MobileIcon kind="mic"/><span><strong>Record a meeting</strong><small>Audio, transcripts and meeting notes</small></span><span aria-hidden="true">›</span></Link>}
    <main id="main" className="mobile-main" key={view}>
      {error ? <p role="alert">Could not load your modules. <button onClick={() => window.location.reload()}>Reload</button></p> : !modules ? <p role="status">Connecting to your workspace…</p> : !allowed ? <p>This module is not enabled on this box.</p> : <Outlet context={{ modules, isNarrow: true, mobile: true }}/>} 
    </main>
    <nav className="mobile-tabs" aria-label="Mobile navigation">
      {(!modules || modules.includes('assistant')) && <>
        <NavLink to="/mobile/assistant"><MobileIcon kind="mic"/><span>Talk to {AGENT_NAME}</span></NavLink>
        <NavLink to="/mobile/chat"><MobileIcon kind="chat"/><span>Chat with {AGENT_NAME}</span></NavLink>
      </>}
      {(!modules || modules.includes('daily-planner')) && <NavLink to="/mobile/planner"><MobileIcon kind="planner"/><span>1–3–5 Planner</span></NavLink>}
    </nav>
    <dialog ref={dialog} className="mobile-info" aria-labelledby="mobile-info-title">
      <h2 id="mobile-info-title">2EP, wherever you work</h2>
      <p>The same plan, {AGENT_NAME}, and saved conversations as your desktop.</p>
      {modules?.includes('recordings') && <p><Link to="/mobile/recordings" onClick={() => dialog.current?.close()}>◉ Meeting recordings</Link></p>}
      <h3>Add to your home screen</h3>
      <p><strong>iPhone:</strong> open this address in Safari, then Share → Add to Home Screen.</p>
      <p><strong>Android:</strong> open this address in Chrome, then its menu → Install app or Add to Home screen.</p>
      <p>Keep your 2EP box running and your phone connected through your usual private network. Voice requires microphone permission and a secure connection. Live voice uses the voice service already configured for this box. Work requests and answers are saved in the chat; live captions are temporary.</p>
      <p>A connection is needed to save changes. Recent chat recovery information may remain in this browser. Unsent drafts are kept only while this app is open.</p>
      <p><Link to="/today?desktop=1" onClick={() => dialog.current?.close()}>Open full workspace ↗</Link></p>
      <form method="dialog"><button className="mobile-primary">Done</button></form>
    </dialog>
    <ToastHost/>
  </div>;
}
