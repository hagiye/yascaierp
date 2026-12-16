// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { permissionsForRoles, navigationModules, type Role, type Session } from '@yascai/shared';
import { App } from './App';
const mocks=vi.hoisted(()=>({getSession:vi.fn(),login:vi.fn(),logout:vi.fn(),getWorkspace:vi.fn()}));
vi.mock('./api',()=>({...mocks,getHealth:async()=>({status:'ok',service:'yascai-api'}),getReadiness:async()=>({status:'ready',database:'up'})}));
function session(role:Role='ADMIN'):Session{return {user:{id:'11111111-1111-4111-8111-111111111111',email:'demo@example.invalid',displayName:'DEMO/UNAPPROVED '+role,developmentOnly:true,roles:[role],permissions:permissionsForRoles([role])},memberships:[],activeScope:null,csrfToken:'a'.repeat(64),expiresAt:'2030-01-01T00:00:00.000Z'};}
function show(path='/'){const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><App/></MemoryRouter></QueryClientProvider>);return client;}
beforeEach(()=>{vi.resetAllMocks();mocks.getSession.mockResolvedValue(session());mocks.getWorkspace.mockResolvedValue({modules:navigationModules});mocks.logout.mockResolvedValue(undefined);});
vi.mock('./procurement-api',()=>({getPurchases:async()=>[],getIncomingSpecifications:async()=>[]}));
vi.mock('./planning-api',()=>({
 getPlanningRuns:async()=>[],
 getPlanningRun:async()=>null,
 createPlanningRun:async()=>{throw new Error('DEMO planning API unavailable in shell test');},
 getProductionPlans:async()=>[],
 getProductionPlan:async()=>null,
 createProductionPlan:async()=>{throw new Error('DEMO production plan API unavailable in shell test');},
 approveProductionPlan:async()=>{throw new Error('DEMO production plan API unavailable in shell test');},
}));
vi.mock('./dashboard-api',()=>({
 getDashboardSummary:async()=>({openOrders:0,forecastDemand:'0',rawMaterialShortages:0,importOrdersEarly:0,financeApprovals:0,productionPlanVsActual:{planned:'0',actual:'0'},qcPendingFailed:{pending:0,failed:0},qaReleaseQueue:0,preDeliveryReadyStock:'0',partialOrShippedOrders:0}),
 getDashboardTrends:async()=>({from:'2026-11-01T00:00:00.000Z',to:'2026-11-28T00:00:00.000Z',weeklyDemand:[],byProduct:[],qc:[],shipments:[]}),
 getOrderWorkflow:async()=>({orderId:'11111111-1111-4111-8111-111111111111',reference:'DEMO',status:'CONFIRMED',batches:[],nodes:[],blockingGate:'Production acceptance',nextAction:'Accept the order'}),
}));
vi.mock('./orders-api',()=>({getOrderNotifications:async()=>({items:[],unreadCount:0,hasMore:false}),readOrderNotification:vi.fn()}));
afterEach(cleanup);
it('shows protected foundation shell, module navigation and signed-in user menu',async()=>{
 show();expect(await screen.findByText('Connected')).toBeTruthy();expect(await screen.findByText('Ready')).toBeTruthy();
 expect(screen.getByRole('heading',{level:1,name:'CEO Command Center'})).toBeTruthy();
 expect(screen.getByText(/persisted ERP records|Loading persisted executive KPIs|Dashboard aggregate unavailable/)).toBeTruthy();
 await userEvent.click(screen.getByRole('link',{name:'Procurement'}));expect(screen.getByRole('heading',{level:1,name:'Procurement'})).toBeTruthy();
 expect(screen.getByText(/Purchases require an independent Finance decision/)).toBeTruthy();await userEvent.click(screen.getByRole('button',{name:'Notifications'}));expect(screen.getByRole('region',{name:'Workflow notifications'})).toBeTruthy();
 await userEvent.click(screen.getByRole('button',{name:'User menu'}));expect(screen.getByText('demo@example.invalid')).toBeTruthy();
});
it('renders planning, reports, attendance and notification center UI',async()=>{
 show('/planning');expect(await screen.findByRole('heading',{level:1,name:'Planning'})).toBeTruthy();
 expect(screen.getByText(/planning snapshots only/)).toBeTruthy();
 await userEvent.click(screen.getByRole('tab',{name:'Calendar'}));expect(screen.getByText('Production calendar')).toBeTruthy();
 cleanup();show('/reports');expect(await screen.findByRole('heading',{level:1,name:'Reports'})).toBeTruthy();
 cleanup();show('/attendance');expect(await screen.findByRole('heading',{level:1,name:'Attendance'})).toBeTruthy();
 cleanup();show('/notifications');expect(await screen.findByRole('heading',{level:1,name:'Notification center'})).toBeTruthy();
});
it('redirects an unauthenticated deep link to login and accepts valid sign-in',async()=>{
 mocks.getSession.mockResolvedValue(null);mocks.login.mockResolvedValue(session('MARKETING'));show('/orders');
 expect(await screen.findByRole('heading',{name:'Sign in'})).toBeTruthy();await userEvent.type(screen.getByLabelText('Email'),'demo@example.invalid');await userEvent.type(screen.getByLabelText('Password'),'DEMO/UNAPPROVED password');
 await userEvent.click(screen.getByRole('button',{name:'Sign in'}));expect(await screen.findByRole('heading',{name:'My Work'})).toBeTruthy();expect(mocks.login).toHaveBeenCalledWith({email:'demo@example.invalid',password:'DEMO/UNAPPROVED password'},expect.anything());
 expect(screen.queryByRole('link',{name:'Finance Approvals'})).toBeNull();
});
it('blocks unauthorized deep links and hides role-forbidden menu items',async()=>{
 mocks.getSession.mockResolvedValue(session('MARKETING'));show('/finance');expect(await screen.findByRole('heading',{name:'Access denied'})).toBeTruthy();expect(screen.queryByRole('link',{name:'Finance Approvals'})).toBeNull();
});
it('shows login failure and clears the password',async()=>{
 mocks.getSession.mockResolvedValue(null);mocks.login.mockRejectedValue(new Error('Invalid email or password'));show('/login');await screen.findByRole('heading',{name:'Sign in'});
 await userEvent.type(screen.getByLabelText('Email'),'demo@example.invalid');await userEvent.type(screen.getByLabelText('Password'),'wrong');await userEvent.click(screen.getByRole('button',{name:'Sign in'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','Invalid email or password');expect(screen.getByLabelText('Password')).toHaveProperty('value','');
});
it('logout sends CSRF token and clears cached business data',async()=>{
 const client=show();await screen.findByText('Connected');client.setQueryData(['private-records'],{secret:true});await userEvent.click(screen.getByRole('button',{name:'User menu'}));await userEvent.click(screen.getByRole('button',{name:'Sign out'}));
 expect(await screen.findByRole('heading',{name:'Sign in'})).toBeTruthy();expect(mocks.logout).toHaveBeenCalledWith('a'.repeat(64));expect(client.getQueryData(['private-records'])).toBeUndefined();
});
it('expired session recheck returns to login and clears prior records',async()=>{
 const client=show();await screen.findByText('Connected');client.setQueryData(['private-records'],{secret:true});mocks.getSession.mockResolvedValue(null);await client.invalidateQueries({queryKey:['session']});expect(await screen.findByRole('heading',{name:'Sign in'})).toBeTruthy();await waitFor(()=>expect(client.getQueryData(['private-records'])).toBeUndefined());
});
it('connection errors do not silently treat the user as authenticated',async()=>{
 mocks.getSession.mockRejectedValue(new Error('offline'));show();expect(await screen.findByRole('heading',{name:'Unable to connect'})).toBeTruthy();expect(screen.queryByRole('navigation',{name:'Main navigation'})).toBeNull();
});
