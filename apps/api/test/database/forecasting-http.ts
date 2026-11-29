import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { forecastPeriod,forecastLineViewSchema,demandPlanViewSchema,baselineViewSchema,orderDetailSchema } from '@yascai/shared';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { manufacturingFixture } from './manufacturing-http.js';
import { ForecastingModule } from '../../src/forecasting/forecasting.module.js';
import { ForecastingService } from '../../src/forecasting/forecasting.service.js';
export async function verifyForecastingHttp(databaseUrl:string,p:PrismaClient){
 const f=await manufacturingFixture(databaseUrl,p,[ForecastingModule]);
 try{
  const marketing=await f.actor(['MARKETING']),key=()=>randomUUID();const product=await p.product.findUniqueOrThrow({where:{code:'DEMO-MATERIALS-PRODUCT'}});
  const customer=(await f.post(marketing,'/customers',{idempotencyKey:key(),code:'DEMO-FC-'+key(),name:f.reason}).expect(201)).body as {id:string};
  const contract=(await f.post(marketing,`/customers/${customer.id}/contracts`,{idempotencyKey:key(),reference:'DEMO/UNAPPROVED forecast contract',externallyApproved:true,approvalEvidence:f.reason,documentUrl:null}).expect(201)).body as {id:string};
  const due=new Date(Date.now()+10*86400000).toISOString(),date=new Date(Date.parse(due)+3*3600000).toISOString().slice(0,10),period=forecastPeriod(date,'MONTH');
  const orderInput=(quantity:string)=>({idempotencyKey:key(),reference:'DEMO-FC-ORDER-'+key(),customerId:customer.id,contractId:contract.id,deliveryDueAt:due,requirements:f.reason,items:[{productId:product.id,unitId:product.unitId,quantity}]});
  const original=orderDetailSchema.parse((await f.post(marketing,'/orders',orderInput('2.000001')).expect(201)).body);
  const revision=()=>({idempotencyKey:key(),reason:f.reason,expectedVersion:0,bucket:'MONTH',date,expectedAt:due,quantity:'8.000003',source:'CONTRACT_SCHEDULE',confidence:'MEDIUM',sourceReference:f.reason,notes:f.reason});
  const input={reference:'DEMO-FORECAST-'+key(),customerId:customer.id,contractId:contract.id,productId:product.id,revision:revision()};
  await f.post(f.prod,'/forecasting',input).expect(403);await f.get(f.store,'/forecasting').expect(403);await f.post(f.admin,'/forecasting',input).expect(403);
  await f.post(marketing,'/forecasting',{...input,status:'REVIEWED'}).expect(400);
  let line=forecastLineViewSchema.parse((await f.post(marketing,'/forecasting',input).expect(201)).body);assert.equal(line.activeRevisionId,null);assert.equal(line.residual,'0');
  assert.equal((await f.post(marketing,'/forecasting',input).expect(201)).body.id,line.id);
  const review={idempotencyKey:key(),reason:f.reason,decision:'REVIEWED'};
  await f.post(f.prod,`/forecasting/revisions/${line.revisions[0]!.id}/review`,review).expect(403);
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/revisions/${line.revisions[0]!.id}/review`,review).expect(201)).body);assert.equal(line.consumed,'2.000001');assert.equal(line.residual,'6.000002');assert.equal(line.consumptions[0]!.orderId,original.id);
  await f.post(marketing,`/forecasting/revisions/${line.revisions[0]!.id}/review`,review).expect(201);
  const newOrder=orderInput('3.000001');const concurrent=await Promise.all([f.post(marketing,'/orders',newOrder),f.post(marketing,'/orders',newOrder)]);assert.deepEqual(concurrent.map(r=>r.status),[201,201]);const itemId=orderDetailSchema.parse(concurrent[0]!.body).items[0]!.id;assert.equal(await p.forecastConsumption.count({where:{orderItemId:itemId}}),1);
  line=forecastLineViewSchema.parse((await f.get(marketing,'/forecasting').expect(200)).body.find((l:{id:string})=>l.id===line.id));assert.equal(line.consumed,'5.000002');assert.equal(line.residual,'3.000001');
  const r2={...revision(),expectedVersion:1,quantity:'10.000004',expectedAt:new Date(Date.parse(due)+3600000).toISOString()};line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/lines/${line.id}/revise`,r2).expect(201)).body);assert.equal(line.residual,'3.000001');assert.equal(line.revisions[0]!.status,'DRAFT');assert.equal(line.revisions[0]!.expectedAt,r2.expectedAt);
  await f.post(marketing,`/forecasting/lines/${line.id}/revise`,{...revision(),expectedVersion:1}).expect(409);
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/revisions/${line.revisions[0]!.id}/review`,{...review,idempotencyKey:key()}).expect(201)).body);assert.equal(line.residual,'5.000002');assert.equal(line.revisions.length,2);
  const planInput={idempotencyKey:key(),reason:f.reason,from:new Date(Date.parse(period.start)+3*3600000).toISOString().slice(0,10),to:new Date(Date.parse(period.end)+3*3600000).toISOString().slice(0,10),bucket:'MONTH'};
  const plan=demandPlanViewSchema.parse((await f.post(f.prod,'/forecasting/plans',planInput).expect(201)).body);const own=plan.lines.filter(l=>l.customer===f.reason&&[original.id,concurrent[0]!.body.id].includes(l.orderId??'')||l.forecastLineId===line.id);assert.equal(own.length,3);assert.equal(own.filter(l=>l.source==='FORECAST')[0]!.quantity,'5.000002');
  const mrpInput={idempotencyKey:key(),reason:f.reason,demandPlanId:plan.id,from:planInput.from,to:planInput.to,bucket:'MONTH' as const};
  await f.post(marketing,'/forecasting/planning/runs',mrpInput).expect(403);
  await f.post(f.store,'/forecasting/planning/runs',mrpInput).expect(403);
  await f.post(f.admin,'/forecasting/planning/runs',mrpInput).expect(403);
  await f.post(f.prod,'/forecasting/planning/runs',mrpInput).expect(409);
  await f.get(f.store,'/forecasting/planning/runs').expect(403);
  assert.equal((await f.post(f.prod,'/forecasting/plans',planInput).expect(201)).body.id,plan.id);
  const overlap=forecastLineViewSchema.parse((await f.post(marketing,'/forecasting',{...input,reference:'DEMO-FC-OVERLAP-'+key(),revision:revision()}).expect(201)).body);await f.post(marketing,`/forecasting/revisions/${overlap.revisions[0]!.id}/review`,{...review,idempotencyKey:key()}).expect(409);
  const moved=new Date(Date.parse(period.end)+10*86400000).toISOString();await f.post(marketing,`/forecasting/lines/${line.id}/revise`,{...revision(),expectedVersion:2,date:new Date(Date.parse(moved)+3*3600000).toISOString().slice(0,10),expectedAt:moved}).expect(409);
  await f.post(marketing,'/orders',orderInput('20')).expect(201);line=forecastLineViewSchema.parse((await f.get(marketing,'/forecasting').expect(200)).body.find((l:{id:string})=>l.id===line.id));assert.equal(line.residual,'0');assert.equal(line.consumed,'25.000002');
  const baseline=baselineViewSchema.parse((await f.get(marketing,`/forecasting/baseline?customerId=${customer.id}&productId=${product.id}&bucket=MONTH`).expect(200)).body);assert.equal(baseline.confidence,'INSUFFICIENT_HISTORY');assert.equal(baseline.quantity,null);
  const historyCustomer=(await f.post(marketing,'/customers',{idempotencyKey:key(),code:'DEMO-HISTORY-'+key(),name:f.reason}).expect(201)).body as {id:string};
  const historyContract=(await f.post(marketing,`/customers/${historyCustomer.id}/contracts`,{idempotencyKey:key(),reference:f.reason,externallyApproved:true,approvalEvidence:f.reason,documentUrl:null}).expect(201)).body as {id:string};
  const anchor=new Date(Date.now()+3*3600000);anchor.setUTCDate(1);anchor.setUTCHours(0,0,0,0);anchor.setUTCMonth(anchor.getUTCMonth()+4);
  for(let i=1;i<=3;i++){const delivery=new Date(anchor);delivery.setUTCMonth(delivery.getUTCMonth()-i);delivery.setUTCDate(10);await f.post(marketing,'/orders',{...orderInput(String(i)),customerId:historyCustomer.id,contractId:historyContract.id,deliveryDueAt:delivery.toISOString()}).expect(201);}
  const actualNow=Date.now;try{Date.now=()=>anchor.getTime();const enough=await f.app.get(ForecastingService).baseline(historyCustomer.id,product.id,'MONTH');assert.equal(enough.quantity,'2');assert.equal(enough.confidence,'LOW');assert.deepEqual(enough.periods.map(v=>v.orderCount),[1,1,1]);}finally{Date.now=actualNow;}
  await assert.rejects(()=>p.forecastRevision.update({where:{id:line.revisions[0]!.id},data:{quantity:'1'}}));await assert.rejects(()=>p.forecastConsumption.deleteMany({where:{lineId:line.id}}));await assert.rejects(()=>p.demandPlanLine.update({where:{id:own[0]!.id},data:{quantity:'1'}}));
  const unchanged=demandPlanViewSchema.parse((await f.get(marketing,'/forecasting/plans/'+plan.id).expect(200)).body);assert.deepEqual(unchanged,plan);
  const reviewedId=line.activeRevisionId;
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/lines/${line.id}/revise`,{...revision(),expectedVersion:2,quantity:'0'}).expect(201)).body);
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/revisions/${line.revisions[0]!.id}/review`,{...review,idempotencyKey:key(),decision:'REJECTED'}).expect(201)).body);assert.equal(line.activeRevisionId,reviewedId);assert.equal(line.revisions[0]!.status,'REJECTED');
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/lines/${line.id}/revise`,{...revision(),expectedVersion:3,quantity:'0'}).expect(201)).body);
  line=forecastLineViewSchema.parse((await f.post(marketing,`/forecasting/revisions/${line.revisions[0]!.id}/review`,{...review,idempotencyKey:key()}).expect(201)).body);assert.equal(line.residual,'0');assert.equal(line.consumed,'25.000002');assert.equal(line.revisions.length,4);
  assert.ok(await p.notification.count({where:{recipientId:f.prod.id,link:'/forecasting'}})>0);assert.equal(await p.purchaseRequest.count({where:{reference:input.reference}}),0);
 }finally{await f.app.close();}
}

