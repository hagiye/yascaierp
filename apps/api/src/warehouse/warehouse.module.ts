import { Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Req } from '@nestjs/common';
import { transferInputSchema,storeReceiptInputSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { parse } from '../manufacturing/manufacturing.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { WarehouseService } from './warehouse.service.js';
@Controller('pre-delivery')
class WarehouseController {
 constructor(@Inject(WarehouseService) private readonly service:WarehouseService){}
 @Get('options') @RequirePermissions('pre-delivery.read') options(){return this.service.options();}
 @Get('transfers') @RequirePermissions('pre-delivery.read') list(){return this.service.list();}
 @Get('transfers/:id') @RequirePermissions('pre-delivery.read') detail(@Param('id',new ParseUUIDPipe()) id:string){return this.service.detail(id);}
 @Get('lots/:id') @RequirePermissions('pre-delivery.read') lot(@Param('id',new ParseUUIDPipe()) id:string){return this.service.lot(id);}
 @Post('transfers') @RequirePermissions('pre-delivery.request') request(@Body() b:unknown,@Req() r:AuthRequest){return this.service.request(parse(transferInputSchema,b),r.auth!.user);}
 @Post('transfers/:id/receipts') @HttpCode(200) @RequirePermissions('pre-delivery.receive') receive(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.receive(id,parse(storeReceiptInputSchema,b),r.auth!.user);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[WarehouseController],providers:[WarehouseService],exports:[WarehouseService]})
export class WarehouseModule {}
