// @vitest-environment jsdom
import { afterEach,expect,it,vi } from 'vitest';
import { cleanup,render,screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { permissionsForRoles,type Session } from '@yascai/shared';
import { Accounting } from './Accounting';
const mocks=vi.hoisted(()=>({getAccounting:vi.fn(),accountingCommand:vi.fn()}));
vi.mock('./accounting-api',()=>mocks);
afterEach(cleanup);
const snapshot={settings:{companyName:'DEMO/UNAPPROVED',currency:'USD',precision:2,lockedThrough:null},accounts:[],customers:[],suppliers:[],documents:[],payments:[],statements:[],entries:[],trialBalance:[]};
function show(role:'FINANCE'|'ADMIN') {mocks.getAccounting.mockResolvedValue(snapshot);const session={user:{permissions:permissionsForRoles([role])},csrfToken:'test'} as Session;render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Accounting session={session}/></QueryClientProvider>);}
it('shows persisted empty states and prevents admin write controls',async()=>{show('ADMIN');expect(await screen.findByText('No invoices or bills.')).toBeTruthy();await userEvent.click(screen.getByRole('tab',{name:'Manage'}));expect(screen.getByText('Your role has read-only accounting access.')).toBeTruthy();expect(screen.queryByRole('button',{name:'Save accounting action'})).toBeNull();});
it('offers Finance period close and posts typed configuration',async()=>{show('FINANCE');await screen.findByText('No invoices or bills.');await userEvent.click(screen.getByRole('tab',{name:'Manage'}));await userEvent.selectOptions(screen.getByLabelText('Action'),'account');await userEvent.type(screen.getByLabelText('Account code'),'AR');await userEvent.type(screen.getByLabelText('Account name'),'DEMO receivables');mocks.accountingCommand.mockResolvedValue(undefined);await userEvent.click(screen.getByRole('button',{name:'Save accounting action'}));expect(await screen.findByText('Accounting action saved.')).toBeTruthy();expect(mocks.accountingCommand).toHaveBeenCalledWith({action:'account',code:'AR',name:'DEMO receivables',kind:'RECEIVABLE'},expect.any(String),'test');});
