import { BadRequestException,Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Req } from '@nestjs/common';
import { z } from 'zod';
import { batchActionSchema,stageCompletionSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { ManufacturingService } from './manufacturing.service.js';
export function parse<T>(schema:z.ZodType<T>,value:unknown):T{const r=schema.safeParse(value);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}
@Controller('manufacturing/batches')
class ManufacturingController {
 constructor(@Inject(ManufacturingService) private readonly service:ManufacturingService){}
 @Get() @RequirePermissions('manufacturing.read') list(){return this.service.list();}
 @Get(':id') @RequirePermissions('manufacturing.read') detail(@Param('id',new ParseUUIDPipe()) id:string){return this.service.detail(id);}
 @Post(':id/initialize') @HttpCode(200) @RequirePermissions('manufacturing.execute') initialize(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.initialize(id,parse(batchActionSchema,b),r.auth!.user);}
 @Post(':id/stages/:stageId/start') @HttpCode(200) @RequirePermissions('manufacturing.execute') start(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.start(id,stageId,parse(batchActionSchema,b),r.auth!.user);}
 @Post(':id/stages/:stageId/submit') @HttpCode(200) @RequirePermissions('manufacturing.execute') submit(@Param('id',new ParseUUIDPipe()) id:string,@Param('stageId',new ParseUUIDPipe()) stageId:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.complete(id,stageId,parse(stageCompletionSchema,b),r.auth!.user);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[ManufacturingController],providers:[ManufacturingService],exports:[ManufacturingService]})
export class ManufacturingModule {}
