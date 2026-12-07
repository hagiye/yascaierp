import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertShelfLife,localDay } from '../src/shipping/shelf-life.js';
const release={createdAt:new Date('2026-12-03T22:00:00Z'),expiresOn:new Date('2026-12-14')};
test('manufacturing date is Nairobi QA release day, with exact customer minimum boundary',()=>{
 assert.equal(localDay(release.createdAt),'2026-12-04');
 assert.deepEqual(assertShelfLife(release,new Date('2026-12-04T08:00Z'),10),{manufacturedOn:'2026-12-04',expiresOn:'2026-12-14'});
 assert.throws(()=>assertShelfLife(release,new Date('2026-12-04T08:00Z'),11),/insufficient/);
});
test('missing expiry, expiry day, expired stock and dates before manufacturing block dispatch',()=>{
 assert.throws(()=>assertShelfLife({...release,expiresOn:null},new Date('2026-12-04'),0),/required/);
 for(const at of ['2026-12-14','2026-12-15'])assert.throws(()=>assertShelfLife(release,new Date(at),0),/Expired/);
 assert.throws(()=>assertShelfLife(release,new Date('2026-12-03T08:00Z'),0),/required/);
 assert.throws(()=>assertShelfLife({...release,expiresOn:new Date('2026-12-04')},new Date('2026-12-04'),0),/required/);
});

test('remaining shelf life changes at Nairobi midnight rather than UTC midnight',()=>{
 assert.doesNotThrow(()=>assertShelfLife(release,new Date('2026-12-04T20:59:59Z'),10));
 assert.throws(()=>assertShelfLife(release,new Date('2026-12-04T21:00:00Z'),10),/insufficient/);
 assert.throws(()=>assertShelfLife(release,new Date('2026-12-13T21:00:00Z'),0),/Expired/);
});

import { ShippingService } from '../src/shipping/shipping.service.js';
import { D } from '../src/materials/calculation.js';
import type { DatabaseService } from '../src/database.service.js';
import type { OrderNotifications } from '../src/orders/notifications.js';
import type { SessionUser,ShipmentInput } from '@yascai/shared';
function shippingFixture(){
 const now=new Date(),day=localDay(now),expiry=(days:number)=>new Date(Date.parse(day)+days*86400000);
 const order={id:'00000000-0000-4000-8000-000000000001',customerId:'customer',confirmedAt:now,status:'ACCEPTED',customer:{name:'DEMO/UNAPPROVED',minimumRemainingDays:5}};
 const item={id:'00000000-0000-4000-8000-000000000002',orderId:'00000000-0000-4000-8000-000000000001',unitId:'kg',quantity:D(10),order,product:{name:'DEMO/UNAPPROVED'}};
 const receipt=(id:string,days:number)=>{
 const batch={id:'batch-'+id,initializedAt:now,status:'RELEASED',finishedQuantity:D(5),unitId:'kg',orderItem:item,reference:id};
 const release={createdAt:new Date(now.getTime()-1000),expiresOn:expiry(days),decision:'APPROVE',quantity:D(5),finalProduction:{batchId:batch.id,productLotReference:id}};
 const lot={id,reference:id,unitId:'kg',unit:{code:'kg'},batch,release,quantity:D(5),onHandQuantity:D(5),reservedQuantity:D(0)};
 return {id,reference:id,location:'DEMO',receivedById:'store',receivedAt:new Date(now.getTime()-500),quantity:D(5),transfer:{workflowManaged:true,status:'RECEIVED',lot},shipmentItem_receipt:[],finishedStockMovement_receipt:[{lotId:id,actorId:'store',quantityDelta:D(5)}]};
 };
 const early=receipt('00000000-0000-4000-8000-000000000003',10),late=receipt('00000000-0000-4000-8000-000000000004',20),missing=receipt('00000000-0000-4000-8000-000000000005',30);missing.transfer.lot.release.expiresOn=null as never;
 const receipts=[late,early,missing];let movements=0;
 const tx={
 recallBatch:{count:async()=>0},recallAffectedShipment:{count:async()=>0},
 $queryRaw:async()=>[],outboxEvent:{findUnique:async()=>null},
 salesOrder:{findMany:async()=>[{...order,reference:'DEMO',orderItem_order:[{...item,unit:{code:'kg'}}]}],findUnique:async()=>order},
 customer:{findUniqueOrThrow:async()=>order.customer},
 preDeliveryReceipt:{findUnique:async({where}:{where:{id:string}})=>receipts.find(r=>r.id===where.id),findMany:async({where}:{where:{id?:unknown;transfer?:{lot?:{release?:{expiresOn?:{lt:Date}}}}}})=>where.id?[late]:where.transfer?.lot?.release?.expiresOn?receipts.filter(r=>r.transfer.lot.release.expiresOn&&r.transfer.lot.release.expiresOn<where.transfer!.lot!.release!.expiresOn!.lt):receipts},
 shipmentReturnLine:{findMany:async()=>[]},shipmentItem:{aggregate:async()=>({_sum:{quantity:D(0)}})},shipment:{create:async()=>({id:'shipment'})},
 finishedStockMovement:{create:async()=>{movements++;}},
 };
 const db={client:{$transaction:async(run:(v:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService;
 const service=new ShippingService(db,{} as OrderNotifications);
 const input={idempotencyKey:'DEMO',orderId:'00000000-0000-4000-8000-000000000001',shippedAt:now.toISOString(),plannedAt:now.toISOString(),destination:'DEMO',transporterReference:'DEMO',vehicleReference:'DEMO',reason:'DEMO/UNAPPROVED',items:[{receiptId:'00000000-0000-4000-8000-000000000004',quantity:'1'}]} as ShipmentInput;
 return {service,order,late,early,input,movements:()=>movements};
}
test('picking options exclude missing expiry and sort eligible receipts earliest first',async()=>{
 const f=shippingFixture();const options=await f.service.options();assert.deepEqual(options[0]!.items[0]!.receipts.map(r=>r.id),['00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004']);
});
test('shipment service rejects bypassing earlier eligible stock before writing stock movements',async()=>{
 const f=shippingFixture();await assert.rejects(()=>f.service.confirm(f.input,{} as SessionUser),/earliest-expiry/);assert.equal(f.movements(),0);
});
test('shipment service rejects expired and customer-ineligible lots on direct calls',async()=>{
 for(const kind of ['expired','customer']){const f=shippingFixture();if(kind==='expired'){f.late.transfer.lot.release.createdAt=new Date(Date.now()-86400000*30);f.late.transfer.lot.release.expiresOn=new Date(localDay(new Date()));}else f.order.customer.minimumRemainingDays=21;
 await assert.rejects(()=>f.service.confirm(f.input,{} as SessionUser),/Expired|insufficient/);assert.equal(f.movements(),0);}
});

test('backdated shipment cannot bypass stock that is expired today',async()=>{
 const f=shippingFixture();
 f.late.transfer.lot.release.createdAt=new Date(Date.now()-30*86400000);
 f.late.transfer.lot.release.expiresOn=new Date(localDay(new Date()));
 f.input.shippedAt=new Date(Date.now()-10*86400000).toISOString();
 await assert.rejects(()=>f.service.confirm(f.input,{} as SessionUser),/Expired/);
 assert.equal(f.movements(),0);
});
