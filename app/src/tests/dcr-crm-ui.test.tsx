import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {DcrDetectedList} from '../components/DcrScanner';
import {dcr} from '../adapters';
import {planner} from '../adapters/planner';
import {projects} from '../adapters/projects';
import {blankDcr} from '../domain/dcr';
import {emptyErmContact} from '../domain/erm';
import type {DcrSnapshot} from '../domain/dcr';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function show(){
 const snapshot={assistantName:'Ally',records:[],sources:[],scanner:{configured:true,findings:[{id:'person',revision:2,fields:{...blankDcr('relationship'),personName:'Maya Chen',title:'Maya Chen',organization:'Example',email:'maya@example.test',what:'Planning engagement',why:'Customer opportunity'},sourceIds:[],citations:[],explanation:'Follow up'}]}} as unknown as DcrSnapshot;
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 render(<MemoryRouter><DcrDetectedList snapshot={snapshot} kind="all" search="" busy={false} run={async fn=>{await fn();}} Fields={({value,onChange})=><label>Organization<input value={value.organization} onChange={e=>onChange({...value,organization:e.target.value})}/></label>}/></MemoryRouter>);
}
it('offers three relationship actions and persists edits without confirming the suggestion',async()=>{
 const edit=vi.spyOn(dcr,'editFinding').mockResolvedValue({ok:true});const confirm=vi.spyOn(dcr,'decideFinding');show();
 expect(screen.getByRole('button',{name:'Dismiss'})).toBeInTheDocument();expect(screen.getByRole('button',{name:'Save as contact in E-CRM'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Edit record'}));fireEvent.change(screen.getByLabelText('Organization'),{target:{value:'Corrected'}});fireEvent.click(screen.getByRole('button',{name:'Save changes'}));
 await waitFor(()=>expect(edit).toHaveBeenCalledWith('person',2,expect.objectContaining({organization:'Corrected'})));expect(confirm).not.toHaveBeenCalled();
});
it('deletes the detected relationship through the durable dismissal action',async()=>{
 const decide=vi.spyOn(dcr,'decideFinding').mockResolvedValue({ok:true});show();fireEvent.click(screen.getByRole('button',{name:'Dismiss'}));fireEvent.change(screen.getByLabelText('Why dismiss this item?'),{target:{value:'Not Strategic'}});fireEvent.click(screen.getByRole('button',{name:'Dismiss item'}));await waitFor(()=>expect(decide).toHaveBeenCalledWith('person',2,'dismiss',undefined,'Not Strategic'));
});
it('prefills a full contact editor and saves additional details into E-CRM',async()=>{
 const save=vi.spyOn(dcr,'saveFindingContact').mockResolvedValue({...emptyErmContact(),name:'Maya Chen',id:'crm-person',version:1,source:'manual',archived:false,createdAt:'now',updatedAt:'now'});show();
 fireEvent.click(screen.getByRole('button',{name:'Save as contact in E-CRM'}));expect(screen.getByLabelText('Full name')).toHaveValue('Maya Chen');expect(screen.getByLabelText('Email 1')).toHaveValue('maya@example.test');
 fireEvent.change(screen.getByLabelText('Job title'),{target:{value:'President'}});fireEvent.click(screen.getByRole('button',{name:'Save contact'}));
 await waitFor(()=>expect(save).toHaveBeenCalledWith('person',2,expect.objectContaining({title:'President',name:'Maya Chen'})));expect(await screen.findByRole('link',{name:/Open contact in E-CRM/})).toHaveAttribute('href','/erm?contact=crm-person');
});

it('creates a backlog task with the source context',async()=>{const action=vi.spyOn(planner,'action').mockResolvedValue({});show();fireEvent.click(screen.getByRole('button',{name:'Make a Planner Task'}));await waitFor(()=>expect(action).toHaveBeenCalledWith(expect.objectContaining({op:'create',lane:'backlog',title:'Maya Chen',detail:expect.stringContaining('Planning engagement')})));expect(await screen.findByText(/Task added to Planner Backlog/)).toBeInTheDocument();});
it('creates a project and reports attachment import problems',async()=>{vi.spyOn(projects,'create').mockResolvedValue({id:'project-1',created:true});vi.spyOn(dcr,'importFindingSources').mockResolvedValue({imported:1,warnings:['Could not import attachment.']});show();fireEvent.click(screen.getByRole('button',{name:'Make a Project'}));expect(await screen.findByText(/Could not import attachment/)).toBeInTheDocument();expect(dcr.importFindingSources).toHaveBeenCalledWith('person',2,'project-1');});
