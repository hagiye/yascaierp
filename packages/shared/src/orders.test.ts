import { expect,it } from 'vitest';
import { newOrderSchema,orderDecisionSchema,orderQuerySchema,contractInputSchema } from './orders.js';
import { permissionsForRoles } from './auth.js';
const id='00000000-0000-4000-8000-000000000001';
const input={idempotencyKey:id,reference:'so-test',customerId:id,contractId:id,deliveryDueAt:'2030-01-01T23:59:59+03:00',requirements:'',items:[{productId:id,unitId:id,quantity:'12.123456'}]};
it('normalizes references/deadlines while retaining exact quantities and rejecting forged fields',()=>{
 const parsed=newOrderSchema.parse(input);expect(parsed.reference).toBe('SO-TEST');expect(parsed.deliveryDueAt).toBe('2030-01-01T20:59:59.000Z');expect(parsed.items[0]?.quantity).toBe('12.123456');expect(newOrderSchema.safeParse({...input,status:'ACCEPTED'}).success).toBe(false);expect(newOrderSchema.safeParse({...input,items:[{productId:id,unitId:id,quantity:0.1}]}).success).toBe(false);expect(newOrderSchema.safeParse({...input,items:[]}).success).toBe(false);
});
it('requires explicit external approval evidence, state versions and bounded server filters',()=>{
 expect(contractInputSchema.safeParse({idempotencyKey:id,reference:'PO',approvalEvidence:'',externallyApproved:true,documentUrl:null}).success).toBe(false);expect(contractInputSchema.safeParse({idempotencyKey:id,reference:'PO',approvalEvidence:'signed source',externallyApproved:false,documentUrl:null}).success).toBe(false);expect(orderDecisionSchema.safeParse({idempotencyKey:id,reason:'Accept'}).success).toBe(false);expect(orderQuerySchema.safeParse({page:0}).success).toBe(false);expect(orderQuerySchema.safeParse({actorId:id}).success).toBe(false);expect(orderQuerySchema.safeParse({dueFrom:'2030-01-02T00:00:00Z',dueTo:'2030-01-01T00:00:00Z'}).success).toBe(false);
 expect(permissionsForRoles(['MARKETING'])).toContain('orders.create');expect(permissionsForRoles(['ADMIN'])).not.toContain('orders.accept');expect(permissionsForRoles(['PRODUCTION'])).toContain('orders.accept');
});
