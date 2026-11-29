import { BadRequestException,Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { z } from 'zod';
import { materialRequestInputSchema,allocationInputSchema,reservationInputSchema,materialIssueInputSchema } from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { MaterialsService } from './materials.service.js';
function parse<T>(schema:z.ZodType<T>,input:unknown){const r=schema.safeParse(input);if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.message).join('; '));return r.data;}
@Controller('materials')
class MaterialsController {
 constructor(@Inject(MaterialsService) private readonly materials:MaterialsService){}
 @Get() @RequirePermissions('materials.read') overview(@Query() query:unknown){parse(z.object({}).strict(),query);return this.materials.overview();}
 @Get('options') @RequirePermissions('materials.read') options(){return this.materials.options();}
 @Get('requests/:id') @RequirePermissions('materials.read') detail(@Param('id',new ParseUUIDPipe()) id:string){return this.materials.detail(id);}
 @Post('requests') @RequirePermissions('materials.request') create(@Body() body:unknown,@Req() req:AuthRequest){return this.materials.create(parse(materialRequestInputSchema,body),req.auth!.user);}
 @Post('requests/:id/prepare-batch') @HttpCode(200) @RequirePermissions('materials.allocate') prepare(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){return this.materials.prepare(id,parse(allocationInputSchema,body),req.auth!.user);}
 @Post('requests/:id/reservations') @RequirePermissions('materials.reserve') reserve(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){return this.materials.reserve(id,parse(reservationInputSchema,body),req.auth!.user);}
 @Post('reservations/:id/issue') @HttpCode(200) @RequirePermissions('materials.issue') issue(@Param('id',new ParseUUIDPipe()) id:string,@Body() body:unknown,@Req() req:AuthRequest){return this.materials.issue(id,parse(materialIssueInputSchema,body),req.auth!.user);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[MaterialsController],providers:[MaterialsService],exports:[MaterialsService]})
export class MaterialsModule {}
