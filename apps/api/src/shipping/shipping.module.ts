import { Body,Controller,Get,HttpCode,Inject,Module,Param,ParseUUIDPipe,Post,Query,Req } from '@nestjs/common';
import { shipmentInputSchema,shipmentReturnSchema,shipmentQuerySchema,batchActionSchema } from '@yascai/shared';
import { DatabaseModule } from '../database.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { parse } from '../manufacturing/manufacturing.module.js';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { ShippingService } from './shipping.service.js';
@Controller('shipping')
class ShippingController {
 constructor(@Inject(ShippingService) private readonly service:ShippingService){}
 @Get('options') @RequirePermissions('shipping.read') options(){return this.service.options();}
 @Get('shipments') @RequirePermissions('shipping.read') list(@Query() q:unknown){return this.service.list(parse(shipmentQuerySchema,q).orderId);}
 @Get('shipments/:id') @RequirePermissions('shipping.read') detail(@Param('id',new ParseUUIDPipe()) id:string){return this.service.detail(id);}
 @Post('shipments') @RequirePermissions('shipping.confirm') confirm(@Body() b:unknown,@Req() r:AuthRequest){return this.service.confirm(parse(shipmentInputSchema,b),r.auth!.user);}
 @Post('shipments/:id/request-return') @HttpCode(200) @RequirePermissions('shipping.request-return') request(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.requestReturn(id,parse(batchActionSchema,b),r.auth!.user);}
 @Post('shipments/:id/receive-return') @HttpCode(200) @RequirePermissions('shipping.receive-return') receive(@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.service.receiveReturn(id,parse(shipmentReturnSchema,b),r.auth!.user);}
}
@Module({imports:[DatabaseModule,OrdersModule],controllers:[ShippingController],providers:[ShippingService]})
export class ShippingModule {}
