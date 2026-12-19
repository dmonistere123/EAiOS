import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlockAgreements} from '../components/BlockAgreements';
import * as reports from '../domain/timeBlocks';
import {projectChat} from '../adapters/projects';
import type {TimeBlock,TimeEntry} from '../domain/planner';
vi.mock('../components/AssistantRequests',()=>({AssistantRequests:({initialPrompt}:{initialPrompt:string})=><div>Ally prompt: {initialPrompt}</div>}));
afterEach(()=>vi.restoreAllMocks());
const block:TimeBlock={id:'block',projectId:'project',name:'Example Client 40-hour block',clientName:'Example Client',seconds:144000,createdAt:''};
const entries:TimeEntry[]=[{id:'a',blockId:'block',projectId:'project',day:'2026-11-04',clientId:'client',clientName:'Example Client',started:'13:00',ended:'14:00',seconds:3600,notes:'Organization review'},{id:'b',blockId:'block',projectId:'project',day:'2026-12-10',clientId:'client',clientName:'Example Client',started:'13:00',ended:'14:00',seconds:3600,notes:'Planning next meeting'}];
it('opens full block history, downloads monthly or all history, and offers a grounded engagement summary',async()=>{
 const user=userEvent.setup(),download=vi.spyOn(reports,'downloadBlockReport').mockImplementation(()=>{}),edit=vi.fn();
 render(<BlockAgreements blocks={[block]} entries={entries} month="2026-12" onMonth={()=>{}} onCreate={async()=>{}} onEdit={edit} busy={false}/>);
 expect(screen.getByText('All entries (2)')).toBeInTheDocument();expect(screen.getByText('Organization review')).toBeInTheDocument();expect(screen.getByText('38h 0m')).toBeInTheDocument();
 await user.click(screen.getAllByRole('button',{name:'Edit entry'})[0]);expect(edit).toHaveBeenCalledWith(entries[0]);
 await user.click(screen.getByRole('button',{name:'Download report'}));expect(download).toHaveBeenLastCalledWith(block,entries,'html',undefined);
 await user.selectOptions(screen.getByLabelText('Report period'),'month');await user.click(screen.getByRole('button',{name:'Download CSV'}));expect(download).toHaveBeenLastCalledWith(block,entries,'csv','2026-12');
 await user.click(screen.getByRole('button',{name:'Summarize engagement'}));expect(screen.getByText(/Ally prompt: Summarize this engagement/)).toBeInTheDocument();
});
it('uses the block-specific durable request endpoint',async()=>{
 const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({requests:[]})));await projectChat('project','block').listAssistantRequests!();await waitFor(()=>expect(fetcher).toHaveBeenCalledWith('/api/projects/project/blocks/block/requests',expect.any(Object)));
});
