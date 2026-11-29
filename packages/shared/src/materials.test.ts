import { expect,it } from 'vitest';
import { materialRequestInputSchema,reservationInputSchema,materialIssueInputSchema,orderNotificationSchema,permissionsForRoles } from './index.js';
const id='11111111-1111-4111-8111-111111111111';
it('rejects client status, floating quantities, excess precision and missing issue reasons',()=>{
 const data={idempotencyKey:id,lineId:id,lotId:id,quantity:'0.000001',reason:'DEMO/UNAPPROVED'};
 expect(reservationInputSchema.safeParse(data).success).toBe(true);
 for(const quantity of [0.1,'0','-1','0.0000001','NaN'])expect(reservationInputSchema.safeParse({...data,quantity}).success).toBe(false);
 expect(materialRequestInputSchema.safeParse({idempotencyKey:id,orderItemId:id,bomId:id,reason:'test',status:'APPROVED'}).success).toBe(false);
 expect(materialIssueInputSchema.safeParse({idempotencyKey:id,reason:'   '}).success).toBe(false);
});
it('assigns allocation to Production and stock mutation only to Store',()=>{
 expect(permissionsForRoles(['PRODUCTION'])).toContain('materials.allocate');
 expect(permissionsForRoles(['STORE'])).toContain('materials.reserve');
 for(const role of ['ADMIN','PRODUCTION','PROCUREMENT','QC_TECHNICIAN'] as const)expect(permissionsForRoles([role])).not.toContain('materials.issue');
});
it('accepts material notification links while rejecting external or unrelated destinations',()=>{
 const notification={id,title:'Material demand',message:'Review stock',link:'/materials/requests/'+id,createdAt:'2026-11-27T00:00:00.000Z',readAt:null};
 expect(orderNotificationSchema.safeParse(notification).success).toBe(true);
 for(const link of ['https://example.invalid/'+id,'//example.invalid','/finance/'+id])expect(orderNotificationSchema.safeParse({...notification,link}).success).toBe(false);
});
