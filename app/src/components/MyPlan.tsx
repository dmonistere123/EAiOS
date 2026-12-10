import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { planner, PlannerRequestError } from '../adapters/planner';
import type { PlanSummary } from '../domain/planner';

export default function MyPlan({day,refresh,approvalCount=null}:{day:string;refresh:number;approvalCount?:number|null}) {
 const [plan,setPlan]=useState<PlanSummary|null>(null);
 const [status,setStatus]=useState<'loading'|'sign-in'|'error'|'ready'>('loading');
 useEffect(()=>{
  const c=new AbortController();
  void planner.summary(day,c.signal).then(value=>{if(!c.signal.aborted){setPlan(value);setStatus('ready');}}).catch(e=>{if(!c.signal.aborted){setPlan(null);setStatus(e instanceof PlannerRequestError&&e.status===401?'sign-in':'error');}});
  return()=>c.abort();
 },[day,refresh]);
 const one=plan?.one;
 const progress=(lane:'three'|'five',cap:number)=>{const group=plan?.[lane];return group?.total?group.done+' of '+group.total+' done':cap+' slots open';};
 const stateLabel=one?({not_started:'Not started',in_progress:'In progress',blocked:'Blocked',done:'Done'} as const)[one.state]:'';
 return <>
  <section aria-label="Your focus today" className="today-focus">
   <p className="today-focus-eyebrow">◎ &nbsp; Your focus today</p>
   {status==='ready'?<>
    <div className="today-focus-heading"><h2>{one?one.title:'Choose your One for today'}</h2>{one&&<span className="today-focus-state">{stateLabel}</span>}</div>
    <p className="today-focus-subtitle">{one?'Your One from the Daily Planner':'Choose the most important result for your day.'}</p>
   </>:<p className="today-focus-message">{status==='loading'?'Loading your focus…':status==='sign-in'?'Sign in to view your private plan.':'Your plan is unavailable. Try Refresh.'}</p>}
   <Link className="today-focus-action" to="/daily-planner">Open in Daily Planner →</Link>
   {approvalCount!==null&&approvalCount>0&&<div className="today-focus-decision"><span><strong>Needs your decision</strong> · {approvalCount} approval{approvalCount===1?'':'s'} from the last 24 hours</span><Link to="/approvals">Review →</Link></div>}
  </section>
  <section aria-label="My Plan" className="today-plan">
   <h2>My Plan</h2>
   {status==='ready'?<div className="today-plan-grid"><div><span>The Three</span><strong>{progress('three',3)}</strong></div><div><span>The Five</span><strong>{progress('five',5)}</strong></div></div>:<p className="text-xs text-ink-dim">{status==='loading'?'Loading your plan…':'Open Daily Planner to view your plan.'}</p>}
  </section>
 </>;
}
