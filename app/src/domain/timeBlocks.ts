import type {TimeBlock,TimeEntry} from './planner';
export const timeDuration=(seconds:number)=>`${Math.floor(Math.abs(seconds)/3600)}h ${Math.floor(Math.abs(seconds)%3600/60)}m${Math.abs(seconds)%60?' '+Math.abs(seconds)%60+'s':''}`;
export function blockHistory(block:TimeBlock,entries:TimeEntry[],month?:string){
 const all=entries.filter(e=>e.blockId===block.id&&e.projectId===block.projectId).sort((a,b)=>a.day.localeCompare(b.day)||a.started.localeCompare(b.started)||a.id.localeCompare(b.id));
 const rows=month?all.filter(e=>e.day.slice(0,7)===month):all;
 const previous=month?all.filter(e=>e.day.slice(0,7)<month).reduce((n,e)=>n+e.seconds,0):0;
 const used=rows.reduce((n,e)=>n+e.seconds,0);
 return {rows,purchased:block.seconds,opening:block.seconds-previous,used,remaining:block.seconds-previous-used};
}
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const balance=(n:number)=>n<0?`Over by ${timeDuration(n)}`:timeDuration(n);
export function blockReportHtml(block:TimeBlock,entries:TimeEntry[],month?:string){
 const h=blockHistory(block,entries,month),title=`${block.clientName} - Time usage report`;
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title><style>body{font:15px/1.5 system-ui,sans-serif;color:#172e3c;max-width:1000px;margin:40px auto;padding:0 24px}h1{font-size:28px;margin-bottom:4px}p{margin:6px 0 18px}.summary{display:flex;flex-wrap:wrap;gap:28px;padding:20px 0;border-block:2px solid #237775;margin:24px 0}.summary strong{display:block;font-size:22px}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;border-bottom:1px solid #ccd5dc;padding:12px 8px}th:not(:last-child),td:not(:last-child){white-space:nowrap}td:last-child{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#526674}@media print{body{margin:0;font-size:11px}tr{break-inside:avoid}thead{display:table-header-group}}</style></head><body><h1>${escape(title)}</h1><p>${escape(block.name)} · ${month?escape(month):'Complete block history'}</p><div class="summary"><div>Purchased<strong>${timeDuration(h.purchased)}</strong></div><div>Opening balance<strong>${balance(h.opening)}</strong></div><div>Hours used<strong>${timeDuration(h.used)}</strong></div><div>Closing balance<strong>${balance(h.remaining)}</strong></div></div><table><thead><tr><th>Date</th><th>Time</th><th>Duration</th><th>Work performed</th></tr></thead><tbody>${h.rows.map(e=>`<tr><td>${escape(e.day)}</td><td>${escape(e.started)}-${escape(e.ended)}<br><small>${escape(e.timezone??'')}</small></td><td>${timeDuration(e.seconds)}</td><td>${escape(e.notes||'No description recorded.')}</td></tr>`).join('')||'<tr><td colspan="4">No entries in this period.</td></tr>'}</tbody></table><p><small>Report generated ${escape(new Date().toISOString().slice(0,10))}. Balances reflect the recorded time entries for this block.</small></p></body></html>`;
}
// Quoting protects delimiters; a leading apostrophe prevents spreadsheet formula execution.
const csv=(v:string|number)=>'"'+String(v).replace(/^[\s]*[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
export function blockReportCsv(block:TimeBlock,entries:TimeEntry[],month?:string){
 const h=blockHistory(block,entries,month);
 return '\uFEFF'+[['Client',block.clientName],['Agreement',block.name],['Period',month??'Complete block history'],['Purchased hours',h.purchased/3600],['Opening hours',h.opening/3600],['Used hours',h.used/3600],['Remaining hours',h.remaining/3600],[],['Date','Start','End','Time zone','Hours','Notes'],...h.rows.map(e=>[e.day,e.started,e.ended,e.timezone??'',e.seconds/3600,e.notes])].map(row=>row.map(csv).join(',')).join('\r\n');
}
export function downloadBlockReport(block:TimeBlock,entries:TimeEntry[],format:'html'|'csv',month?:string){
 const content=format==='html'?blockReportHtml(block,entries,month):blockReportCsv(block,entries,month),url=URL.createObjectURL(new Blob([content],{type:format==='html'?'text/html;charset=utf-8':'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=`${block.clientName}-${block.name}-${month??'full-history'}.${format}`.replace(/[/\\\x00-\x1f]/g,'-');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
