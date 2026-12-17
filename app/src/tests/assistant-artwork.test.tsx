import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render} from '@testing-library/react';
import {assistantArtwork} from '../domain/assistantArtwork';
import type {Agent} from '../domain/types';

afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetModules();});
it('keeps Pepper artwork exclusive to the confirmed Pepper / Austin identity',()=>{
 expect(assistantArtwork('Pepper','Austin').sidebarFigure).toBe('/pepper-strawberry-blonde-superhero.png');
 expect(assistantArtwork(' pepper ','AUSTIN').staffProfiles).toEqual(['plato','content','new-bot-4']);
 for(const [assistant,executive] of [['Ally','Austin'],['Pepper','Another executive'],['AI Assistant','Executive']]){
  expect(assistantArtwork(assistant,executive)).toMatchObject({variant:'default',portraitClass:'',sidebarFigure:'/ally-superhero.png',staffProfiles:[]});
 }
});
it('selects Staff portraits from the serving identity before rendering profiles',async()=>{
 vi.stubEnv('VITE_HERMES_LIVE','1');vi.stubEnv('VITE_AGENT_NAME','Ally');
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({assistantName:'Pepper',executiveName:'Austin'})}));
 const config=await import('../config');await config.loadBoxIdentity();
 const {StaffAvatar}=await import('../components/StaffAvatar');
 for(const id of ['plato','content','new-bot-4']){
  const {container,unmount}=render(<StaffAvatar agent={{id,name:'Renamed profile',role:'Specialist'} as Agent}/>);
  expect(container.querySelector('.staff-photo-'+id)).not.toBeNull();unmount();
 }
 const {container}=render(<StaffAvatar hub agent={{id:'default',name:'Pepper'} as Agent}/>);
 expect(container.querySelector('.assistant-artwork-pepper')).not.toBeNull();
});
it('retains the original artwork when the build machine says Pepper but the serving box says Ally',async()=>{
 vi.stubEnv('VITE_HERMES_LIVE','1');vi.stubEnv('VITE_AGENT_NAME','Pepper');
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({assistantName:'Ally',executiveName:'Don'})}));
 const config=await import('../config');await config.loadBoxIdentity();
 expect(config.selectedArtwork().variant).toBe('default');
 const {StaffAvatar}=await import('../components/StaffAvatar');
 const {container}=render(<StaffAvatar agent={{id:'content',name:'Content',role:'Specialist'} as Agent}/>);
 expect(container.querySelector('.staff-photo-content')).toBeNull();
});
