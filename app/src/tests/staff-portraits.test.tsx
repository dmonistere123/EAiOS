import {expect,it} from 'vitest';
import {render} from '@testing-library/react';
import {StaffAvatar} from '../components/StaffAvatar';
import type {Agent} from '../domain/types';
it('matches portraits to actual agent names while keeping unknown agents usable',()=>{
 for(const name of ['Local-llama','Dev','Reach','Scout','Quill']){
  const agent={id:name.toLowerCase(),name,role:'Specialist'} as Agent;
  const {container,unmount}=render(<StaffAvatar agent={agent}/>);
  expect(container.querySelector('.staff-photo-'+name.toLowerCase())).not.toBeNull();unmount();
 }
 const {container}=render(<StaffAvatar agent={{id:'other',name:'Other',role:'Specialist'} as Agent}/>);
 expect(container.querySelector('svg')).not.toBeNull();
});
