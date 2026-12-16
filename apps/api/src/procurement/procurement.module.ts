import { BadRequestException,Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { supplierInputSchema,purchaseInputSchema,budgetDecisionSchema,authorizePurchaseSchema,acknowledgePurchaseSchema,goodsReceiptInputSchema,purchaseQuerySchema,incomingSpecInputSchema,incomingSpecActionSchema,incomingInspectionSchema,incomingReviewSchema,incomingPhysicalSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { MaterialsModule } from '../materials/materials.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { ProcurementService } from './procurement.service.js';
import { IncomingService } from './incoming.service.js';
import { activeTenantScope } from '../auth/tenant.js';
function parse<T>(schema:z.ZodType<T>,value:unknown):T{const r=schema.safeParse(value);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}
@Controller('procurement')
class ProcurementController {
 constructor(@Inject(ProcurementService) private readonly service:ProcurementService){}
 @Get('options') @RequirePermissions('procurement.request') options(@Req() r:AuthRequest){return this.service.options(activeTenantScope(r));}
 @Post('suppliers') @RequirePermissions('procurement.request') supplier(@Body() b:unknown,@Req() r:AuthRequest){return this.service.supplier(parse(supplierInputSchema,b),r.auth!.user);}
 @Get('requests') @RequirePermissions('procurement.read') list(@Query() q:unknown,@Req() r:AuthRequest){return this.service.list(parse(purchaseQuerySchema,q).status,activeTenantScope(r));}
 @Get('requests/:id') @RequirePermissions('procurement.read') detail(@Param('id',new ParseUUIDPipe()) id:string,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.detail(id,r.auth!.user,scope);}
 @Post('requests') @RequirePermissions('procurement.request') create(@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.create(parse(purchaseInputSchema,b),r.auth!.user,scope);}
 @Post('requests/:id/budget-decision') @HttpCode(200) @RequirePermissions('finance.approve') decide(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.decide(id,parse(budgetDecisionSchema,b),r.auth!.user,scope);}
 @Post('requests/:id/authorize-purchase') @HttpCode(200) @RequirePermissions('procurement.request') authorize(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.authorize(id,parse(authorizePurchaseSchema,b),r.auth!.user,scope);}
 @Post('requests/:id/acknowledge') @HttpCode(200) @RequirePermissions('procurement.request') acknowledge(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.acknowledge(id,parse(acknowledgePurchaseSchema,b),r.auth!.user,scope);}
 @Post('requests/:id/receipts') @RequirePermissions('procurement.receive') receive(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.receive(id,parse(goodsReceiptInputSchema,b),r.auth!.user,scope);}
}
@Controller('incoming')
class IncomingController {
 constructor(@Inject(IncomingService) private readonly service:IncomingService){}
 @Get('options') @RequirePermissions('incoming.read') options(){return this.service.options();}
 @Get('specifications') @RequirePermissions('incoming.read') specifications(){return this.service.specifications();}
 @Get('specifications/:id') @RequirePermissions('incoming.read') specification(@Param('id',new ParseUUIDPipe()) id:string){return this.service.specification(id);}
 @Post('specifications') @RequirePermissions('catalog.write') create(@Body() b:unknown,@Req() r:AuthRequest){return this.service.createSpecification(parse(incomingSpecInputSchema,b),r.auth!.user);}
 @Post('specifications/:id/submit') @HttpCode(200) @RequirePermissions('catalog.write') submit(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.reviewSpecification(id,'submit',parse(incomingSpecActionSchema,b),r.auth!.user);}
 @Post('specifications/:id/approve-production') @HttpCode(200) @RequirePermissions('catalog.approve-production') production(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.reviewSpecification(id,'approve-production',parse(incomingSpecActionSchema,b),r.auth!.user);}
 @Post('specifications/:id/approve-qa') @HttpCode(200) @RequirePermissions('catalog.approve-qa') qa(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.reviewSpecification(id,'approve-qa',parse(incomingSpecActionSchema,b),r.auth!.user);}
 @Post('specifications/:id/reject') @HttpCode(200) @RequirePermissions('catalog.write') reject(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.reviewSpecification(id,'reject',parse(incomingSpecActionSchema,b),r.auth!.user);}
 @Get('lots') @RequirePermissions('incoming.read') lots(@Req() r:AuthRequest){return this.service.lots(activeTenantScope(r));}
 @Get('lots/:id') @RequirePermissions('incoming.read') lot(@Param('id',new ParseUUIDPipe()) id:string,@Req() r:AuthRequest){return this.service.lot(id,activeTenantScope(r));}
 @Post('lots/:id/physical-inspection') @HttpCode(200) @RequirePermissions('procurement.receive') physical(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.physical(id,parse(incomingPhysicalSchema,b),r.auth!.user,scope);}
 @Post('lots/:id/measurements') @RequirePermissions('qc.review') record(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.record(id,parse(incomingInspectionSchema,b),r.auth!.user,scope);}
 @Post('lots/:id/review') @HttpCode(200) @RequirePermissions('qc.review') review(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){const scope=activeTenantScope(r);return this.service.review(id,parse(incomingReviewSchema,b),r.auth!.user,scope);}
}
@Module({imports:[DatabaseModule,OrdersModule,MaterialsModule],controllers:[ProcurementController,IncomingController],providers:[ProcurementService,IncomingService]})
export class ProcurementModule {}
