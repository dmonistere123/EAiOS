import {afterEach,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import MyPlan from '../components/MyPlan';
import {planner} from '../adapters/planner';
afterEach(()=>vi.restoreAllMocks());
it('shows the actual One, its status, and a decision link only when approvals exist',async()=>{
 vi.spyOn(planner,'summary').mockResolvedValue({one:{title:'Prepare board materials',state:'in_progress'},three:{done:1,total:3},five:{done:2,total:5}});
 render(<MemoryRouter><MyPlan day="2026-12-10" refresh={0} approvalCount={1}/></MemoryRouter>);
 expect(await screen.findByRole('heading',{name:'Prepare board materials'})).toBeInTheDocument();
 expect(screen.getByText('In progress')).toBeInTheDocument();expect(screen.getByText(/1 approval from the last 24 hours/)).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'Review →'})).toHaveAttribute('href','/approvals');
 expect(screen.getByRole('link',{name:/Open in Daily Planner/})).toHaveAttribute('href','/daily-planner');
});
it('invites a choice when there is no One and does not invent an approval',async()=>{
 vi.spyOn(planner,'summary').mockResolvedValue({one:null,three:{done:0,total:0},five:{done:0,total:0}});
 render(<MemoryRouter><MyPlan day="2026-12-10" refresh={0} approvalCount={0}/></MemoryRouter>);
 expect(await screen.findByRole('heading',{name:'Choose your One for today'})).toBeInTheDocument();expect(screen.queryByText(/Needs your decision/)).not.toBeInTheDocument();
});
it('shows an unavailable message if the planner cannot be read',async()=>{
 vi.spyOn(planner,'summary').mockRejectedValue(new Error('offline'));
 render(<MemoryRouter><MyPlan day="2026-12-10" refresh={0}/></MemoryRouter>);
 expect(await screen.findByText('Your plan is unavailable. Try Refresh.')).toBeInTheDocument();
});
