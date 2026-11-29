import type { OrderTx } from '../orders/transaction.js';
export async function demandLock(tx:OrderTx){await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('demand-planning',0))::text AS locked`;}
export async function activeForecasts(tx:OrderTx){const lines=await tx.forecastLine.findMany({include:{forecast:{include:{customer:true,contract:true}},product:true,unit:true,revisions:{include:{reviews:true},orderBy:{version:'desc'}},consumptions:{include:{orderItem:{include:{order:true}}}}},orderBy:{id:'asc'}});return lines.map(line=>({line,revision:line.revisions.find(r=>r.reviews.some(v=>v.decision==='REVIEWED'))}));}
// Called under the same planning lock by confirmation and Marketing review.
// Full confirmed quantities consume estimates, including any amount above the estimate.
export async function consumeConfirmed(tx:OrderTx,orderId?:string){
 const forecasts=await activeForecasts(tx);
 const items=await tx.orderItem.findMany({where:{...(orderId?{orderId}:{}),order:{confirmedAt:{not:null},status:{notIn:['DRAFT','CANCELLED']}},forecastConsumptions:{none:{}}},include:{order:true},orderBy:[{createdAt:'asc'},{id:'asc'}]});
 for(const item of items){const match=forecasts.find(({line,revision:r})=>r&&line.forecast.customerId===item.order.customerId&&line.productId===item.productId&&line.unitId===item.unitId&&(!line.forecast.contractId||line.forecast.contractId===item.order.contractId)&&item.order.deliveryDueAt>=r.periodStart&&item.order.deliveryDueAt<r.periodEnd);if(match?.revision)await tx.forecastConsumption.create({data:{orderItemId:item.id,lineId:match.line.id,revisionId:match.revision.id,quantity:item.quantity}});}
}
