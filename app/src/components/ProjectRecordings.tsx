import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {recordings} from '../adapters';
import type {Recording} from '../domain/recordings';
/** The original audio remains behind recording-owner authorization; Projects receives an explicit transcript copy. */
export function ProjectRecordings({projectId}:{projectId:string}){
 const [rows,setRows]=useState<Recording[]>([]);
 useEffect(()=>{let active=true;void recordings.list().then(list=>{if(active)setRows(list.filter(r=>r.projectId===projectId));}).catch(()=>{if(active)setRows([]);});return()=>{active=false;};},[projectId]);
 if(!rows.length)return null;
 return <section className="space-y-2 rounded-lg border border-edge p-4"><h3 className="font-semibold text-sm">Meeting recordings</h3><p className="text-xs text-ink-dim">Transcript copies are in project knowledge. Open the private recording for audio, corrections and meeting discussion.</p>{rows.map(r=><Link className="block text-sm text-signal" key={r.id} to={'/recordings?id='+r.id}>{r.title} ↗</Link>)}</section>;
}
