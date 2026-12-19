import {ProjectModuleSettings} from '../components/ProjectModuleSettings';
import { AGENT_NAME } from '../config';
import { useOutletContext } from 'react-router-dom';
import { TickerSettings } from '../components/TickerSettings';
import { HumanAssistantPanel } from '../components/HumanAssistantPanel';
import { ApiKeysPanel } from '../components/ApiKeysPanel';
/** Settings — safe config surface + allowlisted .MD/.TXT environment editor. */
import { useEffect, useState } from 'react';
import type { EnvironmentFile, VersionInfo } from '../domain/types';
import { hermes } from '../adapters';
import { resetPanePrefs } from '../app/AppShell';
import { toast } from '../state/runtime';
import { ReleaseUpdates } from '../components/ReleaseUpdates';
import { Card, SectionTitle, StateBadge } from '../components/ui';

function channelTone(channel?: string): 'ok' | 'warn' | 'neutral' {
  if (channel === 'stable') return 'ok';
  if (channel === 'rc') return 'warn';
  return 'neutral';
}

function VersionPanel() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void hermes
      .getVersionInfo()
      .then((v) => setInfo(v))
      .catch(() => setInfo(null))
      .finally(() => setLoading(false));
  }, []);

  const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleString() : 'unknown');


  return (
    <Card className="p-5">
      <SectionTitle right={<StateBadge label={info?.current.releaseChannel ?? 'unknown'} tone={channelTone(info?.current.releaseChannel)} />}>Version &amp; updates</SectionTitle>
      {loading ? (
        <p className="text-xs text-ink-dim">Loading version…</p>
      ) : info ? (
        <div className="space-y-4 text-sm">
          <div className="rounded-lg border border-edge bg-canvas p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-ink">v{info.current.version}</span>
              {info.current.dirty && <StateBadge label="Local changes" tone="warn" />}
              {info.current.gitTag && info.current.gitTag !== `v${info.current.version}` && (
                <span className="text-xs text-ink-dim">({info.current.gitTag})</span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-ink-dim sm:grid-cols-2">
              <div><span className="text-ink-faint">SHA:</span> <span className="font-mono">{info.current.gitSha}</span></div>
              <div><span className="text-ink-faint">Branch:</span> <span className="font-mono">{info.current.gitBranch}</span></div>
              <div><span className="text-ink-faint">Built:</span> {formatDate(info.current.builtAt)}</div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-ink-dim">Update history</div>
            {info.log.length === 0 ? (
              <p className="text-xs text-ink-faint">No updates recorded yet.</p>
            ) : (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                {info.log.slice(0, 10).map((entry) => (
                  <li key={entry.id} className="rounded-lg border border-edge bg-canvas px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className={entry.success ? 'text-ok' : 'text-warn'}>{!entry.finishedAt ? 'Incomplete' : entry.success ? 'Success' : 'Failed'}</span>
                      <span className="text-ink-faint">{formatDate(entry.startedAt)}</span>
                    </div>
                    <div className="mt-1 font-mono text-ink-faint">
                      {entry.oldVersion ?? entry.oldGitSha ?? 'unknown'} → {entry.newVersion ?? entry.newGitSha ?? 'unknown'}
                    </div>
                    {entry.errorMessage && <div className="mt-1 text-warn">{entry.errorMessage}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-ink-faint">Published releases are checked weekly. Install updates from the Release updates panel below.</p>
        </div>
      ) : (
        <p className="text-xs text-warn">Running version unavailable. Retry after the service is restored.</p>
      )}
    </Card>
  );
}

function EnvFileEditor() {
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState<EnvironmentFile | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void hermes.listEditableEnvironmentFiles().then((r) => setFiles(r.map((f) => ({ id: f.id, name: f.name }))));
  }, []);

  const openFile = async (id: string) => {
    const f = await hermes.readEnvironmentFile(id);
    setOpen(f);
    setDraft(f.content);
  };

  const save = async () => {
    if (!open) return;
    setSaving(true);
    const res = await hermes.writeEnvironmentFile(open.ref.id, open.version, draft);
    setSaving(false);
    if (res.ok) {
      toast('ok', `${open.ref.name} saved. Audit ${res.auditEventId}.`);
      setOpen(null);
    } else {
      toast('error', res.error?.safeMessage ?? 'Save failed.');
    }
  };

  const changed = open && draft !== open.content;

  return (
    <Card className="p-5">
      <SectionTitle right={<StateBadge label="allowlisted" tone="ok" />}>Environment files</SectionTitle>
      <p className="mb-3 text-xs text-ink-dim">Only explicitly approved .MD/.TXT files are editable. Saves are version-checked and audited. Secrets files are never listed.</p>
      {!open ? (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.id}>
              <button onClick={() => openFile(f.id)} className="w-full rounded-lg border border-edge bg-canvas px-3 py-2 text-left font-mono text-xs text-ink hover:border-signal/40">
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-signal">{open.ref.name}</span>
            <button onClick={() => setOpen(null)} className="text-xs text-ink-faint hover:text-ink-dim">Close</button>
          </div>
          {changed && (
            <div className="rounded-lg border border-warn/30 bg-warn/5 p-3 text-xs">
              <div className="mb-1 font-medium text-warn">Unsaved changes</div>
              <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap text-ink-dim">{draft.split('\n').filter((l, i) => l !== open.content.split('\n')[i]).map((l) => `+ ${l}`).join('\n') || '(edits)'}</pre>
            </div>
          )}
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={10}
            aria-label={`Editing ${open.ref.name}`}
            className="w-full rounded-lg border border-edge bg-canvas p-3 font-mono text-xs text-ink"
          />
          <button onClick={save} disabled={saving || !changed} className="rounded-lg bg-signal px-4 py-2 text-sm font-semibold text-canvas hover:bg-signal/90 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save (version-checked)'}
          </button>
        </div>
      )}
    </Card>
  );
}

function AllyProfileSelector() {
  const [profile, setProfile] = useState<string | null | undefined>(undefined);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void Promise.all([hermes.getAllyProfile(), hermes.listAgents()])
      .then(([current, agents]) => {
        setProfile(current ?? '');
        setProfiles([
          { id: '', name: 'Default profile (cloud models)' },
          ...agents
            .filter((a) => a.id !== 'default')
            .map((a) => ({ id: a.id, name: `${a.name}${a.model?.model ? ` (${a.model.model})` : ''}` })),
        ]);
      })
      .catch(() => {
        setProfile('');
      })
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (profile === undefined) return;
    setSaving(true);
    const res = await hermes.setAllyProfile(profile || null);
    setSaving(false);
    if (res.ok) {
      toast('ok', `${AGENT_NAME} profile saved to ${profile ? profiles.find((p) => p.id === profile)?.name ?? profile : 'Default'}.`);
    } else {
      toast('error', res.error?.safeMessage ?? 'Profile save failed.');
    }
  };

  return (
    <Card className="p-5">
      <SectionTitle right={<StateBadge label="live" tone="ok" />}>{AGENT_NAME} chat model profile</SectionTitle>
      <label className="block text-xs text-ink-dim" htmlFor="ally-profile">Profile for the My Assistant chat lane</label>
      <select
        id="ally-profile"
        disabled={loading}
        value={profile ?? ''}
        onChange={(e) => setProfile(e.target.value)}
        className="mt-1 w-full rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-50"
      >
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      <p className="mt-2 text-xs text-ink-faint">
        Switch to <span className="text-signal">local-llama</span> for a private/offline model running on this machine (slower, no cloud dependency).
        All other profiles use their configured Hermes settings, including reasoning mode.
      </p>
      <button
        onClick={save}
        disabled={saving || profile === undefined}
        className="mt-3 rounded-lg bg-signal px-4 py-2 text-sm font-semibold text-canvas hover:bg-signal/90 disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save profile'}
      </button>
    </Card>
  );
}

export default function Settings() {
  const modules = useOutletContext<{ modules: string[] } | null>()?.modules;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-ink-dim">Manage your application, provider keys and Hermes configuration.</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <ProjectModuleSettings/>
        {modules?.includes('ticker') && <TickerSettings />}
        <HumanAssistantPanel />
        <ApiKeysPanel />
        <AllyProfileSelector />

        <Card className="p-5">
          <SectionTitle right={<StateBadge label="mock — policy editor not live yet" tone="warn" />}>Approval defaults</SectionTitle>
          {[
            ['External sends (email, messages)', true],
            ['Publishing (web, social)', true],
            ['Deletes & destructive updates', true],
            ['Reads & retrieval', false],
          ].map(([label, on]) => (
            <label key={label as string} className="mt-2 flex items-center justify-between rounded-lg border border-edge bg-canvas px-3 py-2 text-sm text-ink-dim opacity-60">
              {label}
              <input type="checkbox" defaultChecked={on as boolean} disabled className="accent-[#32c5ff]" aria-label={`Require approval: ${label}`} />
            </label>
          ))}
          <p className="mt-2 text-xs text-ink-faint">These reflect the built-in workspace policy (domain/policies.ts). An editable, persisted policy surface is a deferred roadmap item — this card never claimed a save it didn't make.</p>
        </Card>

        <Card className="p-5">
          <SectionTitle>Layout</SectionTitle>
          <p className="text-xs text-ink-dim">Pane widths and collapse state are stored per user. Reset returns to defaults (left 264px, rail 340px).</p>
          <button onClick={resetPanePrefs} className="mt-3 rounded-lg border border-warn/40 px-4 py-2 text-sm font-medium text-warn hover:bg-warn/10">Reset layout preferences</button>
        </Card>

        <VersionPanel />
        <ReleaseUpdates />
        <EnvFileEditor />
      </div>
    </div>
  );
}
