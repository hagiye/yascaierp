// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { permissionsForRoles,type Role,type Session } from '@yascai/shared';
import { QualityManagement } from './QualityManagement';
const {request}=vi.hoisted(()=>({request:vi.fn()}));vi.mock('./api',()=>({request}));
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function show(roles:Role[]=['QA_MANAGER']){const session={user:{id:id(1),roles,permissions:permissionsForRoles(roles)},csrfToken:'demo'} as Session;request.mockResolvedValue({json:async()=>({documents:[],capas:[],investigations:[],recalls:[]})});render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><QualityManagement session={session}/></QueryClientProvider></MemoryRouter>);}
afterEach(()=>{cleanup();vi.resetAllMocks();});
it('read-only staff can inspect registers and trace but cannot issue quality commands',async()=>{show(['DISPATCH']);await screen.findByRole('heading',{name:'Controlled evidence register'});expect(screen.queryByRole('button',{name:'Record quality action'})).toBeNull();expect(screen.getByRole('button',{name:'Trace records'})).toBeTruthy();});
it('QA creates an explicitly unapproved SOP revision with an idempotency key',async()=>{
 show();await screen.findByLabelText('SOP code');for(const [label,value] of [['SOP code','DEMO-SOP'],['Title','DEMO/UNAPPROVED procedure'],['Controlled procedure content','DEMO/UNAPPROVED instructions'],['Reason','DEMO/UNAPPROVED test']] as const)fireEvent.change(screen.getByLabelText(label),{target:{value}});
 fireEvent.click(screen.getByRole('button',{name:'Record quality action'}));await waitFor(()=>expect(request).toHaveBeenCalledWith('/api/quality-management/commands',expect.objectContaining({method:'POST',body:expect.stringContaining('"demoOnly":true')})));
 const call=request.mock.calls.find(c=>c[0]==='/api/quality-management/commands')!;expect(JSON.parse(call[1].body).key).toMatch(/^[0-9a-f-]{36}$/);
});
it('Production does not receive certificate issuance or CAPA verification actions',async()=>{show(['PRODUCTION']);await screen.findByLabelText('Action');expect(screen.queryByRole('option',{name:'Issue Certificate of Analysis'})).toBeNull();expect(screen.queryByRole('option',{name:'Verify CAPA effectiveness'})).toBeNull();});
