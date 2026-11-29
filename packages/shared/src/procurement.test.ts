import { expect,it } from 'vitest';
import { purchaseInputSchema,goodsReceiptInputSchema,budgetDecisionSchema,incomingInspectionSchema,permissionsForRoles,orderNotificationSchema } from './index.js';
const id='11111111-1111-4111-8111-111111111111';const action={idempotencyKey:id,reason:'DEMO/UNAPPROVED'};
const line={materialRequestLineId:id,quantity:'1.000001',needAt:'2030-01-01T00:00:00Z',estimatedUnitCost:'12.123456',estimatedLandedCost:'13.123456'};
const request={...action,supplierId:id,currency:'ETB',leadTimes:{supplierLeadDays:10,shippingDays:20,customsDays:5,inspectionDays:2},lines:[line]};
it('preserves decimal budgets and rejects injected approvals, floats and invalid lead times',()=>{
 expect(purchaseInputSchema.parse(request).lines[0]!.estimatedUnitCost).toBe('12.123456');
 for(const value of [{...request,status:'APPROVED'},{...request,workflowManaged:false},{...request,currency:'etb'},{...request,leadTimes:{...request.leadTimes,shippingDays:-1}},{...request,lines:[{...line,quantity:0.1}]},{...request,lines:[{...line,estimatedUnitCost:'NaN'}]},{...request,lines:[line,line]}])expect(purchaseInputSchema.safeParse(value).success).toBe(false);
 expect(budgetDecisionSchema.safeParse({...action,decision:'APPROVED',amount:'1'}).success).toBe(false);
});
it('requires a lot and approved-spec reference while leaving QC outcomes to the server',()=>{
 expect(goodsReceiptInputSchema.safeParse({...action,purchaseLineId:id,quantity:'1',lotReference:'DEMO-LOT',receivedAt:'2030-01-01T00:00:00Z',incomingSpecificationId:id}).success).toBe(true);
 expect(incomingInspectionSchema.safeParse({...action,sampleIdentity:'demo',instrumentReference:'demo',observedAt:'2030-01-01T00:00:00Z',outcome:'PASS',results:[]}).success).toBe(false);
 expect(permissionsForRoles(['ADMIN'])).not.toContain('finance.approve');expect(permissionsForRoles(['ADMIN'])).not.toContain('procurement.receive');expect(permissionsForRoles(['STORE'])).toContain('procurement.receive');
 const n={id,title:'Receipt',message:'Review',link:'/incoming-qc/lots/'+id,createdAt:'2030-01-01T00:00:00Z',readAt:null};expect(orderNotificationSchema.safeParse(n).success).toBe(true);expect(orderNotificationSchema.safeParse({...n,link:'https://example.invalid'}).success).toBe(false);
});
