import {useEffect,useState} from 'react';
import {projectModule,type ProjectModuleStatus} from '../adapters/projectModule';
export function ProjectModuleSettings(){
 const [status,setStatus]=useState<ProjectModuleStatus|null>(null),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let active=true;void projectModule.status().then(v=>{if(active)setStatus(v);}).catch(()=>{if(active)setError('Project module settings are unavailable.');});return()=>{active=false;};},[]);
 return <section className="rounded-xl border border-edge bg-surface p-4 space-y-3"><h2 className="text-lg font-semibold">Projects module</h2><p className="text-sm text-ink-dim">Project workspaces, time entries, block agreements and reports. Enabling Projects moves time tracking into Projects; existing time history stays available.</p>
 {error&&<p role="alert" className="text-sm text-warn">{error}</p>}
 {status?.enabled?<><p role="status" className="text-sm text-signal">Projects is enabled.</p><a className="text-sm text-signal" href="/projects">Open Projects</a></>:status?<>
 {!status.canEnable?<p className="text-sm text-ink-dim">Open Settings through your signed-in private HTTPS 2EP address to enable Projects.</p>:review?<div className="space-y-2"><p className="text-sm">Enable Projects on this box? Your Planner history, other modules and assistant settings will be retained. Projects starts with your existing projects or an empty workspace.</p><button disabled={busy} className="rounded-lg bg-signal px-3 py-2 text-sm text-white" onClick={async()=>{setBusy(true);setError('');try{await projectModule.enable(status.revision);window.location.reload();}catch(e){setError(e instanceof Error?e.message:'Projects could not be enabled.');setReview(false);try{setStatus(await projectModule.status());}catch{/* keep last reviewed status */}}finally{setBusy(false);}}}>{busy?'Enabling…':'Enable Projects on this box'}</button><button disabled={busy} className="ml-3 text-sm" onClick={()=>setReview(false)}>Cancel</button></div>:<button className="rounded-lg border border-edge px-3 py-2 text-sm" onClick={()=>setReview(true)}>Review Projects setup</button>}
 </>:!error&&<p className="text-sm text-ink-dim">Loading module settings…</p>}
 </section>;
}
