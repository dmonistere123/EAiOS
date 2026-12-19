import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {ProjectRecordings} from '../components/ProjectRecordings';
const list=vi.hoisted(()=>vi.fn());vi.mock('../adapters',()=>({recordings:{list}}));
afterEach(cleanup);
it('links only recordings attached to the selected project through the private recording route',async()=>{list.mockResolvedValue([{id:'recording-a',title:'Client meeting',projectId:'project-a'},{id:'recording-b',title:'Another client',projectId:'project-b'}]);render(<MemoryRouter><ProjectRecordings projectId="project-a"/></MemoryRouter>);expect(await screen.findByRole('link',{name:'Client meeting ↗'})).toHaveAttribute('href','/recordings?id=recording-a');expect(screen.queryByText('Another client ↗')).toBeNull();});
it('does not disrupt Project knowledge when private Recordings is not configured',async()=>{list.mockRejectedValue(new Error('Not configured'));const {container}=render(<MemoryRouter><ProjectRecordings projectId="project-a"/></MemoryRouter>);await vi.waitFor(()=>expect(container).toBeEmptyDOMElement());});
