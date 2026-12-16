// @vitest-environment jsdom
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { act,render,screen,cleanup,waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter,Route,Routes } from 'react-router-dom';
import { permissionsForRoles,productCategorySchema,type ProductDetail,type Role,type Session } from '@yascai/shared';
import { Catalog } from './Catalog';
const api=vi.hoisted(()=>({getProducts:vi.fn(),getProduct:vi.fn(),getCatalogOptions:vi.fn(),createProduct:vi.fn(),actOnDefinition:vi.fn()}));
vi.mock('./catalog-api',()=>api);
const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const unit={id:uuid(1),code:'KG',name:'Kilogram'};
const common={id:uuid(3),number:1,status:'DRAFT' as const,demoOnly:true,createdAt:'2026-11-26T00:00:00.000Z',approvedAt:null,qaApprovedById:null,productionApprovedById:null,reviews:[]};
function detail():ProductDetail{return {id:uuid(2),code:'LABELING-CASEIN',name:'Labeling Adhesive (Casein-based)',category:'LABELING_CASEIN',active:true,unit,boms:[{...common,baseQuantity:'1',yieldFactor:'1',unit,lines:[{id:uuid(4),lineNumber:1,quantity:'0.123456',unit,material:{id:uuid(5),code:'DEMO',name:'DEMO/UNAPPROVED material'}}]}],templates:[{...common,id:uuid(6),name:'DEMO/UNAPPROVED route',stages:[{id:uuid(7),sequence:1,name:'Material QC',instructions:'DEMO/UNAPPROVED instruction',mandatoryQC:true,requiredRole:'PRODUCTION',qcSpecificationId:uuid(8)}]}],specifications:[{...common,id:uuid(8),code:'DEMO_STAGE_01',scope:'STAGE',checks:[{id:uuid(9),code:'DEMO_CHECK',kind:'QUALITATIVE',mandatory:true,expectedValue:'DEMO/UNAPPROVED expected value',lowerLimit:null,upperLimit:null,methodReference:'DEMO/UNAPPROVED method',sampleRule:'DEMO/UNAPPROVED sample',requiredRole:'QC_TECHNICIAN',unitId:null,unit:null}]}]};}
function show(path='/products',role:Role='ADMIN'){const session:Session={user:{id:uuid(20),email:'demo@example.invalid',displayName:'DEMO/UNAPPROVED',developmentOnly:true,roles:[role],permissions:permissionsForRoles([role])},memberships:[],activeScope:null,csrfToken:'a'.repeat(64),expiresAt:'2030-01-01T00:00:00.000Z'};render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={[path]}><Routes><Route path="/products/*" element={<Catalog session={session}/>}/></Routes></MemoryRouter></QueryClientProvider>);}
beforeEach(()=>{vi.resetAllMocks();api.getProduct.mockResolvedValue(detail());api.getCatalogOptions.mockResolvedValue({units:[unit],materials:[]});api.getProducts.mockResolvedValue(['Labeling Adhesive (Casein-based)','Corrugation and Pasting Starch','Sizing Starch','Lamination Adhesive','Wood Adhesive','PET Adhesive'].map((name,i)=>({id:i===0?uuid(2):uuid(30+i),code:'PRODUCT-'+i,name,category:productCategorySchema.options[i],active:true,unit})));});
afterEach(cleanup);
// Query notifications are asynchronous; use a bounded wait on busy test hosts.
it('keeps loading until the catalog request resolves, then displays its records',async()=>{
 const products=[{id:uuid(2),code:'DEMO-PET',name:'PET Adhesive',category:'PET' as const,active:true,unit}];
 let resolveProducts!:(value:typeof products)=>void;
 api.getProducts.mockReturnValueOnce(new Promise<typeof products>(resolve=>{resolveProducts=resolve;}));
 show();
 expect(screen.getByRole('status').textContent).toBe('Loading catalog...');
 expect(screen.queryByRole('heading',{name:'PET Adhesive'})).toBeNull();
 await act(async()=>{resolveProducts(products);});
 expect(await screen.findByRole('heading',{name:'PET Adhesive'},{timeout:5000})).toBeTruthy();
 expect(screen.queryByRole('status')).toBeNull();
 expect(screen.getByRole('link',{name:/PET Adhesive/}).getAttribute('href')).toBe('/products/'+uuid(2));
});
it('lists all six categories and drills into exact BOM quantities and linked stage criteria',async()=>{
 show();expect(await screen.findByRole('heading',{name:'PET Adhesive'},{timeout:5000})).toBeTruthy();await userEvent.click(screen.getByRole('heading',{name:'Labeling Adhesive (Casein-based)'}));expect(await screen.findByRole('heading',{name:'BOM version 1'})).toBeTruthy();expect(screen.getByText('0.123456')).toBeTruthy();expect(screen.getByText(/DEMO\/UNAPPROVED — cannot authorize production/)).toBeTruthy();await userEvent.click(screen.getByRole('button',{name:'Production routes'}));expect(screen.getByText('1. Material QC')).toBeTruthy();await userEvent.click(screen.getByRole('button',{name:'View QC DEMO_STAGE_01 v1'}));expect(screen.getByRole('cell',{name:/DEMO\/UNAPPROVED method/})).toBeTruthy();expect(screen.getByText('DEMO/UNAPPROVED expected value')).toBeTruthy();expect(screen.queryByRole('button',{name:'Approve as QA'})).toBeNull();
});
it('selects immutable historical versions independently',async()=>{const p=detail();p.boms.unshift({...p.boms[0]!,id:uuid(50),number:2});api.getProduct.mockResolvedValue(p);show('/products/'+p.id);await screen.findByRole('heading',{name:'BOM version 2'});await userEvent.selectOptions(screen.getByLabelText('Select version'),p.boms[1]!.id);expect(screen.getByRole('heading',{name:'BOM version 1'})).toBeTruthy();});
it('requires a reason and submits clone requests with CSRF and an idempotency key',async()=>{const p=detail();api.actOnDefinition.mockResolvedValue(p);show('/products/'+p.id);const button=await screen.findByRole('button',{name:'Create next draft'});expect(button).toHaveProperty('disabled',true);await userEvent.type(screen.getByLabelText('Reason'),'DEMO/UNAPPROVED next revision');await userEvent.click(button);await waitFor(()=>expect(api.actOnDefinition).toHaveBeenCalledWith(expect.objectContaining({kind:'BOM',id:p.boms[0]!.id,action:'clone',idempotencyKey:expect.any(String)}),'a'.repeat(64)));});
it('only QA sees its approval action and an approval response refreshes the version state',async()=>{const p=detail();p.boms[0]!.demoOnly=false;p.boms[0]!.status='IN_REVIEW';api.getProduct.mockResolvedValue(p);const result=structuredClone(p);result.boms[0]!.status='APPROVED';api.actOnDefinition.mockResolvedValue(result);show('/products/'+p.id,'QA_MANAGER');await screen.findByRole('button',{name:'Approve as QA'});expect(screen.queryByRole('button',{name:'Approve as Production'})).toBeNull();await userEvent.type(screen.getByLabelText('Reason'),'Reviewed actual signed source');await userEvent.type(screen.getByLabelText('Signed-off document or evidence reference'),'QA test reference');await userEvent.click(screen.getByRole('button',{name:'Approve as QA'}));expect(await screen.findByText('Both department approvals recorded')).toBeTruthy();});
it('read-only roles can inspect definitions without mutation controls',async()=>{const p=detail();show('/products/'+p.id,'MARKETING');await screen.findByRole('heading',{name:'BOM version 1'});expect(screen.queryByRole('button',{name:'Create next draft'})).toBeNull();});
it('renders backend failures without implying that definitions were approved',async()=>{const p=detail();api.actOnDefinition.mockRejectedValue(new Error('DEMO/UNAPPROVED cannot be approved'));show('/products/'+p.id);await screen.findByRole('heading',{name:'BOM version 1'});await userEvent.type(screen.getByLabelText('Reason'),'Test request');await userEvent.click(screen.getByRole('button',{name:'Create next draft'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','DEMO/UNAPPROVED cannot be approved');});
