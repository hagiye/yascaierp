import { Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Req } from '@nestjs/common';
import { batchActionSchema,qualityInspectionSchema,dispositionInputSchema,stageCompletionSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { ManufacturingModule,parse } from '../manufacturing/manufacturing.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { activeTenantScope } from '../auth/tenant.js';
import { QualityService } from './quality.service.js';
@Controller('quality')
export class QualityController {
 constructor(@Inject(QualityService) private readonly service:QualityService){}
 @Get('stages') @RequirePermissions('qc.read') list(@Req() r:AuthRequest){return this.service.list(activeTenantScope(r));}
 @Get('batches/:id/stages/:stageId') @RequirePermissions('qc.read') detail(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Req() r:AuthRequest){return this.service.detail(id,stageId,activeTenantScope(r));}
 @Post('batches/:id/stages/:stageId/measurements') @RequirePermissions('qc.review') record(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.record(id,stageId,parse(qualityInspectionSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/stages/:stageId/review') @HttpCode(200) @RequirePermissions('qc.review') review(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.review(id,stageId,parse(batchActionSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/stages/:stageId/nonconformities/:ncId/disposition') @HttpCode(200) @RequirePermissions('qa.release') disposition(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Param('ncId',new ParseUUIDPipe()) ncId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.disposition(id,stageId,ncId,parse(dispositionInputSchema,b),r.auth!.user,activeTenantScope(r));}
 @Post('batches/:id/stages/:stageId/submit-rework') @HttpCode(200) @RequirePermissions('manufacturing.execute') rework(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.submitRework(id,stageId,parse(stageCompletionSchema,b),r.auth!.user,activeTenantScope(r));}
}
@Module({imports:[DatabaseModule,ManufacturingModule],controllers:[QualityController],providers:[QualityService],exports:[QualityService]})
export class QualityModule {}
