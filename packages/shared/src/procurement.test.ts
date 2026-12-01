import { expect,it } from 'vitest';
import { purchaseInputSchema,goodsReceiptInputSchema,budgetDecisionSchema,incomingInspectionSchema,incomingReviewSchema,incomingPhysicalSchema,permissionsForRoles,orderNotificationSchema } from './index.js';
const id='11111111-1111-4111-8111-111111111111';const action={idempotencyKey:id,reason:'DEMO/UNAPPROVED'};
const line={materialRequestLineId:id,quantity:'1.000001',needAt:'2030-01-01T00:00:00Z',estimatedUnitCost:'12.123456',estimatedLandedCost:'13.123456'};
const request={...action,supplierId:id,currency:'ETB',leadTimes:{supplierLeadDays:10,shippingDays:20,customsDays:5,inspectionDays:2},lines:[line]};
it('requires complete physical observations and keeps disposition quantities as nonnegative decimals',()=>{
 const physical={...action,location:'DEMO/UNAPPROVED quarantine',observedAt:'2030-01-01T00:00:00Z',evidenceReference:'DEMO evidence',packagingIntact:false,identityMatches:true,noVisibleContamination:true,quantityVerified:true,storageSuitable:true};
 expect(incomingPhysicalSchema.parse(physical).packagingIntact).toBe(false);
 expect(incomingPhysicalSchema.safeParse({...physical,outcome:'PASS'}).success).toBe(false);
 expect(incomingPhysicalSchema.safeParse({...physical,storageSuitable:undefined}).success).toBe(false);
 expect(incomingReviewSchema.parse({...action,acceptedQuantity:'3.000001',rejectedQuantity:'0'}).acceptedQuantity).toBe('3.000001');
 for(const acceptedQuantity of ['-1','NaN',3,'1.0000001'])expect(incomingReviewSchema.safeParse({...action,acceptedQuantity,rejectedQuantity:'0'}).success).toBe(false);
});
it('preserves decimal budgets and rejects injected approvals, floats and invalid lead times',()=>{
 expect(purchaseInputSchema.parse(request).lines[0]!.estimatedUnitCost).toBe('12.123456');
 for(const value of [{...request,status:'APPROVED'},{...request,workflowManaged:false},{...request,currency:'etb'},{...request,leadTimes:{...request.leadTimes,shippingDays:-1}},{...request,lines:[{...line,quantity:0.1}]},{...request,lines:[{...line,estimatedUnitCost:'NaN'}]},{...request,lines:[line,line]}])expect(purchaseInputSchema.safeParse(value).success).toBe(false);
 expect(budgetDecisionSchema.safeParse({...action,decision:'APPROVED',amount:'1'}).success).toBe(false);
});
it('requires a lot and approved-spec reference while leaving QC outcomes to the server',()=>{
 expect(goodsReceiptInputSchema.safeParse({...action,purchaseLineId:id,quantity:'1',inspectionLocation:'DEMO/UNAPPROVED quarantine',lotReference:'DEMO-LOT',receivedAt:'2030-01-01T00:00:00Z',incomingSpecificationId:id}).success).toBe(true);
 expect(incomingInspectionSchema.safeParse({...action,sampleIdentity:'demo',instrumentReference:'demo',observedAt:'2030-01-01T00:00:00Z',outcome:'PASS',results:[]}).success).toBe(false);
 expect(permissionsForRoles(['ADMIN'])).not.toContain('finance.approve');expect(permissionsForRoles(['ADMIN'])).not.toContain('procurement.receive');expect(permissionsForRoles(['STORE'])).toContain('procurement.receive');
 const n={id,title:'Receipt',message:'Review',link:'/incoming-qc/lots/'+id,createdAt:'2030-01-01T00:00:00Z',readAt:null};expect(orderNotificationSchema.safeParse(n).success).toBe(true);expect(orderNotificationSchema.safeParse({...n,link:'https://example.invalid'}).success).toBe(false);
});
