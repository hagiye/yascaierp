import { Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Req } from '@nestjs/common';
import { batchActionSchema,finalProductionInputSchema,releaseDecisionSchema,qualityInspectionSchema,dispositionInputSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ManufacturingModule,parse } from '../manufacturing/manufacturing.module.js';
import { QualityModule } from '../quality/quality.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { activeTenantScope } from '../auth/tenant.js';
import { ReleaseService } from './release.service.js';
@Controller('qa')
export class ReleaseController {
 constructor(@Inject(ReleaseService) private readonly service:ReleaseService){}
 @Get('batches') @RequirePermissions('qa.read') list(@Req() r:AuthRequest){return this.service.list(activeTenantScope(r));}
 @Get('final-inspections') @RequirePermissions('qc.read') queue(@Req() r:AuthRequest){return this.service.finalQueue(activeTenantScope(r));}
 @Get('batches/:id') @RequirePermissions('qa.read') detail(@Param('id',new ParseUUIDPipe()) id:string,@Req() r:AuthRequest){return this.service.detail(id,activeTenantScope(r));}
 @Get('batches/:id/final') @RequirePermissions('qc.read') inspection(@Param('id',new ParseUUIDPipe()) id:string,@Req() r:AuthRequest){return this.service.inspection(id,activeTenantScope(r));}
 @Post('batches/:id/production-record') @HttpCode(200) @RequirePermissions('manufacturing.execute') production(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.production(id,parse(finalProductionInputSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/final/measurements') @RequirePermissions('qc.review') measurements(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.measurements(id,parse(qualityInspectionSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/final/review') @HttpCode(200) @RequirePermissions('qc.review') review(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.review(id,parse(batchActionSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/final/nonconformities/:ncId/disposition') @HttpCode(200) @RequirePermissions('qa.release') disposition(@Param('id',new ParseUUIDPipe()) id:string,@Param('ncId',new ParseUUIDPipe()) ncId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.disposition(id,ncId,parse(dispositionInputSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/decision') @HttpCode(200) @RequirePermissions('qa.release') decision(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.decision(id,parse(releaseDecisionSchema,b),r.auth!.user,activeTenantScope(r));}
}
@Module({imports:[DatabaseModule,OrdersModule,ManufacturingModule,QualityModule],controllers:[ReleaseController],providers:[ReleaseService]})
export class ReleaseModule {}
