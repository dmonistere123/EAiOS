import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,cleanup} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ProjectModuleSettings} from '../components/ProjectModuleSettings';
import {projectModule} from '../adapters/projectModule';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('reviews the time-tracker change and requires explicit confirmation before enabling',async()=>{
 vi.spyOn(projectModule,'status').mockResolvedValue({enabled:false,canEnable:true,revision:'reviewed-version'});const enable=vi.spyOn(projectModule,'enable').mockRejectedValue(Error('Module choices changed; review again.'));
 render(<ProjectModuleSettings/>);const user=userEvent.setup();await user.click(await screen.findByRole('button',{name:'Review Projects setup'}));
 expect(screen.getByText(/Your Planner history, other modules and assistant settings will be retained/)).toBeInTheDocument();expect(enable).not.toHaveBeenCalled();
 await user.click(screen.getByRole('button',{name:'Cancel'}));expect(enable).not.toHaveBeenCalled();
 await user.click(screen.getByRole('button',{name:'Review Projects setup'}));await user.click(screen.getByRole('button',{name:'Enable Projects on this box'}));
 expect(enable).toHaveBeenCalledWith('reviewed-version');expect(await screen.findByRole('alert')).toHaveTextContent('Module choices changed');
});
it('does not offer activation without the private authenticated connection',async()=>{vi.spyOn(projectModule,'status').mockResolvedValue({enabled:false,canEnable:false,revision:'version'});render(<ProjectModuleSettings/>);expect(await screen.findByText(/signed-in private HTTPS/)).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Review Projects setup'})).not.toBeInTheDocument();});
