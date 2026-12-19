import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import Projects from '../pages/Projects';
import {ProjectTimeTracking} from '../components/ProjectTimeTracking';
import {planner} from '../adapters/planner';
import {projects} from '../adapters/projects';
import {erm} from '../adapters/erm';
import {emptyJournal} from '../domain/planner';
vi.mock('../state/rail',()=>({usePageRail:vi.fn()}));
vi.mock('../components/AssistantRequests',()=>({AssistantRequests:()=>null}));
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function fixture(){vi.spyOn(projects,'list').mockResolvedValue([]);vi.spyOn(planner,'day').mockResolvedValue({tasks:[],previouslyPlaced:[],journal:emptyJournal(),files:{},delegations:{},time:[],clients:[]});vi.spyOn(erm,'contacts').mockResolvedValue({items:[],nextCursor:null,hasMore:false,total:0});vi.spyOn(planner,'agenda').mockImplementation(async(_on,view)=>view==='time'?[{id:'legacy',day:'2026-12-04',clientId:'old-client',clientName:'Existing client',started:'13:00',ended:'14:00',seconds:3600,notes:'Prior work without a project'}]:[]);}
it('keeps legacy client-only time visible with its original duration and no forced reassignment',async()=>{fixture();const save=vi.spyOn(planner,'action');render(<ProjectTimeTracking initialDate="2026-12-01"/>);expect(await screen.findByText(/Prior work without a project/)).toHaveTextContent('Client-only entry (before Projects)');expect(screen.getByText('1h 0m total')).toBeInTheDocument();expect(save).not.toHaveBeenCalled();});
it('opens all-time history even when there are no projects yet',async()=>{fixture();render(<MemoryRouter initialEntries={['/projects?view=time']}><Projects/></MemoryRouter>);expect(await screen.findByText(/Prior work without a project/)).toBeInTheDocument();expect(screen.getByRole('button',{name:'Back to project'})).toBeInTheDocument();});
