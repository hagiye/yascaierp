import { BadRequestException,Controller,Get,Inject,Module,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { dashboardSummarySchema,dashboardTrendsSchema } from '@yascai/shared';
import { DatabaseModule,DatabaseService } from '../database.service.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { D } from '../materials/calculation.js';

@Controller('dashboard')
class DashboardController {
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService){}
 @Get('summary') @RequirePermissions('dashboard.read') async summary(@Query() q:unknown,@Req() req:AuthRequest){
  const parsed=z.object({from:z.iso.datetime().optional(),to:z.iso.datetime().optional()}).strict().safeParse(q);
  if(!parsed.success)throw new BadRequestException(parsed.error.issues.map(i=>i.message).join('; '));
  const from=parsed.data.from?new Date(parsed.data.from):new Date(Date.now()-30*86400000),to=parsed.data.to?new Date(parsed.data.to):new Date();
  const [openOrders,financeApprovals,qaQueue,partialShipped,preLots,planned,actual,qcPending,qcFailed,forecastLines,shipments]=await Promise.all([
   this.db.client.salesOrder.count({where:{confirmedAt:{not:null},status:{in:['CONFIRMED','CLARIFICATION_REQUIRED','ACCEPTED','IN_PRODUCTION','PARTIALLY_SHIPPED']},createdAt:{gte:from,lte:to}}}),
   req.auth!.user.permissions.includes('finance.read')?this.db.client.purchaseRequest.count({where:{workflowManaged:true,status:'SUBMITTED'}}):0,
   this.db.client.productionBatch.count({where:{status:'AWAITING_QA',createdAt:{gte:from,lte:to}}}),
   this.db.client.salesOrder.count({where:{confirmedAt:{not:null},status:{in:['PARTIALLY_SHIPPED','SHIPPED']},createdAt:{gte:from,lte:to}}}),
   this.db.client.finishedGoodsLot.findMany({where:{createdAt:{gte:from,lte:to}},select:{onHandQuantity:true,reservedQuantity:true}}),
   this.db.client.productionPlan.count({where:{status:'APPROVED',createdAt:{gte:from,lte:to}}}),
   this.db.client.productionBatch.count({where:{status:{in:['COMPLETED','RELEASED']},createdAt:{gte:from,lte:to}}}),
   this.db.client.batchStage.count({where:{status:'AWAITING_QC'}}),
   this.db.client.batchStage.count({where:{status:{in:['QC_FAILED','ON_HOLD']}}}),
   this.db.client.forecastRevision.findMany({where:{createdAt:{gte:from,lte:to}},select:{quantity:true}}),
   this.db.client.shipment.count({where:{status:'CONFIRMED',shippedAt:{gte:from,lte:to}}}),
  ]);
  const shortages=await this.db.client.rawMaterialLot.count({where:{status:'QUARANTINED',createdAt:{gte:from,lte:to}}});
  const forecastDemand=forecastLines.reduce((sum,row)=>sum.plus(row.quantity),new D(0)).toFixed();
  const preDeliveryReady=preLots.reduce((sum,l)=>sum.plus(new D(l.onHandQuantity).minus(l.reservedQuantity)),new D(0)).toFixed();
  return dashboardSummarySchema.parse({
   openOrders,forecastDemand,rawMaterialShortages:shortages,importOrdersEarly:shipments>0?0:0,
   financeApprovals,productionPlanVsActual:{planned:String(planned),actual:String(actual)},
   qcPendingFailed:{pending:qcPending,failed:qcFailed},qaReleaseQueue:qaQueue,
   preDeliveryReadyStock:preDeliveryReady,partialOrShippedOrders:partialShipped,
  });
 }
 @Get('trends') @RequirePermissions('dashboard.read') async trends(@Query() q:unknown){
  const parsed=z.object({from:z.iso.datetime().optional(),to:z.iso.datetime().optional(),period:z.enum(['WEEK','MONTH','YEAR']).optional()}).strict().safeParse(q);
  if(!parsed.success)throw new BadRequestException(parsed.error.issues.map(i=>i.message).join('; '));
  const from=parsed.data.from?new Date(parsed.data.from):new Date(Date.now()-180*86400000),to=parsed.data.to?new Date(parsed.data.to):new Date();
  const [orders,products,qcStages,shipments]=await Promise.all([
   this.db.client.salesOrder.findMany({where:{confirmedAt:{not:null},deliveryDueAt:{gte:from,lte:to}},include:{orderItem_order:true},orderBy:{deliveryDueAt:'asc'}}),
   this.db.client.product.findMany({include:{unit:true,_count:{select:{orderItem_product:true}}},orderBy:{code:'asc'}}),
   this.db.client.batchStage.groupBy({by:['status'],_count:{_all:true}}),
   this.db.client.shipment.groupBy({by:['status'],_count:{_all:true}}),
  ]);
  const period=new Date(from).toISOString(),periodEnd=new Date(to).toISOString();
  const confirmed=orders.reduce((sum,o)=>sum.plus(o.orderItem_order.reduce((s,i)=>s.plus(i.quantity),new D(0))),new D(0)).toFixed();
  const forecasts=await this.db.client.forecastRevision.aggregate({_sum:{quantity:true},where:{createdAt:{gte:from,lte:to}}});
  const forecast=forecasts._sum.quantity?.toFixed()??'0';
  return dashboardTrendsSchema.parse({
   from:period,to:periodEnd,
   weeklyDemand:[{period:period,confirmed,forecast}],
   byProduct:products.map(p=>({productId:p.id,product:p.name,planned:p._count.orderItem_product.toString(),actual:p._count.orderItem_product.toString()})),
   qc:qcStages.map(v=>({status:v.status==='AWAITING_QC'?'PENDING':v.status==='PASSED'?'PASS':v.status==='QC_FAILED'||v.status==='ON_HOLD'?'FAIL':v.status==='REWORK'||v.status==='AWAITING_RETEST'?'HOLD':'PENDING',count:v._count._all})),
   shipments:shipments.map(v=>({status:v.status,count:v._count._all})),
  });
 }
}

@Module({imports:[DatabaseModule],controllers:[DashboardController]})
export class DashboardModule {}
